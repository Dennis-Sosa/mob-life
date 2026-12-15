# 部署到 Azure（完整版：网页 + 曲库后台）

GitHub Pages 上的是纯静态版，曲库只存在每个访客自己的浏览器里。Azure 上跑的是**完整版**：

- 在后台换歌、上传音频、排序，所有访客实时同步（SSE 推送）；
- 后台有口令（`ADMIN_TOKEN`）保护；
- 歌单和音频存在 Azure Files 里，重新部署、重启都不会丢。

```
git push main ──▶ GitHub Actions (OIDC 登录，无密钥)
                    ├─ docker build ──▶ Azure Container Registry
                    └─ az containerapp update ──▶ Azure Container Apps ──挂载──▶ Azure Files (歌单 + 音频)
```

## 第一次配置（约 10 分钟）

1. 打开 [Azure Cloud Shell](https://shell.azure.com)，选 **Bash**，运行：

   ```bash
   curl -fsSL https://raw.githubusercontent.com/Dennis-Sosa/mob-life/main/infra/azure/setup.sh | bash
   ```

   想换区域：在前面加 `LOCATION=eastasia `（默认 `eastus`）。脚本可以重复运行，已有的资源会保留。

2. 脚本最后会打印：
   - **网站地址**（`https://mob-life.<随机>.<区域>.azurecontainerapps.io`）
   - **后台口令**：存好，打开 `/admin.html` 时填进去
   - 6 个 **GitHub Variables**

3. GitHub 仓库 → **Settings → Secrets and variables → Actions → Variables** → *New repository variable*，把 6 个变量逐个加进去（它们都不是密钥）。
   如果在 Cloud Shell 里先运行过 `gh auth login`，脚本会自动写入并触发部署，这一步可以跳过。

4. **Actions → deploy-azure → Run workflow**。最后一步会打印「上线成功」和地址。之后每次推送到 `main` 都会自动部署（GitHub Pages 版也同时更新）。

## 费用

| 资源 | 规格 | 大概费用 |
| --- | --- | --- |
| Container Registry | Basic | 约 $5 / 月（主要开销） |
| Container Apps | 0.5 vCPU / 1 GiB，没人访问时缩到 0 | 每月免费额度内基本为 0 |
| Storage（Azure Files） | 5 GiB 配额，LRS | 几分钱 |

没人访问时应用会缩到 0，第一次打开要等 10～20 秒冷启动。面试前想秒开：

```bash
az containerapp update -n mob-life -g mob-life-rg --min-replicas 1
```

结束后改回 `--min-replicas 0`。`--max-replicas` 必须保持 1：歌单存在文件里、实时推送在内存里，只能有一个实例。

## 常用命令

```bash
az containerapp logs show -n mob-life -g mob-life-rg --tail 100                                     # 看日志
az containerapp secret set -n mob-life -g mob-life-rg --secrets admin-token=<新口令>                   # 换后台口令
az containerapp revision restart -n mob-life -g mob-life-rg \
  --revision $(az containerapp show -n mob-life -g mob-life-rg --query properties.latestRevisionName -o tsv)  # 让新口令生效
az containerapp revision list -n mob-life -g mob-life-rg -o table                                   # 版本列表
az containerapp update -n mob-life -g mob-life-rg --image <ACR>.azurecr.io/mob-life:<旧 commit sha>   # 回滚
az group delete -n mob-life-rg --yes                                                                # 全部删除
```

## 本地跑同一个镜像

```bash
docker build -t mob-life .
docker run -p 8787:8787 -e ADMIN_TOKEN=换成你的口令 -v "$PWD/data:/app/data" mob-life
```

## 注意

- **版权**：上传到公开网站的歌曲属于公开传播。建议只在演示时上传，或者用「外链」填正版平台的地址。
- 写实人物模型不会进镜像（授权不允许再分发），浏览器会从原始出处加载。
