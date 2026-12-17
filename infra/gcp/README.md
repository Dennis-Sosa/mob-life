# 部署到 Google Cloud Run（完整版：网页 + 后台）

GitHub Pages 上的是纯静态版。Cloud Run 上跑的是**完整版**，和以前的 Azure 版功能一样：

- incompetech 曲目同源代理 + 缓存（`/api/music/`）→ 画面可以跟着音乐律动，录屏能录进音乐；
- 深度模型代理 + 缓存（`/api/model/`）；
- 可选的 **Claude 导演**（`/api/direct`，配了 `ANTHROPIC_API_KEY` 才开启）；
- 曲库后台：上传音频、打情绪标签，所有打开后台页的人实时同步，有口令（`ADMIN_TOKEN`）保护；
- 歌单、音频、缓存存在 Cloud Storage 桶里，重新部署、重启都不会丢。

```
git push main ──▶ GitHub Actions（Workload Identity / OIDC 登录，无密钥）
                    ├─ docker build ──▶ Artifact Registry
                    └─ gcloud run deploy ──▶ Cloud Run ──挂载──▶ Cloud Storage 桶（歌单 + 音频 + 缓存）
```

## 第一次配置（约 10–15 分钟）

1. **准备项目**：在 [Google Cloud 控制台](https://console.cloud.google.com/projectcreate) 新建一个项目（建议专门给入画用，以后删项目就全部清干净），
   并在「结算」里给它绑定结算账号。**没有结算账号，Cloud Run 和 Artifact Registry 都启用不了**；
   新账号的免费试用额度用完或到期后，也要升级成付费账号，服务才会继续运行（低流量基本在免费额度内，见下面的费用表）。

2. 打开 [Cloud Shell](https://shell.cloud.google.com)，运行（把 `<项目 ID>` 换成你的）：

   ```bash
   gcloud config set project <项目 ID>
   ```

   ```bash
   curl -fsSL https://raw.githubusercontent.com/Dennis-Sosa/mob-life/main/infra/gcp/setup.sh | bash
   ```

   脚本可以重复运行，已有的资源会跳过。结束时打印：
   - **网站地址**（`https://mob-life-<随机>.<区域>.run.app`）
   - **后台口令**（存好，在曲库后台右上角填入）
   - 6 个要填到 GitHub 的 **Variables**

3. GitHub 仓库 → **Settings → Secrets and variables → Actions → Variables** 标签页，逐个添加打印出来的 6 个变量
   （`GCP_PROJECT_ID`、`GCP_REGION`、`GCP_SERVICE`、`GCP_AR_REPO`、`GCP_WIF_PROVIDER`、`GCP_DEPLOY_SA`，都不是密钥）。
   Cloud Shell 里如果登录了 `gh`，脚本会自动写好并触发部署。

4. **Actions → deploy-gcp → Run workflow**。几分钟后 Smoke test 通过就上线了；以后每次推送到 `main` 都会自动上线。
   第一次部署完成之前，网站地址显示的是 Cloud Run 的占位页面。

5. 不再用 Azure 的话：在同一个 Variables 页面删掉 `AZURE_CLIENT_ID`，`deploy-azure` 就会自动跳过，不再每次报错。

## 大概费用

| 资源 | 规格 | 大概费用 |
| --- | --- | --- |
| Cloud Run | 1 vCPU / 1 GiB，只在处理请求时计费，没人访问时缩到 0 | 低流量在每月免费额度内 |
| Artifact Registry | 只留最近 3 个镜像版本 | 按存储量计费，有少量免费额度，每月几分钱 |
| Cloud Storage | 标准存储，同区域，关闭软删除 | 歌单 + 上传的音频 + 缓存（配乐缓存上限 400 MB），每月几分钱 |
| Secret Manager | 1–2 个密钥 | 免费额度内 |

以 [Google Cloud 定价](https://cloud.google.com/pricing) 为准。省钱的几个设计：
- 观看页不和后台保持长连接（只有曲库后台页会），没人访问时实例能真正缩到 0；
- 配乐缓存上限 400 MB（环境变量 `MUSIC_CACHE_MB`），超出时删最久没用的；
- 默认区域 `us-central1`。

没人访问时第一次打开要等几秒冷启动。想秒开（会按常驻实例计费）：

```bash
gcloud run services update mob-life --region us-central1 --min-instances 1
```

用完改回 `--min-instances 0`。`--max-instances` 必须保持 1：歌单存在文件里、实时推送在内存里，只能有一个实例。

## 可选：开启 Claude 导演

在 Cloud Shell 里运行（key 输入时不显示，也不会进命令历史）：

```bash
read -rsp "Anthropic API key: " K && printf %s "$K" | gcloud secrets create mob-life-anthropic-key --data-file=- && unset K
```

```bash
gcloud secrets add-iam-policy-binding mob-life-anthropic-key --member="serviceAccount:mob-life-run@$(gcloud config get-value project).iam.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
```

```bash
gcloud run services update mob-life --region us-central1 --update-secrets=ANTHROPIC_API_KEY=mob-life-anthropic-key:latest
```

每次生成调用一次 Claude，按量计费。防刷：默认每个 IP 每小时 30 次、全站每天 500 次，可用环境变量
`DIRECTOR_PER_HOUR` / `DIRECTOR_PER_DAY` 调整（`gcloud run services update ... --update-env-vars=DIRECTOR_PER_DAY=200`）。

## 常用命令

```bash
gcloud run services logs read mob-life --region us-central1 --limit 100     # 看日志
```

```bash
gcloud run revisions list --service mob-life --region us-central1           # 版本列表
```

```bash
gcloud run services update-traffic mob-life --region us-central1 --to-revisions=<版本名>=100   # 回滚到某个版本
```

换后台口令（加一个新版本，再让服务重新读取）：

```bash
read -rsp "新口令: " T && printf %s "$T" | gcloud secrets versions add mob-life-admin-token --data-file=- && unset T
```

```bash
gcloud run services update mob-life --region us-central1 --update-secrets=ADMIN_TOKEN=mob-life-admin-token:latest
```

全部删除（如果这是专门给入画建的项目）：

```bash
gcloud projects delete <项目 ID>
```

## 注意

- **版权**：上传到公开网站的歌曲属于公开传播。建议只在演示时上传，或者用「外链」填正版平台的地址。
- 深度模型不进镜像，第一次使用时由后台从 Hugging Face 下载并缓存到桶里（两个文件，共约 77 MB）。
- 数据目录是用 Cloud Storage FUSE 挂载的桶，适合歌单和音频这种整文件读写；容器以 `node` 用户（uid 1000）运行，挂载参数里已设好文件属主。
- 以前 Azure 版里上传的音频不会自动迁移：Azure 订阅恢复后可以从文件共享 `mob-life-data` 下载，再在新后台里重新上传。
