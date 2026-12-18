# AGENTS.md — 给接手「入局 · The Family」的 AI agent

## 一句话
用户写下自己的姓 → 用后台剧照库里的剧照拼成一部约一分钟的黑帮短片（"你"是教父）：每张剧照在浏览器里变成双层深度网格的 3D 场景，
每个镜头一种电影运镜，配乐按情绪匹配，镜头切在小节线上，第二人称字幕，片尾是"X氏家族"片名卡。
Three.js + onnxruntime-web（Depth Anything V2 Small）+ WebAudio，Vite 构建；Express 后台可选（剧照库、曲库、配乐代理、模型代理）。
仓库名还叫 `mob-life`（最早是赌场游戏，后来是"一句话 + 一张图"的通用 3D 照片产品，都已移除，历史在 git 里）。

`npm install`，可选 `npm run fetch-model`，然后 `npm run dev`（会把 `server/index.mjs` 一起带起来，见 `vite.config.js → autoApi`；`NO_API=1` 关闭）。开发时打开 5173。
先在 `admin.html` 上传剧照，首页才能入局。

## 流程（`src/main.js → begin()`）
1. 读剧照库 → `cleanDirection(CONFIG.film.direction)`（整部片子的调色 / 粒子 / 选曲情绪）
2. `film.prepare(items, { name, seed })`：`planShots` 排镜头表，把用到的每张剧照（图片 + 景深）读进内存，缺景深的现算
3. `A.player.playFor(d)`，最多等 `CONFIG.film.waitMusic` 秒让配乐响起来
4. `R.applyDirection(d)` → `film.start(d)` → 放映；每帧 `film.update(dt, A.player.clock())`
5. 收尾镜头：`onTitle` 片名卡 → `onEnd` 淡出 → 片尾（再来一遍 / 录成视频 / 离开）

## 约定
- **调参只改 `src/config.js`**，新增参数也放进去并写中文注释。短片相关都在 `CONFIG.film`（镜头表、每种用途的运镜和小节数、收尾、提前搭场景的秒数等）。
- **短片**（`src/film/Film.js`）：
  - 镜头在小节线上硬切（配乐能做律动分析时；否则按时间切）。所有剧照开演前就读好；下一个镜头的 `World` 在当前镜头末尾（`prebuild` 秒前）先搭好不显示，切的时候只是换上，别把搭场景挪回切点。
  - 镜头计时用真实帧时间（`main.js` 传未截断的 dt），掉帧时也要和配乐对得上。
  - 默认台词在 `LINES`，必须原创、第二人称；**不要引用任何电影的台词、角色名、配乐**，"教父"只当泛称用。
  - 片名：`familyTitle(name)`（1–2 个汉字 → "X氏家族"，其他 → "X 家族"）。
- **剧照库**：数据结构和校验只在 `src/film/schema.js`（前后端共用）。用途 `ROLES`：scene / crew / face / prop。
  - 上传时（`StillsPanel.js`）在浏览器里缩图 + 算景深，景深存成 16 位 PNG（R 高字节、G 低字节，`depthCodec.js`）一起上传。
  - 服务端 `PUT /api/stills` 只改用途 / 字幕 / 备注 / 焦点 / 顺序 / 删除；图片地址由服务器分配，客户端改不了。
  - **仓库里不放任何剧照**；`data/` 已 gitignore。后台页面上的版权提醒别去掉。
- **Direction（导演指令）** 的字段和取值只在 `src/direct/schema.js` 定义，前端、`src/music/schema.js`、服务端共用。
  加字段：改 `emptyDirection` / `cleanDirection`，`CONFIG.film.direction` 给值。
  情绪 id 与 incompetech 的 feel 一一对应（`MOODS`），改了要重跑 `npm run build-catalog` 检查。
- **坐标**：相机原点看向 -Z；照片像素 (u,v) 的射线 = `((2u-1)·tanX, (1-2v)·tanY, -1)`，点 = 射线 × 平面深度 z（米）。近平面 `scene.near`，远 = near × `farRatio`。
  `World.pointAt(u, v)` 把图上一点（比如后台标的脸）换成 3D 坐标。
- **深度图**是视差（0..1，1 = 近），在 1/z 空间线性映射到深度（`layers.js → toDepth`）。
- **网格**：前景层 renderOrder 2，背景层 1（polygonOffset），穹顶 0。新加的透明物体注意 renderOrder 和 `depthWrite`。
- **粒子**放在 (u, v, 深度) 空间里（`atmosphere.js`），新粒子类型：在 `PARTICLES`（schema）里登记 + `atmosphere.js` 里加参数。
- **镜头**：`Cinematographer.js` 里镜头按类型 `switch (type)` 计算（照片模式和全景模式各一段），新镜头两处都加 `case`，并在 `CAMERAS`（schema）里登记中文名；
  `FOLLOW` 决定接哪个镜头。短片用 `setScene(world, d, seed, { type, dur, hold: true, subject })` 指定镜头并停在这个镜头上。
  所有镜头都会被"离原视点太远就拉回"的安全约束限制，别绕过它（绕太多会看穿照片）。
- **音乐**：
  - 曲目元数据 `public/music-catalog.json` 由 `npm run build-catalog` 生成（紧凑数组格式，见脚本注释），不含音频。
  - **不要提交任何音频文件**。
  - `MusicPlayer.clock()` 返回 `{ bpm, beat, bar, level, analysed, playing }`，切镜头和画面律动只用这个。
  - incompetech 曲目必须显示署名（`player.now.attribution`），UI 已显示，别去掉。
  - "我的曲库"的歌没有流派 / 速度 / 时长，排序时按情绪吻合度补分（`CONFIG.music.libraryFill` / `libraryPrefer`，`catalog.js → rankTracks`）：情绪对得上时优先放自己的歌。
  - 旧版赌场曲库：后台第一次启动时把旧歌单备份成 `data/playlist.casino-backup.json`，再把其中有音频的歌导入新曲库并打情绪标签（`server/casinoImport.mjs`），
    导入完写 `data/casino-import.done`，只做一次。
- **深度模型**不进仓库（`public/models/` 已 gitignore）。加载顺序：同源 `models/` → `/api/model/` 代理 → Hugging Face → hf-mirror，结果存 Cache Storage。
- **部署**：推送 `main` 自动发布两份——`deploy.yml` → GitHub Pages（纯静态）；`deploy-azure.yml` → Azure Container Apps（完整版，见 `infra/azure/README.md`）。
  服务端运行时要用到的文件新增了，要加进 `Dockerfile` 的 COPY（目前：`dist/`、`server/`、`src/music/schema.js`、`src/direct/schema.js`、`src/film/schema.js`、`public/playlist.json`）。
  浏览器专用依赖（three、onnxruntime-web）放 devDependencies，镜像里 `npm ci --omit=dev` 不装。
  Container Apps 必须保持 `maxReplicas: 1`（剧照库 / 歌单是文件存储、SSE 在内存里）。
  看片页不要和后台保持长连接（`createStore({ live: false })`），否则副本缩不到 0、一直计费；只有后台页开 SSE。

## 性能
- 每个镜头约 40 万三角形（`scene.grid` 控制网格密度），只有几个网格 + 粒子，draw call 很少；主要开销在后期（景深 + Bloom）。
- 搭一个镜头的 `World` 在无 GPU 的测试容器里约 0.2–0.27 s，放在镜头末尾做；换上只要 1 ms。
- 深度估计：WebGPU 用 fp16 模型；WASM 用 int8 量化模型、输入降到 434。剧照上传时就算好，看片时不跑模型。
- `main.js` 有自适应分辨率：帧时间持续偏高会逐级降低像素比。`?q=low`（手机默认）关闭景深、网格降到 400、贴图降到 2048。

## 调试
浏览器控制台：`window.IF`（`CONFIG / THREE / renderer / scene / camera / cine / film / S / A / begin / refreshStills`）。
- `IF.film.shots`：镜头表（用途、运镜、小节数、字幕）；`IF.film.i` / `IF.film.t`：当前镜头和已播秒数；`IF.film.skip()`
- `IF.film.world.layers`：`z`（前景深度）、`zb`（背景层深度）、`edges`、`fg`、`stats`（撕裂数、吸附数、补色比例）
- `IF.S.direction`：整部片子的导演指令；`IF.S.stills`：剧照库
- `IF.A.player.now` / `IF.A.player.next()` / `IF.A.player.clock()`
- 放映时按 `D` 看深度可视化，`→` 跳到下一个镜头

## 已知限制 / TODO
- 单张图的背景补色是 push-pull 平滑填充，大角度绕到大物体后面会看到糊的一块；可以接 LaMa 之类的 inpainting 模型。
- 深度是相对深度（仿射不变），尺度靠 `near / farRatio` 猜；人像特写、俯拍等构图可能需要调。
- 剧照是用户上传的，版权由上传者负责；后台只能提醒，不能检查。
- incompetech 的音频没有 CORS：纯静态版只能外链播放，不能做律动分析（镜头按时间切），也录不进视频。
