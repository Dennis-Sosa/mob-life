# 素材来源与授权 · Credits & Licences

本仓库的**代码**为原创。第三方素材**不随仓库分发**：写实人物和动作捕捉由 `npm run fetch-assets` 下载到本地（`public/models/`，已加入 `.gitignore`），
或在浏览器运行时从原始出处（固定到具体 commit 的 GitHub raw 地址）直接加载。歌曲只提供曲目清单，不附带任何音频。

## 写实人物

| 素材 | 出处 | 授权 / 说明 |
|---|---|---|
| 男性底模 `rpm-male.glb` | three.js 示例 `examples/models/gltf/readyplayer.me.glb` | © Ready Player Me，随 three.js 仓库公开发布用于示例。仅作非商业演示使用。 |
| 女性底模 `rpm-female.glb` | met4citizen/TalkingHead `avatars/brunette.glb` | Ready Player Me 头像，TalkingHead 项目标注为 **CC BY-NC 4.0**（署名 · 非商业）。 |
| 动作捕捉（站立、走、跑、说话、跳舞） | readyplayerme/animation-library | **Ready Player Me Animation Library License**：可免费用于个人与商业项目，**但只能用于 Ready Player Me 头像**，且**不得再分发**（含修改版）。所以本项目只在使用者本机 / 浏览器里下载，不提交、不打包。 |

人物的帮派造型（配色、礼帽 / 报童帽 / 毛线帽 / 滑雪头套 / 方巾 / 墨镜 / 金链 / 雪茄 / 兜帽）、坐姿 / 发牌 / 抱臂 / 抽烟 / 点钞等姿势层，均为本项目代码程序化生成。

> 想换成你自己的头像：在 [Ready Player Me](https://readyplayer.me) 生成 `.glb`，在 `src/characters/assets.js` 里替换 `BASES` 的地址即可（同一套骨骼，动作直接通用）。

## 帮派

瓦尔加家族、南区黑钻帮、太阳卡特尔、北极熊兄弟会、夜樱会、煤烟巷剃刀帮均为**虚构组织**，与任何真实团体无关。

## 音乐

`public/playlist.json` 里的 30 首歌只是**曲目元数据**（歌名、歌手、出处、绑定场景）。歌曲版权归各自权利人所有。
请在曲库后台上传你**合法拥有**的音频文件，或填写你有权使用的音频链接。没有音频的曲目在游戏里播放由代码实时合成的占位节拍（`src/music/DrillBeat.js`，原创）。

## 字体

Cinzel、Noto Serif SC —— Google Fonts（SIL Open Font License）。

## 代码依赖

three.js（MIT）· Vite（MIT）· vite-plugin-singlefile（MIT）· Express（MIT）· multer（MIT）· glTF-Transform（MIT，仅开发时用于检查模型）
