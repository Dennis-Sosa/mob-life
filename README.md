# 入局 · The Family

**写下你的姓，看一部以你为主角的黑帮短片。**

▶ 完整版（Azure，剧照库 / 曲库存在服务器上，所有访客看到同一部片子）：https://mob-life.thankfulbush-d1a59b30.eastus.azurecontainerapps.io/
▶ 静态版（GitHub Pages，剧照和曲库只存在你自己的浏览器里）：https://dennis-sosa.github.io/mob-life/
（桌面 Chrome / Edge 效果最好；Azure 版没人访问时会休眠，第一次打开约等 20 秒）

> 输入「王」，按「入局」。
> 夜里的街道慢慢推近；镜头横移扫过一排站着的手下；推到一个打手的脸上，字幕写着"他跟了你十年，从来没问过为什么"；
> 桌上的杯子；又一排人；最后镜头拉开，片名浮出来——**王氏家族**。镜头都切在配乐的小节线上。

---

## 它做了什么

```
后台剧照库（admin.html）                         入口页
  上传剧照 ─▶ 缩到 2048px + 浏览器里算好景深 ─┐     你的姓
  标用途：场景全景 / 手下群像 / 打手特写 / 老大视角 │        │
  特写点一下脸 = 镜头推近的位置；可写字幕        │        ▼
                                               └─▶ 排镜头（6 个镜头 + 收尾）
                                                     ├─ 每张剧照 → 双层深度网格的 3D 场景
                                                     ├─ 每个镜头一种运镜：推进 / 横移 / 特写推近 / 升降 / 眩晕变焦
                                                     ├─ 配乐：按"暗黑 · 悬疑 · 律动"选曲，后台曲库里的歌优先
                                                     └─ 在小节线上硬切，第二人称字幕，片尾片名卡 → 可以录成视频
```

**短片**（`src/film/`）
- 镜头表在 `CONFIG.film.plan`：全景 → 群像 → 特写 → 特写 → 物件 → 群像 → 收尾（拉开 + 片名卡）。某种用途的剧照不够时用别的补位；同一张图被重复使用时换一种运镜。
- 每个镜头长几小节，按配乐的 BPM 换算成秒（限制在 4.5–13 秒）。到点后等下一条小节线再切（配乐能做律动分析时）。
- 所有剧照在开演前读进内存；下一个镜头的 3D 场景在当前镜头末尾先搭好，小节线一到直接换上。
- 字幕：后台给剧照写了字幕就用后台的，否则用默认台词（原创，第二人称）。片名 = 你的姓 + 「氏家族」。
- 结束后可以「再来一遍」（换一种镜头顺序）或「录成视频」（从头录到尾，片尾自动保存）。

**剧照库**（`admin.html` → 剧照库）
- 上传时在浏览器里缩图、跑深度模型，把景深存成 16 位 PNG 一起上传。看片的人不用再下载模型、不用等推理。
- 特写要点一下脸：镜头会从原始视角推近到那里。
- 有后台时存在服务器上（写操作需要 `ADMIN_TOKEN`）；纯静态版存在浏览器 IndexedDB 里。
- **版权**：仓库里不放任何剧照。电影剧照的版权属于片方，演员（包括群演）有肖像权；网站是公开的，上传就是公开传播。只用你有权使用的图片：自己拍的照片、获得授权的图片，或已进入公有领域的老电影剧照（例如美国 1930 年及以前上映的黑帮片）。

**3D 场景**（`src/scene/`）
- 每个深度像素一个顶点，沿相机射线反投影；深度断层处把三角形"撕开"，物体真正分出前后。
- 断层附近按颜色把像素吸附到"更像的那一侧"，去掉轮廓上的光晕。
- 前景物体后面补一层背景面（push-pull 补色），镜头绕过去时看到的是背景，不是窟窿。
- 照片四周外延一圈，用镜像模糊贴图 + 噪声软边溶解进环境穹顶。
- 开场镜头里照片先是平的，几秒内"长"出深度；之后的镜头直接切进 3D。

**运镜**（`src/camera/Cinematographer.js`）
- 镜头：环绕、推进、眩晕变焦、升降、平移、螺旋、漂浮、特写推近（朝后台标好的脸推近）。
- 拖动 / 滚轮 / 双指 / 手机陀螺仪可以随时接管，松手几秒后交还。镜头离原始视点太远会被拉回，避免看穿。
- 后期：景深（对焦主体）、Bloom、调色、颗粒、电影遮幅。

**配乐**（`src/music/`）
- 曲库是 incompetech（Kevin MacLeod，CC BY 4.0）的 1,194 首曲目元数据，不含音频。
- 后台「曲库」里自己上传的歌打上情绪标签后参与匹配，情绪对得上时优先放。
- 有后台时，曲目走同源代理（`/api/music/`），可以做律动分析，镜头切在小节线上。纯静态版外链播放，不能分析，镜头按时间切。
- 加载失败会自动换曲，最后退到程序实时合成的配乐。

---

## 快速开始

需要 Node.js 20.19+ 或 22.12+。

```bash
npm install
```

```bash
npm run fetch-model    # 可选：把深度模型下载到 public/models/（不下也行，浏览器会从 Hugging Face 直接加载）
```

```bash
npm run dev            # 开发服务器 + 后台 API 一起启动，打开 http://localhost:5173/
```

```bash
npm start              # 构建 + 启动后台：网页、后台、API 都在 http://localhost:8787（和线上 Azure 版一样）
```

```bash
npm run build          # 多文件构建 → dist/，可直接放 GitHub Pages
```

```bash
npm run build:single   # 单文件构建 → dist-single/index.html（依赖 CDN 加载 ORT 和模型）
```

- 先打开 `admin.html` 上传剧照，再回首页入局。
- 开发时打开 5173，不是 8787。`NO_API=1 npm run dev` 不带后台。
- 走代理下载模型 / 曲库时：设置 `HTTPS_PROXY` 并加 `NODE_USE_ENV_PROXY=1`。
- URL 加 `?q=low` 或 `#low` 强制低画质（手机默认低画质），入口页上也能切换。

---

## 操作（放映时）

| 按键 | 作用 |
|---|---|
| 拖动 / 滚轮 / 双指 | 接管镜头（松手几秒后交还） |
| `→` | 下一个镜头 |
| `N` | 换一首配乐 |
| `M` | 静音 |
| `L` | 电影遮幅 |
| `S` | 截图 |
| `R` | 录屏（再按一次结束，最长 120 秒） |
| `H` | 隐藏 / 显示界面 |
| `D` | 景深可视化（调试） |
| `Esc` | 离开 |

---

## 目录结构

```
src/
  main.js                 流程：入口页（你的姓 + 剧照库状态）→ 准备 → 放映 → 片尾；HUD、快捷键、截图录屏
  config.js               所有可调参数（中文注释），短片相关在 CONFIG.film
  film/Film.js            短片：排镜头、预加载、提前搭场景、踩小节切、字幕、片名
  film/schema.js          剧照库数据结构（前后端共用）
  film/StillsPanel.js     后台的剧照库页面（上传、算景深、标用途 / 焦点 / 字幕）
  film/depthCodec.js      景深 ⇄ 16 位 PNG
  vision/image.js         读图、缩放、画面统计
  vision/depth.js         深度估计：onnxruntime-web（WebGPU → WASM），多源下载 + Cache Storage 缓存
  scene/layers.js         深度 → 双层网格：边缘吸附、撕裂、背景层推远与补色
  scene/World.js          组装场景：照片网格、环境穹顶、粒子
  scene/shaders.js        照片 / 穹顶着色器
  scene/atmosphere.js     GPU 粒子
  camera/Cinematographer.js  运镜 + 手动接管
  core/renderer.js        渲染器与后期（景深、Bloom、调色）
  direct/schema.js        导演指令（Direction）：情绪、运镜、粒子、调色的字段和取值
  music/catalog.js        曲目库加载与打分排序
  music/Player.js         双路交叉淡入淡出播放器、律动分析、失败回退
  music/Generative.js     程序实时合成配乐
  music/Ambience.js       环境声床
  music/store.js          剧照库 + 曲库的存储（服务器 / 浏览器本地两种）
  music/AdminPanel.js · admin-main.js   后台（剧照库 / 曲库两个标签页）
server/
  index.mjs               Express：静态文件、剧照库 / 曲库 API、SSE
  musicProxy.mjs          incompetech 同源缓存代理
  modelProxy.mjs          深度模型缓存代理
  casinoImport.mjs        一次性：把旧版赌场歌单里有音频的歌导入曲库
scripts/
  fetch-model.mjs         下载深度模型到 public/models/
  build-catalog.mjs       从 incompetech 官方 JSON 生成 public/music-catalog.json
```

调试：浏览器控制台里的 `window.IF`（`CONFIG / THREE / renderer / scene / camera / cine / film / S / A / begin / refreshStills`）。

---

## 部署

推送到 `main` 自动发布两份：

- `.github/workflows/deploy.yml` → GitHub Pages（纯静态，构建时顺带下载深度模型）
- `.github/workflows/deploy-azure.yml` → Azure Container Apps（完整版，仓库 Variables 没配时自动跳过）。见 [infra/azure/README.md](infra/azure/README.md)

## 版权

代码和默认台词原创；"教父"在这里只是泛称，和任何电影无关。剧照由使用者自己上传，责任由上传者承担。
深度模型、配乐、字体等第三方素材的出处和授权见 [CREDITS.md](CREDITS.md)。
incompetech 的曲目播放时界面上会显示署名（CC BY 4.0 要求）。录成的视频若要公开发布，请在简介里保留同样的署名。
