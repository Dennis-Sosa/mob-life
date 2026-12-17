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

- 创建页的两张示例图（黄昏湖边、雨夜霓虹街）由 `src/ui/demo.js` 用代码实时绘制，原创。
- 用户上传的图片只在浏览器本地处理（深度估计、颜色分析都在本机完成）。**只有**服务端开启了 Claude 导演时，才会把一张缩小到 768px 的 JPEG 和那句话发给 Anthropic API 做分析，服务端不保存。

## 字体

Cormorant Garamond、Noto Serif SC —— Google Fonts（SIL Open Font License 1.1）。

## 代码依赖

three.js（MIT）· onnxruntime-web（MIT）· @anthropic-ai/sdk（MIT）· Express（MIT）· multer（MIT）· Vite（MIT）· vite-plugin-singlefile（MIT）
