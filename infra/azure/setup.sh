#!/usr/bin/env bash
# 入局（仓库 mob-life）· Azure 一键初始化（只需要跑一次，重复跑也安全）。
#
# 在 Azure Cloud Shell（Bash）里运行：
#   curl -fsSL https://raw.githubusercontent.com/Dennis-Sosa/mob-life/main/infra/azure/setup.sh | bash
#
# 会创建（全部在一个独立资源组 mob-life-rg 里，删掉资源组就全部清干净）：
#   - Azure Container Registry (Basic)          存镜像，约 $5/月，是主要费用
#   - Storage Account + 文件共享 mob-life-data   存歌单和上传的音频，几分钱
#   - Container Apps 环境 + 应用 mob-life        没人访问时缩到 0，免费额度内基本不花钱
#   - 一个托管身份（让应用从 ACR 拉镜像）
#   - 托管身份 mob-life-github + 联合凭据      GitHub Actions 用 OIDC 登录，GitHub 里不存任何 Azure 密码
#                                                （不需要「应用注册」权限，学校目录下也能用）
#
# 可选环境变量：LOCATION（默认 eastus）、RG、APP、GITHUB_REPO
# 结束时会打印：网站地址、曲库后台口令（ADMIN_TOKEN）、要填到 GitHub 的 Variables。
set -euo pipefail

# 整个脚本包在函数里：用 curl | bash 运行时，bash 会先读完全部内容再执行。
main() {

GITHUB_REPO="${GITHUB_REPO:-Dennis-Sosa/mob-life}"
LOCATION="${LOCATION:-eastus}"
RG="${RG:-mob-life-rg}"
APP="${APP:-mob-life}"
ENV_NAME="${ENV_NAME:-mob-life-env}"
IDENTITY="${IDENTITY:-mob-life-pull}"
SHARE="mob-life-data"
STORAGE_LINK="mobdata"          # Container Apps 环境里对这个文件共享的称呼
GH_IDENTITY="mob-life-github"   # GitHub Actions 部署用的身份

# 给托管身份授权：已有就跳过；新建的身份要过一会儿才能被授权，失败就重试
grant() {
  local pid=$1 role=$2 scope=$3 i
  for i in 1 2 3 4 5 6 7 8; do
    [ -n "$(az role assignment list --assignee "$pid" --role "$role" --scope "$scope" --query "[0].id" -o tsv 2>/dev/null)" ] && return 0
    az role assignment create --assignee-object-id "$pid" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$scope" -o none 2>/dev/null && return 0
    echo "等待身份生效后重试授权 $role（$i/8）…"; sleep 15
  done
  echo "授权 $role 失败：请确认你是这个订阅的「所有者」，然后重新运行本脚本"; exit 1
}
say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
exists() { "$@" >/dev/null 2>&1; }

SUB=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)
say "订阅：$(az account show --query name -o tsv) ($SUB)"

# ACR 和存储账户名要全局唯一：用订阅 ID + 资源组算一个固定后缀，重复运行得到同一个名字
SUFFIX=$(printf '%s' "$SUB/$RG" | sha1sum | cut -c1-6)
ACR="${ACR:-moblife${SUFFIX}}"
STORAGE="${STORAGE:-moblife${SUFFIX}}"

say "准备 CLI 扩展与资源提供程序（第一次可能要一两分钟）"
az extension add --name containerapp --upgrade -y --only-show-errors
for p in Microsoft.App Microsoft.ContainerRegistry Microsoft.Storage Microsoft.ManagedIdentity; do
  az provider register -n "$p" --wait -o none
done

say "资源组 $RG（$LOCATION）"
az group create -n "$RG" -l "$LOCATION" -o none
RG_ID=$(az group show -n "$RG" --query id -o tsv)

say "镜像仓库 $ACR"
exists az acr show -n "$ACR" -g "$RG" || az acr create -n "$ACR" -g "$RG" -l "$LOCATION" --sku Basic --admin-enabled false -o none
ACR_ID=$(az acr show -n "$ACR" -g "$RG" --query id -o tsv)

say "存储 $STORAGE / 文件共享 $SHARE"
exists az storage account show -n "$STORAGE" -g "$RG" || az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" \
  --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false -o none
exists az storage share-rm show --storage-account "$STORAGE" -g "$RG" -n "$SHARE" || \
  az storage share-rm create --storage-account "$STORAGE" -g "$RG" -n "$SHARE" --quota 5 -o none
STORAGE_KEY=$(az storage account keys list -n "$STORAGE" -g "$RG" --query "[0].value" -o tsv)

say "Container Apps 环境 $ENV_NAME"
exists az containerapp env show -n "$ENV_NAME" -g "$RG" || \
  az containerapp env create -n "$ENV_NAME" -g "$RG" -l "$LOCATION" --logs-destination none -o none
az containerapp env storage set -n "$ENV_NAME" -g "$RG" --storage-name "$STORAGE_LINK" \
  --azure-file-account-name "$STORAGE" --azure-file-account-key "$STORAGE_KEY" \
  --azure-file-share-name "$SHARE" --access-mode ReadWrite -o none
ENV_ID=$(az containerapp env show -n "$ENV_NAME" -g "$RG" --query id -o tsv)

say "托管身份 $IDENTITY（AcrPull）"
exists az identity show -n "$IDENTITY" -g "$RG" || az identity create -n "$IDENTITY" -g "$RG" -l "$LOCATION" -o none
UAMI_ID=$(az identity show -n "$IDENTITY" -g "$RG" --query id -o tsv)
UAMI_PID=$(az identity show -n "$IDENTITY" -g "$RG" --query principalId -o tsv)
grant "$UAMI_PID" AcrPull "$ACR_ID"

if exists az containerapp show -n "$APP" -g "$RG"; then
  say "应用 $APP 已存在，保留现有口令和数据"
  ADMIN_TOKEN=$(az containerapp secret show -n "$APP" -g "$RG" --secret-name admin-token --query value -o tsv 2>/dev/null || echo '(读取失败，见 Azure 门户 → 应用 → 机密)')
else
  say "构建第一版镜像（ACR 直接从 GitHub 拉代码构建）"
  if az acr build -r "$ACR" -t mob-life:init "https://github.com/${GITHUB_REPO}.git#main" -o none --no-logs; then
    IMAGE="$ACR.azurecr.io/mob-life:init"; PORT=8787
  else
    # 部分学生 / 试用订阅不允许 ACR Tasks。先放一个占位镜像，第一次 GitHub Actions 部署会换成正式镜像。
    echo "ACR 构建不可用，先用占位镜像；GitHub Actions 第一次运行后会替换。"
    IMAGE="mcr.microsoft.com/k8se/quickstart:latest"; PORT=80
  fi

  ADMIN_TOKEN=$(openssl rand -hex 16)
  YAML=$(mktemp --suffix .yaml)
  cat > "$YAML" <<EOF
location: $LOCATION
identity:
  type: UserAssigned
  userAssignedIdentities:
    "$UAMI_ID": {}
properties:
  managedEnvironmentId: $ENV_ID
  configuration:
    activeRevisionsMode: Single
    ingress:
      external: true
      targetPort: $PORT
      transport: auto
      allowInsecure: false
    registries:
      - server: $ACR.azurecr.io
        identity: $UAMI_ID
    secrets:
      - name: admin-token
        value: $ADMIN_TOKEN
  template:
    containers:
      - name: mob-life
        image: $IMAGE
        resources:
          cpu: 0.5
          memory: 1Gi
        env:
          - name: ADMIN_TOKEN
            secretRef: admin-token
          - name: DATA_DIR
            value: /app/data
        volumeMounts:
          - volumeName: data
            mountPath: /app/data
    scale:
      minReplicas: 0
      maxReplicas: 1
    volumes:
      - name: data
        storageType: AzureFile
        storageName: $STORAGE_LINK
        mountOptions: uid=1000,gid=1000,dir_mode=0750,file_mode=0640,nobrl
EOF
  say "创建应用 $APP"
  # 刚授予的 AcrPull 权限可能要等一会儿才生效，失败就重试
  for i in 1 2 3 4 5 6; do
    if az containerapp create -n "$APP" -g "$RG" --yaml "$YAML" -o none; then break; fi
    [ "$i" = 6 ] && { echo "创建应用失败，请稍后重新运行本脚本"; exit 1; }
    echo "等待权限生效后重试（$i/5）…"; sleep 30
  done
  rm -f "$YAML"
fi
FQDN=$(az containerapp show -n "$APP" -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)

say "GitHub Actions 的 OIDC 登录（托管身份 $GH_IDENTITY）"
# 用资源组里的托管身份，而不是 Entra「应用注册」：学校 / 公司目录通常不允许普通用户创建应用注册，
# 托管身份只需要订阅权限。GitHub 里同样不存任何密码。
exists az identity show -n "$GH_IDENTITY" -g "$RG" || az identity create -n "$GH_IDENTITY" -g "$RG" -l "$LOCATION" -o none
GH_CLIENT_ID=$(az identity show -n "$GH_IDENTITY" -g "$RG" --query clientId -o tsv)
GH_PID=$(az identity show -n "$GH_IDENTITY" -g "$RG" --query principalId -o tsv)

# 2026-07-15 之后新建的仓库，OIDC token 的 sub 带数字 ID（repo:<owner>@<owner_id>/<repo>@<repo_id>）；
# 老格式也加上，两种都能登录。只信任 main 分支。
SUBJECTS=("repo:${GITHUB_REPO}:ref:refs/heads/main")
if IDS=$(curl -fsSL "https://api.github.com/repos/${GITHUB_REPO}" | python3 -c \
  'import sys,json;d=json.load(sys.stdin);print("repo:%s@%s/%s@%s"%(d["owner"]["login"],d["owner"]["id"],d["name"],d["id"]))'); then
  SUBJECTS+=("${IDS}:ref:refs/heads/main")
fi
HAVE=$(az identity federated-credential list --identity-name "$GH_IDENTITY" -g "$RG" --query "[].subject" -o tsv)
for S in "${SUBJECTS[@]}"; do
  grep -qxF "$S" <<<"$HAVE" && continue
  NAME=$(printf '%s' "$S" | tr ':/@.' '----' | cut -c1-120)
  az identity federated-credential create --name "$NAME" --identity-name "$GH_IDENTITY" -g "$RG" \
    --issuer https://token.actions.githubusercontent.com --subject "$S" --audiences api://AzureADTokenExchange -o none
done

# 最小权限：只能管这个资源组、往这个 ACR 推镜像
grant "$GH_PID" Contributor "$RG_ID"
grant "$GH_PID" AcrPush "$ACR_ID"

declare -A VARS=(
  [AZURE_CLIENT_ID]="$GH_CLIENT_ID" [AZURE_TENANT_ID]="$TENANT" [AZURE_SUBSCRIPTION_ID]="$SUB"
  [AZURE_RG]="$RG" [ACR_NAME]="$ACR" [AZURE_APP]="$APP"
)
SET_BY_GH=0
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  say "检测到 gh 已登录，直接写入 GitHub Variables 并触发部署"
  for k in "${!VARS[@]}"; do gh variable set "$k" -R "$GITHUB_REPO" -b "${VARS[$k]}"; done
  gh workflow run deploy-azure.yml -R "$GITHUB_REPO" --ref main && SET_BY_GH=1
fi

cat <<EOF

════════════════════════════════════════════════════════════════════
  网站地址     https://$FQDN
  曲库后台     https://$FQDN/admin.html
  后台口令     $ADMIN_TOKEN        ← 存好，在后台页面右上角填入
════════════════════════════════════════════════════════════════════
EOF
if [ "$SET_BY_GH" = 1 ]; then
  echo "GitHub Variables 已写好，部署已触发：https://github.com/${GITHUB_REPO}/actions"
else
  echo "最后一步：GitHub 仓库 → Settings → Secrets and variables → Actions → Variables 标签页，"
  echo "点 New repository variable，逐个添加（都不是密钥）："
  for k in AZURE_CLIENT_ID AZURE_TENANT_ID AZURE_SUBSCRIPTION_ID AZURE_RG ACR_NAME AZURE_APP; do
    printf '  %-22s %s\n' "$k" "${VARS[$k]}"
  done
  echo "然后 Actions → deploy-azure → Run workflow。以后每次推送到 main 都会自动上线。"
fi
echo
echo "不想要了：az group delete -n $RG --yes   （所有资源连同两个身份一起删除）"
}

main "$@"
