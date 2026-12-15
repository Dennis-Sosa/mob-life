// 写实人物资源清单（只记录“去哪里取”，不把第三方文件提交进仓库）
//
// 运行时加载顺序：
//   1) 本地 public/models/（执行 `npm run fetch-assets` 后存在，离线可用）
//   2) 远程原始出处（raw.githubusercontent.com，固定到具体 commit，保证可复现）
//   3) 都失败 → 回退到程序化人物（Humanoid.js），页面照样能跑
//
// 授权说明见 CREDITS.md：Ready Player Me 动画只允许用在 RPM 头像上，且不得再分发，
// 所以动画文件只在用户自己的浏览器 / 本机里下载，不进 git、不打进发布包。

const THREE_SHA = 'd849e5cf9e21939bdf2a368e8fd4450956d59c50';
const TALKINGHEAD_SHA = '1563de184c19b310de4b636664d5835e2c74dbba';
const RPM_ANIM_SHA = 'c841f8ba6f290b62fa0a3c19dddd0e5e8444f1e5';

const gh = (repo, sha, path) => `https://raw.githubusercontent.com/${repo}/${sha}/${path}`;

export const BASES = {
  // 男性底模：三件套西装 + 宽檐帽 + 胡子（three.js 示例自带的 Ready Player Me 头像）
  m: { file: 'rpm-male.glb', url: gh('mrdoob/three.js', THREE_SHA, 'examples/models/gltf/readyplayer.me.glb') },
  // 女性底模：Ready Player Me 头像（TalkingHead 项目，CC BY-NC 4.0）
  f: { file: 'rpm-female.glb', url: gh('met4citizen/TalkingHead', TALKINGHEAD_SHA, 'avatars/brunette.glb') },
};

const rpm = (path) => gh('readyplayerme/animation-library', RPM_ANIM_SHA, path);
// key = 性别.动作；值 = 动画库里的路径
const CLIP_PATHS = {
  'm.idle': 'masculine/glb/idle/M_Standing_Idle_001.glb',
  'm.idle2': 'masculine/glb/idle/M_Standing_Idle_Variations_002.glb',
  'm.walk': 'masculine/glb/locomotion/M_Walk_001.glb',
  'm.run': 'masculine/glb/locomotion/M_Run_001.glb',
  'm.talk': 'masculine/glb/expression/M_Talking_Variations_005.glb',
  'm.dance': 'masculine/glb/dance/M_Dances_001.glb',
  'm.cheer': 'masculine/glb/dance/M_Dances_005.glb',
  'f.idle': 'feminine/glb/idle/F_Standing_Idle_001.glb',
  'f.walk': 'feminine/glb/locomotion/F_Walk_002.glb',
  'f.talk': 'feminine/glb/expression/F_Talking_Variations_001.glb',
  'f.dance': 'feminine/glb/dance/F_Dances_001.glb',
  'f.cheer': 'feminine/glb/dance/F_Dances_004.glb',
};
export const CLIPS = Object.fromEntries(Object.entries(CLIP_PATHS).map(([k, p]) => [k, { file: 'anim/' + p.split('/').pop(), url: rpm(p) }]));
