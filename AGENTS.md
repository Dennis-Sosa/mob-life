# AGENTS.md — 给接手这个项目的 AI agent

## 一句话
Three.js + WebAudio 的 360° 黑帮赌场体验。Vite 构建，无外部素材，所有东西程序生成。先跑 `npm install && npm run dev`。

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

## 性能预算
- 目前：约 65 个 NPC、合批后约 250 个静态网格、主视角 1,300~1,700 draw call（含镜面反射 + 阴影 + Bloom）。
- 人物在 `Humanoid._skin()` 里被烘焙成单个 SkinnedMesh（每人 1 draw call），新增人物部件请继续走 `part()`，会自动合并。
- 新增灯光要谨慎：每个 PointLight 都会增加所有标准材质的片元开销。优先用自发光材质 + Bloom 伪造光源。
- `main.js` 里有自适应分辨率：平均帧时间 > 30ms 会逐级降低像素比。

## 调试
浏览器控制台：`window.OR`（CONFIG / scene / camera / renderer / world / player / tour / audio / game / bloom / grade / hud）。
- `OR.beginTour()` 开始一镜到底；`OR.tour.t = 秒数` 跳转
- `OR.enterFree()` 直接进入自由模式
- `OR.player.pos.set(x, y, z)` 传送

## 已知限制 / TODO
- 人物是程序化的"人偶"风格；换成 glTF 角色时保持 `Humanoid` 的 `root` / `setAnim()` / `update(dt, speed)` 接口即可。
- NPC 巡逻路径是手写折线，不做寻路，不和玩家碰撞。
- 21 点 / 德州目前只是布景，没有玩法。
