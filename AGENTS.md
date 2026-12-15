# AGENTS.md — 给接手 Mob Life 的 AI agent

## 一句话
Mob Life：Three.js + WebAudio 的 360° 黑帮世界，第一章是赌场“黑曜皇庭 Obsidian Royale”（场景内的招牌 / 台词仍用这个名字）。Vite 构建。建筑 / 道具 / 音效程序生成；人物是 Ready Player Me 写实头像 + 动捕；BGM 是可后台管理的 30 首歌单。
先跑 `npm install && npm run fetch-assets`，然后 `npm run dev`（会自动把 `server/index.mjs` 曲库后台一起带起来，见 `vite.config.js → autoApi`；`NO_API=1` 可关闭）。开发时打开 5173，不是 8787。

## 约定
- **调参只改 `src/config.js`**。新增可调参数时也放进去，并写中文注释。
- 坐标：`x` 东西（+x 东 = 吧台 / 点钞房），`z` 南北（+z 南 = 街道 / 大门），`y` 向上，单位米。
  大厅 x∈[-24,24] z∈[-30,18]；VIP 平台 x∈[-14,14] z∈[-30,-19] 高 1.2m；点钞房 x∈[24,34] z∈[-17,-5]；街道 z>18。
- 人物朝向：`yaw = atan2(dx, dz)` 时面朝 (dx, dz)。人物默认面朝 +z。
- 新物体如果会动（旋转 / 位移 / 显隐），必须设置 `obj.userData.dynamic = true`，否则会被 `core/bake.js` 合并成静态网格而失去动画。只改材质颜色 / 强度的不需要。
- 透明材质、ShaderMaterial、InstancedMesh 不会被合批。
- 不想出现在地面镜面反射里的物体（粒子、光束、雨）：`obj.userData.noReflect = true`。
- 碰撞：`world.addBox(minX,maxX,minZ,maxZ)` / `world.addCircle(x,z,r)`；可行走高度：`world.addPlatform({...})`。
- 交互点：`world.addInteractable({ pos, radius, label: () => string, action: () => {} })`。
- 相机避障：把挡视线的大物体 push 进 `world.camBlockers`。
- `game` 对象（`main.js`）提供 `spend / earn / toast / say / sfx / moneyRain / drink / music.boost`。
- **人物**：新增 NPC 用 `add({ name, pos:[x,z], yaw, anim, look: FACTIONS.xxx.look({...覆盖}) })`（`world/casino.js → buildPeople`）。
  `anim` 可选：idle / walk / talk / dance / cheer / sit / sitBoss / deal / guard / smoke / lean / count / tray / sing。坐姿用 `sitH`（髋部离地高度）。
  造型字段见 `characters/factions.js` 顶部注释。不要直接 `new Humanoid()`，统一走 `characters/body.js → createBody(look)`，它会在写实资源不可用时自动回退。
- 新姿势：在 `Avatar._pose()` 里用 `_aim(骨骼, 子骨骼, 角色空间方向)` / `_rot(骨骼, 轴, 角度)`，方向是角色空间（+z 面朝、+x 角色左手边）。
- 新配饰：在 `rpmKit.js → makeAccessories()` 里加，构造在绑定空间（站立 Y 向上、米），刚性绑到一根骨骼，会自动并进同一个网格（不增加 draw call）。
- 第三方模型 / 动作**不能提交**（`public/models/` 已 gitignore，授权见 CREDITS.md）。
- **音乐**：歌单结构和校验在 `music/schema.js`（前后端共用，改字段两边一起生效）。场景名与 `main.js → zoneAt()` 返回值一致。
  不要提交任何音频文件；`data/` 是后台运行时数据，已 gitignore。
- **部署**：推送到 `main` 自动发布两份——`deploy.yml` → GitHub Pages（纯静态，https://dennis-sosa.github.io/mob-life/）；`deploy-azure.yml` → Azure Container Apps（完整版带后台，仓库 Variables 没配时自动跳过，见 `infra/azure/README.md`）。
  服务端运行时要用到的文件如果新增了，记得加进 `Dockerfile` 的 COPY（目前：`dist/`、`server/`、`src/music/schema.js`、`public/playlist.json`）。Container Apps 必须保持 `maxReplicas: 1`（歌单是文件存储、SSE 在内存里）。

## 性能预算
- 目前：约 97 个 NPC、合批后约 250 个静态网格、主视角约 1,450 draw call（含镜面反射 + 阴影 + Bloom），约 300 万三角形/帧。
- 写实人物每人 1 draw call（`rpmKit.js` 合并子网格 + 图集）；远处（>16 m / >30 m）动画降频 2× / 4×；>14 m 不进地面镜面反射。
- 人偶回退方案在 `Humanoid._skin()` 里烘焙成单个 SkinnedMesh。
- 新增灯光要谨慎：每个 PointLight 都会增加所有标准材质的片元开销。优先用自发光材质 + Bloom 伪造光源。
- `main.js` 里有自适应分辨率：平均帧时间 > 30ms 会逐级降低像素比。

## 调试
浏览器控制台：`window.OR`（CONFIG / scene / camera / renderer / world / player / tour / audio / game / bloom / grade / hud）。
- `OR.beginTour()` 开始一镜到底；`OR.tour.t = 秒数` 跳转
- `OR.enterFree()` 直接进入自由模式
- `OR.player.pos.set(x, y, z)` 传送
- `OR.audio.music.play('t07')` 播某首；`OR.audio.music.next()`；`OR.audio.store.mode`
- 帮派造型陈列：`/tools/lineup.html?a=idle,sit,guard,smoke&f=varga,southside,cartel`

## 已知限制 / TODO
- 男性写实底模只有一套西装，帮派靠配色 / 帽子 / 头套 / 链子 / 体型区分；有更多 RPM 底模时在 `assets.js` 里加 `BASES` 即可。
- Claude Artifact 等禁止外部请求的环境里写实人物加载不了，会自动用人偶。
- NPC 巡逻路径是手写折线，不做寻路，不和玩家碰撞。
- 21 点 / 德州目前只是布景，没有玩法。
