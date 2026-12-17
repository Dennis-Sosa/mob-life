# 入画 · Into the Frame

**一句话 + 一张图 → 一个可以环绕的 3D 场景，配好运镜和音乐。**

▶ 在线体验（GitHub Pages，全部在浏览器里跑）：https://dennis-sosa.github.io/mob-life/
▶ 完整版（带音乐律动 / 曲库后台 / 可选 Claude 导演）：正在从 Azure 迁到 Google Cloud Run，上线后地址写在这里。部署方法见 [infra/gcp/README.md](infra/gcp/README.md)
（桌面 Chrome / Edge 效果最好）

> 拖进一张照片，写一句"黄昏的湖边，远山一层一层淡下去"。
> 几秒后，照片里的东西分出前后：镜头慢慢推进、绕到树的侧面、升起来越过湖面；浮尘在光里飘，配乐是一首安静的弦乐。

---

## 它做了什么

```
图片 ─┬─▶ 单目深度估计（Depth Anything V2 Small，浏览器内 WebGPU / WASM）
      │      └─▶ 颜色引导的边缘吸附 → 双层深度网格（前景 + 补出来的背景）→ 3D 场景
      ├─▶ 图像统计（亮度 / 饱和度 / 冷暖 / 主色）─┐
一句话 ─┴──────────────────────────────────────┴─▶ 导演：情绪、运镜、粒子、雾、调色、选曲
                                                       ├─ 本地：中英关键词词典 + 画面统计（默认，零成本）
                                                       └─ Claude（可选，服务端配 ANTHROPIC_API_KEY 才开）
                                                             └─▶ 配乐：1,194 首 Kevin MacLeod 曲目按情绪 / 能量 / BPM 排序
                                                                   + 你自己上传的曲库 + 程序实时生成的兜底配乐
```

**3D 场景**（`src/scene/`）
- 每个深度像素一个顶点，沿相机射线反投影；深度断层处把三角形"撕开"，物体真正分出前后。
- 深度模型输出的边缘是软的，会让轮廓外一圈天空粘在树上形成光晕。这里按颜色把断层附近的像素吸附到"更像的那一侧"。
- 前景物体后面补一层背景面：只推远前景物体那一圈，深度取它身后背景的平均值，贴图用 push-pull 从背景像素补色。镜头绕过去时看到的是背景，不是窟窿。
- 照片四周外延一圈，用镜像模糊贴图 + 分形噪声软边溶解进环境穹顶，转大角度也看不到硬边。
- 开场时整张图是平的（看起来就是原照片），3 秒内"长"出深度。
- 粒子：浮尘、雨、雪、萤火、花瓣、火星、星空、气泡，分布在照片的深度空间里，会被前景挡住。
- 2:1 的全景图自动识别，生成带深度的 360° 球面。

**运镜**（`src/camera/Cinematographer.js`）
- 七种镜头：环绕、推进、眩晕变焦（希区柯克）、升降、平移、螺旋、漂浮。
- 按音乐 BPM 定镜头长度，镜头间交叉过渡，高能量时偶尔硬切。叠加手持晃动，节拍上有轻微 FOV 脉冲。
- 拖动 / 滚轮 / 双指 / 手机陀螺仪可以随时接管，松手几秒后回到自动运镜。镜头离原始视点太远会被拉回，避免看穿。
- 后期：景深（对焦主体）、Bloom、调色（冷暖 / 饱和 / 对比 / 暗角 / 颗粒 / 色差）、可选遮幅。

**配乐**（`src/music/`）
- 曲库是 incompetech（Kevin MacLeod，CC BY 4.0）的 1,194 首曲目元数据。`npm run build-catalog` 从官方 JSON 生成，不含音频。
- 按导演给出的情绪、能量、风格、BPM 打分，选第一名，播完或按 `N` 换下一首。两路播放器交叉淡入淡出。
- 有后台时，曲目走同源代理（`/api/music/`），可以接 WebAudio 做 RMS 分析，粒子和光效跟着音乐律动。纯静态版直接外链播放，不能做分析。
- 加载失败会自动换源、换曲，最后退到 `Generative.js` 程序实时合成的配乐，永远有声音。
- 环境声床（雨、风、篝火、夏夜、水下、海浪、城市、室内）按画面和句子自动叠加。

**截图 / 录屏**：`S` 存 PNG；`R` 录 WebM（画面 + 音乐，最长 60 秒）。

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
npm start              # 构建 + 启动后台：网页、曲库后台、API 都在 http://localhost:8787（和线上 Azure 版一样）
```

```bash
npm run build          # 多文件构建 → dist/，可直接放 GitHub Pages
```

```bash
npm run build:single   # 单文件构建 → dist-single/index.html（依赖 CDN 加载 ORT 和模型）
```

- 开发时打开 5173，不是 8787（8787 只有 `npm start` 之后才是完整网站）。`NO_API=1 npm run dev` 不带后台。
- 走代理下载模型 / 曲库时：设置 `HTTPS_PROXY` 并加 `NODE_USE_ENV_PROXY=1`。
- URL 加 `?q=low` 或 `#low` 强制低画质（手机默认低画质），创建页上也能切换。

### 可选：Claude 导演

服务端设置 `ANTHROPIC_API_KEY` 后，"读懂画面与这句话"这一步会把图（768px JPEG）、句子和 24 首候选曲目发给 Claude。Claude 用结构化 JSON 输出返回标题、一句旁白、情绪、运镜、粒子、调色和选曲。
没配 key、超时、额度用完或被拒时，自动退回本地分析，不影响使用。

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | 不设就不开启 |
| `DIRECTOR_MODEL` | 见 `server/director.mjs` | 模型 id |
| `DIRECTOR_EFFORT` | `low` | 思考深度（low / medium / high） |
| `DIRECTOR_PER_HOUR` / `DIRECTOR_PER_DAY` | 30 / 500 | 每 IP 每小时 / 全站每天的调用上限 |
| `DIRECTOR=off` | — | 临时关闭 |

### 我的曲库（`admin.html`）

上传自己的音频或填外链，给每首歌打最多 5 个情绪标签（按重要程度排序）和 BPM。打了标签的歌会和 incompetech 曲目一起参与匹配，分数相近时优先用你的。
有后台时存在服务器上，所有访客实时同步；纯静态版存在浏览器 IndexedDB 里。写操作需要 `ADMIN_TOKEN`（不设时只允许本机写入）。

---

## 操作

| 按键 | 作用 |
|---|---|
| 拖动 / 滚轮 / 双指 | 接管镜头（松手几秒后回到自动运镜） |
| `空格` | 暂停 / 继续自动运镜 |
| `1`–`7` | 指定镜头：环绕 / 推进 / 眩晕变焦 / 升降 / 平移 / 螺旋 / 漂浮 |
| `N` | 下一首 |
| `M` | 静音 |
| `D` | 深度可视化 |
| `L` | 电影遮幅 |
| `S` | 截图 |
| `R` | 录屏 |
| `H` | 隐藏 / 显示界面 |
| `Esc` | 回到创建页 |

---

## 目录结构

```
src/
  main.js                 流程编排：上传 → 分析 / 深度并行 → 搭场景 → 选曲 → 进入观看；HUD、快捷键、截图录屏
  config.js               所有可调参数（中文注释）
  vision/image.js         读图、缩放、画面统计（亮度 / 对比 / 饱和 / 冷暖 / k-means 主色）
  vision/depth.js         深度估计：onnxruntime-web（WebGPU → WASM），多源下载 + Cache Storage 缓存，失败时用构图先验
  scene/layers.js         深度 → 双层网格：边缘吸附、撕裂、背景层推远与补色
  scene/World.js          组装场景：照片网格、环境穹顶、粒子、全景模式
  scene/shaders.js        照片 / 穹顶着色器（外延溶解、伪 HDR 高光、空气透视雾、深度可视化）
  scene/atmosphere.js     GPU 粒子
  camera/Cinematographer.js  自动运镜 + 手动接管
  core/renderer.js        渲染器与后期（景深、Bloom、调色）
  direct/schema.js        导演指令（Direction）的字段、取值范围、JSON Schema —— 前后端共用
  direct/analyze.js       本地导演：关键词词典 + 画面统计
  direct/remote.js        调用 /api/direct
  music/catalog.js        曲目库加载与打分排序
  music/Player.js         双路交叉淡入淡出播放器、律动分析、失败回退
  music/Generative.js     程序实时合成配乐
  music/Ambience.js       环境声床
  music/store.js · schema.js · AdminPanel.js   我的曲库（服务器 / IndexedDB 两种存储）
  ui/demo.js              两张程序绘制的示例图
server/
  index.mjs               Express：静态文件、曲库 API、SSE
  director.mjs            Claude 导演（/api/direct）
  musicProxy.mjs          incompetech 同源缓存代理
  modelProxy.mjs          深度模型缓存代理
scripts/
  fetch-model.mjs         下载深度模型到 public/models/
  build-catalog.mjs       从 incompetech 官方 JSON 生成 public/music-catalog.json
```

调试：浏览器控制台里的 `window.IF`（`CONFIG / THREE / renderer / scene / camera / cine / S / A / generate / setImage`）。

---

## 部署

推送到 `main` 自动发布：

- `.github/workflows/deploy.yml` → GitHub Pages（纯静态，构建时顺带下载深度模型）
- `.github/workflows/deploy-gcp.yml` → Google Cloud Run（完整版，仓库 Variables 没配时自动跳过）。见 [infra/gcp/README.md](infra/gcp/README.md)
- `.github/workflows/deploy-azure.yml` → Azure Container Apps（旧的完整版部署，订阅已暂停；删掉仓库 Variable `AZURE_CLIENT_ID` 就会自动跳过）。见 [infra/azure/README.md](infra/azure/README.md)

两个完整版部署用的是同一个 `Dockerfile`，任何能跑容器、能挂载一个持久目录到 `/app/data` 的平台都可以。

## 版权

代码原创。深度模型、配乐、字体等第三方素材的出处和授权见 [CREDITS.md](CREDITS.md)。
incompetech 的曲目播放时界面上会显示署名（CC BY 4.0 要求）。用录屏功能导出的视频若要公开发布，请在简介里保留同样的署名。
