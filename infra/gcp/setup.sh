#!/usr/bin/env bash
# 入画（仓库 mob-life）· Google Cloud 一键初始化（只需要跑一次，重复跑也安全）。
#
# 在 Google Cloud Shell 里运行（先选好一个绑定了结算账号的项目）：
#   gcloud config set project <项目 ID>
#   curl -fsSL https://raw.githubusercontent.com/Dennis-Sosa/mob-life/main/infra/gcp/setup.sh | bash
#
# 会在这个项目里创建（建议用一个专门的项目，不想要了直接删项目就全部清干净）：
#   - Artifact Registry 仓库 mob-life（Docker）    存镜像；自动清理，只留最近 3 个版本
#   - Cloud Storage 桶 <项目 ID>-mob-life-data       存歌单、上传的音频和缓存，挂载到容器的 /app/data
#   - Secret Manager 密钥 mob-life-admin-token        曲库后台口令
#   - 服务账号 mob-life-run                           应用的运行身份：只能读写上面那个桶、读口令
#   - 服务账号 mob-life-deploy + Workload Identity   GitHub Actions 用 OIDC 登录，GitHub 里不存任何 GCP 密钥
#                                                     （只认本仓库 main 分支上跑的工作流）
#   - Cloud Run 服务 mob-life                         没人访问时缩到 0；最多 1 个实例（歌单是文件存储、SSE 在内存里）
#
# 可选环境变量：PROJECT、REGION（默认 us-central1）、SERVICE、GITHUB_REPO
# 结束时会打印：网站地址、曲库后台口令（ADMIN_TOKEN）、要填到 GitHub 的 Variables。
set -euo pipefail

say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
exists() { "$@" >/dev/null 2>&1; }
# 新建的服务账号要过一会儿才能被授权：失败就重试，最后一次把错误打出来
retry() {
  local i
  for i in 1 2 3 4 5 6 7; do
    "$@" >/dev/null 2>&1 && return 0
    echo "等待生效后重试（$i/7）…"; sleep 15
  done
  "$@" >/dev/null
}

# 整个脚本包在函数里：用 curl | bash 运行时，bash 会先读完全部内容再执行。
main() {

GITHUB_REPO="${GITHUB_REPO:-Dennis-Sosa/mob-life}"
PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
[ -n "$PROJECT" ] || { echo "还没选项目：先运行 gcloud config set project <项目 ID>"; exit 1; }
export CLOUDSDK_CORE_PROJECT="$PROJECT"   # 只对本脚本生效，不改你的 gcloud 配置
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-mob-life}"
REPO="${REPO:-mob-life}"
BUCKET="${BUCKET:-${PROJECT}-mob-life-data}"
SECRET="${SECRET:-mob-life-admin-token}"
POOL="${POOL:-github}"
PROVIDER="${PROVIDER:-github}"
RUN_SA="mob-life-run@${PROJECT}.iam.gserviceaccount.com"
DEPLOY_SA="mob-life-deploy@${PROJECT}.iam.gserviceaccount.com"
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
say "项目：$PROJECT（编号 $NUM），区域：$REGION"

say "检查结算账号"
gcloud services enable cloudbilling.googleapis.com -q
BILLING=$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' 2>/dev/null | tr '[:upper:]' '[:lower:]' || true)
if [ "$BILLING" = "false" ]; then
  echo "这个项目没有可用的结算账号（没绑定，或者试用已结束）。"
  echo "去 https://console.cloud.google.com/billing/linkedaccount?project=$PROJECT 绑定后，重新运行本脚本。"
  exit 1
elif [ "$BILLING" != "true" ]; then
  echo "无法确认结算状态（可能是没有查看结算的权限），继续。下一步启用 API 如果失败，多半是没绑定结算账号。"
fi

say "启用 API（第一次可能要一两分钟）"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  storage.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com -q

say "镜像仓库 $REPO（$REGION）"
exists gcloud artifacts repositories describe "$REPO" --location="$REGION" || \
  gcloud artifacts repositories create "$REPO" --location="$REGION" --repository-format=docker \
    --description="入画 · 容器镜像" -q
POLICY=$(mktemp --suffix .json)
cat > "$POLICY" <<'EOF'
[
  {"name": "keep-recent", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 3}},
  {"name": "delete-old", "action": {"type": "Delete"}, "condition": {"tagState": "any", "olderThan": "7d"}}
]
EOF
gcloud artifacts repositories set-cleanup-policies "$REPO" --location="$REGION" --policy="$POLICY" --no-dry-run -q >/dev/null
rm -f "$POLICY"

say "存储桶 gs://$BUCKET"
# 关掉软删除：缓存会频繁替换，软删除的副本也要按存储计费
exists gcloud storage buckets describe "gs://$BUCKET" || \
  gcloud storage buckets create "gs://$BUCKET" --location="$REGION" \
    --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0

say "服务账号"
exists gcloud iam service-accounts describe "$RUN_SA" || \
  gcloud iam service-accounts create mob-life-run --display-name="入画 · 运行身份" -q
exists gcloud iam service-accounts describe "$DEPLOY_SA" || \
  gcloud iam service-accounts create mob-life-deploy --display-name="入画 · GitHub 部署" -q

say "授权：运行身份只能读写自己的桶"
retry gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
  --member="serviceAccount:$RUN_SA" --role=roles/storage.objectUser
retry gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
  --member="serviceAccount:$RUN_SA" --role=roles/storage.legacyBucketReader

say "曲库后台口令（Secret Manager：$SECRET）"
if exists gcloud secrets describe "$SECRET"; then
  echo "口令已存在，保留原来的"
  ADMIN_TOKEN=$(gcloud secrets versions access latest --secret="$SECRET" 2>/dev/null || echo '(读取失败，见 Secret Manager)')
else
  ADMIN_TOKEN=$(openssl rand -hex 16)
  printf '%s' "$ADMIN_TOKEN" | gcloud secrets create "$SECRET" --replication-policy=automatic --data-file=- -q
fi
retry gcloud secrets add-iam-policy-binding "$SECRET" \
  --member="serviceAccount:$RUN_SA" --role=roles/secretmanager.secretAccessor

say "授权：部署身份只能推镜像、发新版本"
retry gcloud artifacts repositories add-iam-policy-binding "$REPO" --location="$REGION" \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/artifactregistry.writer
retry gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/run.developer --condition=None
retry gcloud iam service-accounts add-iam-policy-binding "$RUN_SA" \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser

say "GitHub Actions 的 OIDC 登录（Workload Identity：$POOL / $PROVIDER）"
STATE=$(gcloud iam workload-identity-pools describe "$POOL" --location=global --format='value(state)' 2>/dev/null || true)
if [ -z "$STATE" ]; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub Actions" -q
elif [ "$STATE" = DELETED ]; then
  gcloud iam workload-identity-pools undelete "$POOL" --location=global -q
fi
PSTATE=$(gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global \
  --workload-identity-pool="$POOL" --format='value(state)' 2>/dev/null || true)
if [ -z "$PSTATE" ]; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global \
    --workload-identity-pool="$POOL" --display-name="GitHub" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${GITHUB_REPO}' && assertion.ref=='refs/heads/main'" -q
elif [ "$PSTATE" = DELETED ]; then
  gcloud iam workload-identity-pools providers undelete "$PROVIDER" --location=global --workload-identity-pool="$POOL" -q
fi
WIF_PROVIDER="projects/$NUM/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
retry gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/$POOL/attribute.repository/$GITHUB_REPO"

if exists gcloud run services describe "$SERVICE" --region="$REGION"; then
  say "Cloud Run 服务 $SERVICE 已存在，保留现有设置和数据"
else
  say "创建 Cloud Run 服务 $SERVICE（先用占位镜像，GitHub Actions 第一次部署会换成正式镜像）"
  # 1 vCPU / 1 GiB：只在处理请求时计费（--cpu-throttling），没人访问时缩到 0
  # 数据目录挂载存储桶；容器里的应用以 node 用户（uid 1000）运行，所以挂载时把文件属主设成 1000
  # 刚授予的权限可能要等一会儿才生效，失败就重试
  retry gcloud run deploy "$SERVICE" --region="$REGION" \
    --image=us-docker.pkg.dev/cloudrun/container/hello \
    --service-account="$RUN_SA" --allow-unauthenticated --port=8787 \
    --cpu=1 --memory=1Gi --min-instances=0 --max-instances=1 --concurrency=80 --timeout=3600 \
    --execution-environment=gen2 --cpu-throttling --cpu-boost \
    --set-env-vars=DATA_DIR=/app/data,MUSIC_CACHE_MB=400 \
    --set-secrets="ADMIN_TOKEN=${SECRET}:latest" \
    --add-volume="name=data,type=cloud-storage,bucket=${BUCKET},mount-options=uid=1000;gid=1000;file-mode=640;dir-mode=750" \
    --add-volume-mount=volume=data,mount-path=/app/data -q
fi
URL=$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')

declare -A VARS=(
  [GCP_PROJECT_ID]="$PROJECT" [GCP_REGION]="$REGION" [GCP_SERVICE]="$SERVICE" [GCP_AR_REPO]="$REPO"
  [GCP_WIF_PROVIDER]="$WIF_PROVIDER" [GCP_DEPLOY_SA]="$DEPLOY_SA"
)
SET_BY_GH=0
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  say "检测到 gh 已登录，直接写入 GitHub Variables 并触发部署"
  for k in "${!VARS[@]}"; do gh variable set "$k" -R "$GITHUB_REPO" -b "${VARS[$k]}"; done
  gh workflow run deploy-gcp.yml -R "$GITHUB_REPO" --ref main && SET_BY_GH=1
fi

cat <<EOF

════════════════════════════════════════════════════════════════════
  网站地址     $URL
  曲库后台     $URL/admin.html
  后台口令     $ADMIN_TOKEN        ← 存好，在后台页面右上角填入
════════════════════════════════════════════════════════════════════
EOF
if [ "$SET_BY_GH" = 1 ]; then
  echo "GitHub Variables 已写好，部署已触发：https://github.com/${GITHUB_REPO}/actions"
else
  echo "最后一步：GitHub 仓库 → Settings → Secrets and variables → Actions → Variables 标签页，"
  echo "点 New repository variable，逐个添加（都不是密钥）："
  for k in GCP_PROJECT_ID GCP_REGION GCP_SERVICE GCP_AR_REPO GCP_WIF_PROVIDER GCP_DEPLOY_SA; do
    printf '  %-18s %s\n' "$k" "${VARS[$k]}"
  done
  echo "然后 Actions → deploy-gcp → Run workflow。以后每次推送到 main 都会自动上线。"
fi
echo
echo "在第一次 GitHub Actions 部署完成之前，上面的地址显示的是 Cloud Run 的占位页面。"
echo "不想要了：gcloud projects delete $PROJECT   （如果这是专门给入画建的项目）"
}

main "$@"
