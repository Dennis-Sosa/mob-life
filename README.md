# MOB LIFE

**第一章 · 黑曜皇庭 OBSIDIAN ROYALE**

▶ **完整版（Azure，曲库后台所有访客同步）：https://mob-life.thankfulbush-d1a59b30.eastus.azurecontainerapps.io/** · 后台 [/admin.html](https://mob-life.thankfulbush-d1a59b30.eastus.azurecontainerapps.io/admin.html)
▶ **静态版（GitHub Pages）：https://dennis-sosa.github.io/mob-life/** · 曲库只存在访客自己的浏览器
（桌面浏览器 + 耳机效果最佳；Azure 版没人访问时会休眠，第一次打开约等 20 秒）

> 雨夜的霓虹、轮盘的回响、吧台后那扇不存在的门。
> Mob Life 是一个可以在浏览器里 360° 沉浸体验的黑帮世界。第一个场景是黑帮赌场“黑曜皇庭”——先用 **一镜到底** 的长镜头穿过整座赌场，然后把控制权交给你，第三人称自由巡视。

Three.js + WebAudio 实现。建筑、贴图、道具、音效全部由代码生成；人物是 **Ready Player Me 写实头像 + 真人动作捕捉**，分属六个虚构帮派；BGM 是一份 **30 首说唱 / 影视原声歌单**，带一个可以上传、替换、排序、绑定场景的**曲库后台**。

---

## 快速开始

需要 Node.js 20.19+ 或 22.12+（`node -v` 查看）。

```bash
npm install
npm run fetch-assets # 可选：把写实人物 + 动作捕捉下载到 public/models/（离线可用、加载更快）
npm run dev          # 一条命令：游戏开发服务器 + 曲库后台 API 一起启动
```

然后打开终端里 `Local:` 那一行的地址（默认 http://localhost:5173/），曲库后台在 http://localhost:5173/admin.html 。按 `Ctrl+C` 两个一起停。

```bash
npm start            # 构建 + 启动后台：游戏、曲库后台、API 都在 http://localhost:8787（和线上 Azure 版一样）
npm run build        # 多文件构建 -> dist/（index.html 游戏 + admin.html 曲库后台），可直接放 GitHub Pages
npm run build:single # 单文件构建 -> dist-single/index.html，双击即可离线打开
```

- 开发时**不要**打开 `:8787`：那是后台 API，没构建过的话那里没有网页。只有 `npm start` 之后 `:8787` 才是完整网站。
- `npm run server` 只单独启动后台 API，一般用不到（`npm run dev` 会自动带起来；已经有后台在跑时不会重复启动）。
- `fetch-assets` 下载失败也不影响启动：缺的文件浏览器会直接从 GitHub 加载，再不行就用程序化人偶。需要走代理时设置 `HTTPS_PROXY` 并加 `NODE_USE_ENV_PROXY=1` 重新运行即可。
- URL 加 `?q=low` 或 `#low` 可强制低画质（关闭镜面反射与阴影），菜单里也可以切换。
- URL 加 `#mannequin` 强制使用程序化人偶（不加载写实人物，最省性能）。

## 体验内容

| 区域 | 内容 |
|---|---|
| 雨夜街道 | 霓虹招牌、遮雨棚、天鹅绒排队栏、三台老爷车、湿地面倒影、门童与保镖 |
| 主厅 | 黑金大理石镜面地面、藻井天花、6 盏水晶吊灯、体积光、雪茄烟雾 |
| 中央轮盘 | 可玩：押红 $2,500，转盘与小球真实物理减速落袋，赢了人群欢呼 |
| 21 点 / 德州 | 荷官发牌、赌客坐姿动画、筹码与扑克牌 |
| 头奖长廊 | 40+ 台老虎机，可玩：拉杆、三列滚轴、跑马灯，三连号触发钞票雨 |
| 夜莺舞台 | 驻唱歌手 + 钢琴师，红色追光，可以给小费 |
| 夜曲酒吧 | 400+ 瓶酒的镜面酒架，可以点威士忌（会"喝醉"：画面晃动 + 重影） |
| 点钞房 | 吧台后那扇门：单个吊灯泡、点钞机、成堆现金、保险柜、打手。可以"顺"一沓钱 |
| VIP 贵宾层 | 高额德州、天鹅绒卡座、舞女、二当家 |
| 教父办公室 | 银行家台灯、肖像油画、书柜、地球仪酒柜、桌上的左轮。老板 Don Varga 有一整套台词 |

## 人物：六个帮派，近百人

写实人物用 Ready Player Me 头像 + 动作捕捉（站立、走、跑、说话、跳舞），再叠一层程序化姿势（坐下、发牌、双手交叠站岗、抽雪茄、俯身看轮盘、点钞、托盘、握麦），所以既有真人的重心和呼吸，又能贴合赌桌、沙发、吧台这些具体位置。

| 帮派（均为虚构） | 造型 | 地盘 |
|---|---|---|
| 瓦尔加家族 Varga Family | 深色西装、软呢礼帽、雪茄、光头保镖 | 赌场的主人：大门、办公室、点钞房、巡场 |
| 南区黑钻帮 Southside Black Diamonds | 滑雪头套、毛线帽、兜帽、金链、墨镜 | 头奖长廊、门外雨里 |
| 太阳卡特尔 Cartel del Sol | 米白西装、宽檐帽、金链、络腮胡 | 中央轮盘、21 点、VIP |
| 北极熊兄弟会 Polar Bear Brotherhood | 黑皮夹克质感、报童帽或光头、银链、魁梧 | 夜曲酒吧、左侧德州桌 |
| 夜樱会 Yozakura-kai | 黑白西装、墨镜、寸头 | VIP 高额德州 |
| 煤烟巷剃刀帮 Soot Row Razors | 报童帽、粗呢、大衣色 | 右侧德州桌、卡座 |

另有荷官、酒保、女侍、驻唱、钢琴师、名媛、豪客、会计、议员、醉汉。共约 97 个 NPC，各有台词，靠近会主动搭话；按 E 对话时站着的人会切换成说话动作。

**性能做法**（面试可讲）：每个底模的 10 个子网格 + 程序化配饰在加载时合并成一个 SkinnedMesh、贴图打包成一张图集 → **每个人 1 次 draw call**；所有人共享顶点缓冲，每人只多一份 3 字节/顶点的顶点色（帮派配色）和按部件组合缓存的索引缓冲；远处的人降频更新动画、不进地面镜面反射。

## 操作

| 按键 | 作用 |
|---|---|
| `W A S D` / 方向键 | 移动（相对镜头方向） |
| `Shift` | 跑 |
| 鼠标 | 点击画面后锁定，360° 环视；滚轮拉近拉远 |
| `E` | 交互 / 对话 |
| `M` | 撒钱（$5,000） |
| `C` | 切换左右过肩视角 |
| `B` | 音乐开关 |
| `N` | 下一首 |
| `P` | 打开曲库后台 |
| `T` | 重播一镜到底开场 |
| `空格` / `Esc` | 跳过开场 |
| `H` | 帮助 |
| 触屏 | 左半屏摇杆移动，右半屏拖动转视角，右下角 E 按钮 |

## 音乐：30 首歌单 + 曲库后台

默认歌单（`public/playlist.json`）偏凶狠的 flow：Pop Smoke、King Von、Chief Keef、G Herbo、Lil Durk、Pooh Shiesty、Drake、Future、几首冷门但够劲的 Lil Baby，再加上影视原声：《浴血黑帮》Red Right Hand、《权欲》Big Rich Town、《疤面煞星》、《危险游戏》Gangsta's Paradise、50 Cent《Many Men》。

**场景绑定**：每个区域可以绑一首歌，走进去 1.2 秒后交叉淡入；离开再回来时接着上次的位置放。

| 场景 | 默认曲目 |
|---|---|
| 雨夜街道（开场） | Red Right Hand — Nick Cave & The Bad Seeds |
| **进门 → 大厅** | **In My Dark Fitted — Foxx**（一镜到底第 11.5 秒镜头穿过大门时切入，一直铺到大厅；自由模式从街上走进门也会触发） |
| 中央轮盘 | Dior — Pop Smoke |
| 头奖长廊 | Love Sosa — Chief Keef |
| 夜莺舞台 | Gangsta's Paradise — Coolio |
| 夜曲酒吧 | Mob Ties — Drake |
| 卡座区 | Big Rich Town — 50 Cent |
| 点钞房 | Crazy Story — King Von |
| VIP 贵宾层 | Knife Talk — Drake, 21 Savage |
| 教父办公室（开场结尾） | Tony Montana — Future feat. Drake |

一镜到底的切歌时间点在 `config.js → audio.tourCues`。走进点钞房 / 办公室音乐会变闷（隔墙低通），站在街上被雨声盖住。

**版权**：仓库只带曲目清单，不带任何音频。上传你合法拥有的文件，或填你自己的音频链接。还没有音频的曲目会播放代码实时合成的 drill 风格占位节拍（滑音 808、三连音踩镲、小调钟琴，每首歌调性 / 速度不同），状态栏会标明“占位节拍”。只要歌单里有一首传了音频，占位节拍就不会打断真歌：走进“绑定的歌还没音频”的区域会继续放当前的歌，下一首 / 自动切歌也会跳过没音频的曲目。

### 曲库后台（按 `P`，或打开 `admin.html`）

- 拖拽 / ↑↓ 排序，改歌名、歌手、出处、起播秒数
- **上传 / 替换音频**（mp3 / m4a / ogg / wav / flac，≤60 MB），或填外链；清除音频
- 绑定场景（每个场景只能绑一首，重复绑定会自动“抢过来”）
- 后台试听，或一键在游戏里播放
- 导入 / 导出 JSON、恢复默认 30 首
- 保存后**正在运行的游戏立即生效**：正在播的歌被替换就无缝切到新音频

两种存储模式，界面右上角会标明：

| 模式 | 什么时候 | 数据在哪 | 谁能看到 |
|---|---|---|---|
| 服务器模式 | `npm run dev` / `npm start` / Azure 版 | `data/playlist.json` + `data/uploads/` | 所有访客；SSE 实时推送到所有打开的页面 |
| 本地模式 | 纯静态部署（GitHub Pages、单文件版） | localStorage + IndexedDB | 只有这个浏览器 |

### 后台 API（`server/index.mjs`，Express 5 + multer）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 状态、鉴权方式、曲目数 |
| GET | `/api/auth` | 校验令牌 |
| GET | `/api/playlist` | 读取歌单 |
| PUT | `/api/playlist` | 整体保存（排序 / 元数据 / 场景 / 增删） |
| POST | `/api/tracks/:id/audio` | 上传或替换音频（multipart，字段 `file`） |
| DELETE | `/api/tracks/:id/audio` | 删除音频 |
| GET | `/api/events` | SSE：歌单变更实时推送 |
| GET | `/uploads/*` | 音频文件（支持 Range） |

```bash
ADMIN_TOKEN=换成一个长随机串 PORT=8787 DATA_DIR=./data npm start
```

- 设了 `ADMIN_TOKEN`：写操作需要 `Authorization: Bearer <token>`（后台界面右上角填写，常量时间比较）。没设：只允许本机写入。
- 安全细节：歌单在服务端用同一份 `src/music/schema.js` 校验（id 白名单、长度上限、音频地址只允许 `/uploads/…` 或 http(s)，指向不存在的上传文件会被清掉）；上传文件名由服务器生成（`<曲目id>-<时间戳>.<扩展名>`），扩展名 + MIME 双重校验，大小上限；写入串行化 + 临时文件原子替换；替换 / 删除时清理旧文件。
- 前端所有用户数据都用 `textContent` / `value` 渲染，不拼 HTML。

### 面试可以讲的点

1. **两种存储同一接口**：`ApiStore` / `LocalStore` 都实现 `load / save / uploadAudio / removeAudio / resolve / onChange`，静态部署和有后台时同一套前端代码。
2. **实时生效**：后台保存 → 服务端 SSE 广播 → 游戏里的 `MusicDirector` 收到新歌单，正在播放的歌换了音频就交叉淡入新文件。
3. **场景驱动的配乐**：一镜到底按时间线（`tourCues`）切歌，自由模式按区域切歌（1.2 秒防抖），两路播放器交叉淡入淡出；同源音频走 WebAudio 做隔墙低通，外链走原生 `<audio>`（避免跨域被静音）。
4. **前后端共用校验**：`schema.js` 不依赖 DOM，Node 和浏览器都 import 它。
5. **优雅降级**：没音频 → 占位节拍；没后台 → 本地模式；写实人物加载失败 → 程序化人偶。

## 调优指南

**所有"手感 / 氛围 / 节奏"参数都集中在 [`src/config.js`](src/config.js)**：

- `graphics`：Bloom 辉光、暗角、胶片颗粒、色差、暖金色调、雾、地面反射强度
- `lights`：吊灯、赌桌聚光、吧台红光、点钞房灯泡、街灯的颜色与强度
- `player`：走/跑速度、镜头距离、过肩偏移、鼠标灵敏度、出生点
- `tour.keys`：**一镜到底的运镜关键帧**（相机位置 `p`、注视点 `t`、到达时间 `s`），中间自动用 Catmull-Rom 曲线 + 单调三次时间映射平滑插值，保证永远是一条不断的镜头
- `tour.narration`：旁白字幕的时间点和文本
- `audio`：音量、一镜到底切歌时间点 `tourCues`
- `game`：初始资金、下注额

浏览器控制台里可以用 `window.OR` 实时调参，例如：

```js
OR.bloom.strength = 1.2           // 辉光
OR.grade.uniforms.uVignette.value = 1.4
OR.tour.t = 60                    // 一镜到底跳到第 60 秒
OR.player.pos.set(0, 1.2, -25)    // 传送玩家
```

## 目录结构

```
src/
  config.js              全局调参中心
  main.js                入口：加载流程、主循环、模式切换（菜单 / 一镜到底 / 自由）、交互、区域标题
  core/renderer.js       渲染器 + 后期（Bloom、调色 Shader、自定义大理石镜面反射）
  core/bake.js           静态合批（按材质合并网格，draw call 从数千降到数百）
  world/World.js         碰撞（盒 / 圆）、地面高度（平台 / 坡道）、交互点、每帧更新注册
  world/casino.js        整座赌场的布局：建筑、布景、人物、交互
  world/props.js         道具工厂：轮盘、赌桌、老虎机、吊灯、吧台、钱、老爷车……
  world/textures.js      Canvas 程序化贴图：大理石、地毯、墙纸、绒布、轮盘、霓虹字
  world/materials.js     共享材质
  characters/assets.js   写实人物资源清单（本地 → 远程原始出处，固定 commit）
  characters/rpmKit.js   加载 + 烘焙：子网格合并、贴图图集、程序化配饰、帮派重着色材质
  characters/Avatar.js   写实人物实例：动捕 AnimationMixer + 程序化姿势层（瞄准约束，和骨骼轴向无关）
  characters/factions.js 六个虚构帮派 + 人群的造型生成器
  characters/body.js     人物工厂：写实可用用 Avatar，否则回退 Humanoid
  characters/Humanoid.js 程序化人偶（回退方案）
  characters/NPC.js      NPC 行为：静止动作 / 巡逻 / 台词
  player/Player.js       第三人称控制器 + 弹簧臂相机避障 + 触屏
  camera/Tour.js         一镜到底运镜
  audio/AudioEngine.js   音频总线、环境声（雨、人群、筹码）、音效
  music/schema.js        歌单数据结构 + 校验（前后端共用）
  music/store.js         ApiStore（服务器）/ LocalStore（浏览器）
  music/Director.js      音乐导演：场景 / 时间线切歌、交叉淡入淡出、隔墙闷音
  music/DrillBeat.js     占位节拍合成器
  music/AdminPanel.js    曲库后台界面（游戏内浮层 + admin.html）
server/index.mjs         曲库后台 API
scripts/fetch-assets.mjs 下载写实人物资源到 public/models/
public/playlist.json     默认 30 首歌单
tools/lineup.html        帮派造型陈列页（npm run dev 后打开 /tools/lineup.html?a=idle,sit,guard）
  fx/particles.js        雨、烟雾、浮尘、钞票雨
  fx/shafts.js           体积光束
  ui/HUD.js              字幕、对话气泡、提示、资金、区域标题、电影遮幅
```

## 部署

- **带后台 · Azure**（推荐面试演示）：`Dockerfile` + `.github/workflows/deploy-azure.yml` 部署到 Azure Container Apps，歌单和音频存在 Azure Files，GitHub Actions 用 OIDC 登录（无密钥）。第一次在 Cloud Shell 跑一个脚本即可，步骤和费用见 [infra/azure/README.md](infra/azure/README.md)。
- **带后台 · 其他**：任何能跑容器的地方 `docker run -p 8787:8787 -e ADMIN_TOKEN=… -v $PWD/data:/app/data mob-life`；或任何能跑 Node 的地方 `npm install && ADMIN_TOKEN=… npm start`，把 `data/` 挂到持久化磁盘。
- **纯静态（当前线上版）**：`.github/workflows/deploy.yml` 在每次推送到 `main` 时自动 `npm run build`，把 `dist/` 发布到 `gh-pages` 分支 → https://dennis-sosa.github.io/mob-life/ 。（`base: './'`，任意子路径都能跑。）此时曲库是本地模式：每个访客在自己浏览器里改歌单、传音频，互不影响。
  - 第一次需要在仓库 **Settings → Pages** 里把来源设为 `Deploy from a branch` → `gh-pages` / `(root)`（如果 GitHub 没有自动开启）。
- 写实人物资源默认**不进**构建产物（授权不允许再分发），浏览器会从原始出处加载。只在自己机器上离线用：`INCLUDE_MODELS=1 npm run build`。

## 后续可以做的方向

- 第二个场景：教父的宅邸 / 码头仓库 / 地下酒窖（复用 `World` + `props` + `Humanoid`）
- 更多 Ready Player Me 服装底模（目前男性只有一套西装底模，靠配色 / 配饰区分帮派）
- 赌桌玩法加深：21 点完整规则、德州下注
- 剧情任务：替老板收账、在 VIP 桌揭穿出千者
- 更多运镜：在 `tour.keys` 里加第二条"离场"长镜头

## 版权

帮派、角色名称、台词为本项目原创，均为虚构。第三方素材（写实头像、动作捕捉、字体）与歌曲的来源和授权见 [CREDITS.md](CREDITS.md)。
