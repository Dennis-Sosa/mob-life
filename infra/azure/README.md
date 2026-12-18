# 部署到 Azure（完整版：网页 + 后台）

GitHub Pages 上的是纯静态版：深度估计、选歌、运镜全在浏览器里跑，incompetech 的曲子直接外链播放（不能做节拍分析），
"我的曲库"只存在每个访客自己的浏览器里。Azure 上跑的是**完整版**，多了：

- incompetech 曲目同源代理 + 缓存（`/api/music/`）→ 画面可以跟着音乐律动；
- 深度模型代理 + 缓存（`/api/model/`）→ 访客所在网络连不上 Hugging Face 也能加载；
- 可选的 **Claude 导演**（`/api/direct`，配了 `ANTHROPIC_API_KEY` 才开启）→ 看图读句子，给出情绪、运镜、粒子和选曲；
- 曲库后台：上传音频、给歌打情绪标签，所有访客实时同步（SSE 推送），有口令（`ADMIN_TOKEN`）保护；
- 歌单、音频、缓存都在 Azure Files 里，重新部署、重启都不会丢。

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

订阅是**即用即付**：超出免费额度的部分按量扣费。

- **观看页不和后台保持长连接**，只有曲库后台页（`/admin.html`）实时同步。
  - 长连接也算"正在处理的请求"，会让副本一直开着、一直计费。
  - 所以后台页用完就关掉。
- **建议设一个预算提醒**，费用接近时会发邮件：
  - 在 Azure 门户里打开「成本管理」→「预算」→「添加」；
  - 金额设为每月 $10，提醒阈值设为 80% 和 100%。

没人访问时应用会缩到 0，第一次打开要等 10～20 秒冷启动。面试前想秒开：

```bash
az containerapp update -n mob-life -g mob-life-rg --min-replicas 1
```

结束后改回 `--min-replicas 0`。`--max-replicas` 必须保持 1：歌单存在文件里、实时推送在内存里，只能有一个实例。

## 可选：开启 Claude 导演

```bash
az containerapp secret set -n mob-life -g mob-life-rg --secrets anthropic-key=<你的 API key>
az containerapp update -n mob-life -g mob-life-rg --set-env-vars ANTHROPIC_API_KEY=secretref:anthropic-key
```

每次生成调用一次 Claude（一张 768px 的图 + 一句话 + 24 首候选曲目，结构化 JSON 输出）。
防刷：默认每个 IP 每小时 30 次、全站每天 500 次，可用环境变量 `DIRECTOR_PER_HOUR` / `DIRECTOR_PER_DAY` 调整；
`DIRECTOR=off` 临时关闭。没配 key 或额度用完时前端自动退回本地分析，不影响使用。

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

- **旧版（赌场）曲库**：新版第一次启动时，旧歌单备份为 `playlist.casino-backup.json`，其中已经有音频的歌会自动导入"我的曲库"并打好情绪标签（只导入一次）。
  标签可以在 `/admin.html` 里改；情绪对得上的画面会优先放这些歌。
- **版权**：上传到公开网站的歌曲属于公开传播。建议只在演示时上传，或者用「外链」填正版平台的地址。
- 深度模型不进镜像，第一次使用时由后台从 Hugging Face 下载并缓存（两个文件，各几十 MB）。
- incompetech 配乐缓存默认上限 1.5 GB（`MUSIC_CACHE_MB` 可调），超出时删最久没用的。
