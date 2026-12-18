# AGENTS.md — 给接手「入画 · Into the Frame」的 AI agent

## 一句话
用户输入一句话 + 一张图 → 浏览器内单目深度估计 → 双层深度网格的 3D 场景 → 自动电影运镜 + 按情绪匹配的配乐。
Three.js + onnxruntime-web（Depth Anything V2 Small）+ WebAudio，Vite 构建；Express 后台可选（曲库、配乐代理、模型代理、Claude 导演）。
仓库名还叫 `mob-life`（以前是一个赌场游戏，已整体移除，历史在 git 里）。

`npm install`，可选 `npm run fetch-model`，然后 `npm run dev`（会把 `server/index.mjs` 一起带起来，见 `vite.config.js → autoApi`；`NO_API=1` 关闭）。开发时打开 5173。

## 流程（`src/main.js → generate()`）
1. `imageStats` 画面统计 + 全景检测（宽高比 1.9–2.1）
2. 并行：`localDirection`（本地导演）/ `remoteDirection`（有后台且配了 key 时）/ `estimateDepth`
3. 合并 Direction → `new World(...)` → `R.applyDirection(d)` → `cine.setScene(...)`
4. `A.player.playFor(d)` + `A.ambience.set(d)` → 进入观看

## 约定
- **调参只改 `src/config.js`**，新增参数也放进去并写中文注释。
- **Direction（导演指令）** 的字段、取值、JSON Schema 只在 `src/direct/schema.js` 定义，前端、`server/director.mjs`、`src/music/schema.js` 共用。
  加字段：改 `emptyDirection` / `cleanDirection` / `DIRECTION_JSON_SCHEMA` 三处，本地导演 `analyze.js` 也要给值。
  情绪 id 与 incompetech 的 feel 一一对应（`MOODS`），改了要重跑 `npm run build-catalog` 检查。
- **坐标**：相机原点看向 -Z；照片像素 (u,v) 的射线 = `((2u-1)·tanX, (1-2v)·tanY, -1)`，点 = 射线 × 平面深度 z（米）。近平面 `scene.near`，远 = near × `farRatio`。
- **深度图**是视差（0..1，1 = 近），在 1/z 空间线性映射到深度（`layers.js → toDepth`）。
- **网格**：前景层 renderOrder 2，背景层 1（polygonOffset），穹顶 0。新加的透明物体注意 renderOrder 和 `depthWrite`。
- **粒子**放在 (u, v, 深度) 空间里（`atmosphere.js`），新粒子类型：在 `PARTICLES`（schema）里登记 + `atmosphere.js` 里加参数。
- **镜头**：`Cinematographer.js` 里镜头按类型 `switch (type)` 计算（照片模式和全景模式各一段），新镜头两处都加 `case`，并在 `CAMERAS`（schema）里登记中文名；
  `FOLLOW` 决定接哪个镜头。所有镜头都会被"离原视点太远就拉回"的安全约束限制，别绕过它（绕太多会看穿照片）。
- **音乐**：
  - 曲目元数据 `public/music-catalog.json` 由 `npm run build-catalog` 生成（紧凑数组格式，见脚本注释），不含音频。
  - **不要提交任何音频文件**；`data/` 是后台运行时数据，已 gitignore。
  - `MusicPlayer.clock()` 返回 `{ bpm, beat, bar, level, analysed, playing }`，画面律动只用这个。
  - incompetech 曲目必须显示署名（`player.now.attribution`），UI 已显示，别去掉。
  - "我的曲库"的歌没有流派 / 速度 / 时长，排序时按情绪吻合度补分（`CONFIG.music.libraryFill` / `libraryPrefer`，`catalog.js → rankTracks`）：情绪对得上时优先放自己的歌。
  - 旧版赌场曲库：后台第一次启动新版时把旧歌单备份成 `data/playlist.casino-backup.json`，再把其中有音频的歌导入新曲库并打情绪标签（`server/casinoImport.mjs`），
    导入完写 `data/casino-import.done`，只做一次。
- **深度模型**不进仓库（`public/models/` 已 gitignore）。加载顺序：同源 `models/` → `/api/model/` 代理 → Hugging Face → hf-mirror，结果存 Cache Storage。
- **Claude 导演**（`server/director.mjs`）：Anthropic SDK，结构化输出（`output_config.format` = JSON Schema），开启了服务端拒答回退（`fallbacks: 'default'`）。
  只在服务端调用，key 只来自环境变量。有每 IP / 每天限流。前端拿不到结果时必须能退回本地导演。
- **部署**：推送 `main` 自动发布两份——`deploy.yml` → GitHub Pages（纯静态）；`deploy-azure.yml` → Azure Container Apps（完整版，见 `infra/azure/README.md`）。
  服务端运行时要用到的文件新增了，要加进 `Dockerfile` 的 COPY（目前：`dist/`、`server/`、`src/music/schema.js`、`src/direct/schema.js`、`public/playlist.json`）。
  浏览器专用依赖（three、onnxruntime-web）放 devDependencies，镜像里 `npm ci --omit=dev` 不装。
  Container Apps 必须保持 `maxReplicas: 1`（歌单是文件存储、SSE 在内存里）。
  观看页不要和后台保持长连接（`createStore({ live: false })`），否则副本缩不到 0、一直计费；只有曲库后台页开 SSE。

## 性能
- 场景约 40 万三角形（`scene.grid` 控制网格密度），只有几个网格 + 粒子，draw call 很少；主要开销在后期（景深 + Bloom）。
- 深度估计：WebGPU 用 fp16 模型；WASM 用 int8 量化模型、输入降到 434，在无 GPU 的测试容器里约 6–7 s。
- `main.js` 有自适应分辨率：帧时间持续偏高会逐级降低像素比。`?q=low`（手机默认）关闭景深、网格降到 400、贴图降到 2048。

## 调试
浏览器控制台：`window.IF`（`CONFIG / THREE / renderer / scene / camera / cine / S / A / generate / setImage`）。
- `IF.S.world.layers`：`z`（前景深度）、`zb`（背景层深度）、`edges`、`fg`、`stats`（撕裂数、吸附数、补色比例）
- `IF.S.direction`：当前导演指令；`IF.S.depth`：深度结果（`method` / `backend` / `ms`）
- `IF.A.player.now` / `IF.A.player.next()` / `IF.A.player.clock()`
- `IF.cine.setStyle('vertigo')`；按 `D` 看深度可视化

## 已知限制 / TODO
- 单张图的背景补色是 push-pull 平滑填充，大角度绕到大物体后面会看到糊的一块；可以接 LaMa 之类的 inpainting 模型。
- 深度是相对深度（仿射不变），尺度靠 `near / farRatio` 猜；人像特写、俯拍等构图可能需要调。
- Claude 导演未在本仓库里用真实 key 测过（没有 key）；接口按 SDK 文档写，前端在它失败时会退回本地分析。
- 候选短名单只含 incompetech 曲目，Claude 选不到"我的曲库"里的歌（本地排序里有加分）。
- incompetech 的音频没有 CORS：纯静态版只能外链播放，不能做律动分析，也录不进视频。
