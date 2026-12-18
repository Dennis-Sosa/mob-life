# 素材来源与授权 · Credits & Licences

本仓库的**代码**为原创。第三方模型和音频**不随仓库分发**：深度模型由 `npm run fetch-model` 下载到本地（`public/models/`，已 gitignore），
或在浏览器运行时从 Hugging Face 加载；配乐只提交曲目元数据（`public/music-catalog.json`），音频在播放时从 incompetech 加载（有后台时经同源代理缓存）。

## 深度模型

| 素材 | 出处 | 授权 |
|---|---|---|
| Depth Anything V2 **Small** | Yang et al., *Depth Anything V2* (2024)，[DepthAnything/Depth-Anything-V2](https://github.com/DepthAnything/Depth-Anything-V2) | **Apache-2.0**（注意：Base / Large / Giant 是 CC BY-NC 4.0，本项目只用 Small） |
| ONNX 导出（`model_fp16.onnx` / `model_quantized.onnx`） | [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small) | 同上 |

## 配乐

| 素材 | 出处 | 授权 |
|---|---|---|
| 1,194 首曲目（元数据 + 播放时加载的 MP3） | Kevin MacLeod · [incompetech.com](https://incompetech.com/music/royalty-free/music.html)（元数据来自官方 `pieces.json` / `genre.json`） | **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**：需署名 |

署名格式（播放时界面左下角自动显示，录屏导出的视频若公开发布请在简介里同样注明）：

> "曲名" Kevin MacLeod (incompetech.com)
> Licensed under Creative Commons: By Attribution 4.0 License
> http://creativecommons.org/licenses/by/4.0/

- 程序生成的配乐（`src/music/Generative.js`）和环境声（`src/music/Ambience.js`）为本项目原创，实时合成，没有采样。
- "我的曲库"里上传的音频由使用者自行负责版权。请只上传你合法拥有或有权使用的音频。

## 图片

- 仓库里不包含任何剧照。剧照库里的图片由使用者在后台上传，版权和肖像权由上传者负责：
  请只上传自己拍的、获得授权的，或已进入公有领域的图片。
- 深度估计在上传者的浏览器里完成，不会把图片发给第三方服务。有后台时，剧照和算好的景深图存在你自己的服务器上；纯静态版只存在浏览器本地。
- 短片的默认字幕和片名格式为本项目原创，不引用任何电影的台词或角色。

## 字体

Cormorant Garamond、Noto Serif SC —— Google Fonts（SIL Open Font License 1.1）。

## 代码依赖

three.js（MIT）· onnxruntime-web（MIT）· @anthropic-ai/sdk（MIT）· Express（MIT）· multer（MIT）· Vite（MIT）· vite-plugin-singlefile（MIT）
