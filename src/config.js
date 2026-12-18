// ============================================================================
//  入局 · THE FAMILY —— 全局调参中心
//  写下你的姓 → 剧照拼成的黑帮短片：每张剧照变成 3D 镜头，配乐踩小节切。
//  所有"画质 / 运镜手感 / 氛围 / 音量"相关的数值都集中在这里，调优时只改这个文件。
// ============================================================================

export const CONFIG = {
  // ------------------------------------------------------------ 深度估计 ----
  depth: {
    // Depth Anything V2 Small（Apache-2.0）。按顺序尝试，第一个能加载的生效：
    //   1) 同源（npm run fetch-model 下载到 public/models/，或部署时带上）—— 最快，也不依赖外网
    //   2) Hugging Face 官方      3) hf-mirror.com（中国大陆可用的镜像）
    // webgpu 可用时优先用 fp16（更快更准），否则用 int8 量化版（WASM，体积小）
    sources: [
      { url: 'models/depth-anything-v2-small/{file}', label: '本地模型' },
      { url: 'api/model/{file}', label: '服务器缓存', api: true },
      { url: 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/{file}', label: 'Hugging Face', remote: true },
      { url: 'https://hf-mirror.com/onnx-community/depth-anything-v2-small/resolve/main/onnx/{file}', label: 'HF 镜像', remote: true },
    ],
    fileWebGPU: 'model_fp16.onnx',
    fileWasm: 'model_quantized.onnx',
    inputSize: 518,          // 网络输入长边（14 的倍数）。越大越精细、越慢；WASM 下自动降到 434
    timeoutMs: 120000,       // 单个来源下载超时
  },

  // ------------------------------------------------------------ 3D 重建 ----
  scene: {
    fovPhoto: 60,            // 假设原照片的水平视场角（度）。广角照片可以调大
    near: 2.0,               // 最近的物体离相机多远（米）
    farRatio: 9,             // 最远处 = near × farRatio（天空另外处理）
    maxTexture: 4096,        // 照片贴图长边上限（手机自动减半）
    grid: 520,               // 网格长边顶点数（≈ 深度图分辨率）
    tear: 0.055,             // 相邻像素深度跳变超过这个比例就"撕开"，露出后面补出来的背景层
    backDilate: 18,          // 背景层：远景深度向前景扩展多少像素（深度图分辨率下）
    margin: 0.14,            // 照片四周外延的比例（边缘慢慢溶解进环境，而不是一个硬矩形）
    dissolve: 0.6,           // 溶解边缘的柔和程度
    panoAspect: [1.9, 2.1],  // 宽高比在这个范围内视为 360° 全景图（等距柱状投影）
  },

  // ---------------------------------------------------------------- 画面 ----
  graphics: {
    quality: 'high',         // 'high'：景深 + 高分辨率；'low'：手机 / 轻薄本
    pixelRatioMax: 2,
    toneMappingExposure: 1.0,
    bloom: { strength: 0.55, radius: 0.6, threshold: 0.78 },   // 会被导演指令里的 bloom 缩放
    dof: { enabled: true, aperture: 0.6, maxBlur: 0.006 },     // 景深：焦点自动对准主体
    grade: { vignette: 1.0, grain: 0.035, aberration: 0.0009 },
  },

  // ---------------------------------------------------------------- 运镜 ----
  camera: {
    fov: 50,                 // 观看用的视场角
    orbitDeg: 22,            // 自动环绕的最大水平角度（越大越"3D"，也越容易看到补出来的背景）
    tiltDeg: 9,              // 最大俯仰角
    reach: 0.42,             // 相机最多离开原始视点多远（× 主体距离）
    closeupReach: 0.42,      // 特写推近：从原始视点朝焦点（脸）走完多少比例的距离
    barsPerShot: 4,          // 每个镜头持续几小节（跟着配乐的 BPM 走）
    minShot: 7, maxShot: 16, // 镜头时长上下限（秒）
    blend: 2.2,              // 镜头之间的过渡时间（秒）
    shake: 0.35,             // 手持感（× 能量）
    idleResume: 3.5,         // 用户拖动视角后，静止多少秒回到自动运镜
    dragSensitivity: 0.0045,
  },

  // ---------------------------------------------------------------- 声音 ----
  audio: {
    masterVolume: 0.9,
    musicVolume: 0.8,
    ambienceVolume: 0.32,
  },

  // ------------------------------------------------------------ 配乐匹配 ----
  music: {
    // "我的曲库"里的歌没有流派 / 速度 / 时长 / 英文关键词，这几项拿不到分（incompetech 曲目这几项最多约 0.95）。
    // 按情绪吻合度（0..1）补上 libraryFill × 吻合度，再加 libraryPrefer：
    // 情绪对得上时优先放自己的歌，对不上（比如海边配黑帮说唱）就不会硬塞。
    libraryFill: 0.9,
    libraryPrefer: 0.2,
  },

  // ------------------------------------------------------------ 教父短片 ----
  film: {
    // 剧照上传时（后台页面）：缩到长边不超过 stillMaxSide 再存成 JPEG，同时算好景深一起存
    stillMaxSide: 2048,
    stillQuality: 0.9,
    // 一部短片的镜头顺序（用途见 src/film/schema.js → ROLES）。某种用途的剧照不够时，用别的剧照补位
    plan: ['scene', 'crew', 'face', 'face', 'prop', 'crew'],
    // 每种用途怎么拍：camera = 运镜（Cinematographer 里的镜头类型），bars = 持续几小节（按配乐速度换算）
    shots: {
      scene: { camera: 'push', bars: 4 },
      crew: { camera: 'drift', bars: 4 },
      face: { camera: 'closeup', bars: 3 },   // 从原始视角朝标好的焦点（脸）推近
      prop: { camera: 'crane', bars: 3 },
    },
    finale: { camera: 'vertigo', bars: 6 },   // 最后一个镜头：拉开 + 片名卡
    minShot: 4.5, maxShot: 13,                // 单个镜头最短 / 最长秒数
    prebuild: 0.8,                            // 提前几秒搭好下一个镜头的 3D 场景（搭场景会卡一下，放在镜头末尾，切点就能准确落在小节线上）
    waitMusic: 6,                             // 开场最多等配乐几秒（响起来以后镜头才踩在小节线上切）
    titleAt: 0.35,                            // 片名卡在最后一个镜头的什么位置出现（0..1）
    recordMax: 120,                           // 手动录制最长秒数（片尾"录成视频"会录完整部再自动停）
    // 整部片子的调色 / 粒子 / 选曲情绪（会经过 cleanDirection，字段见 src/direct/schema.js）
    direction: {
      moods: ['dark', 'suspenseful', 'grooving'], valence: -0.35, energy: 0.5, pace: 0.4,
      particles: 'dust', density: 0.32, fog: 0.35, bloom: 0.5, warmth: 0.4, saturation: 0.82,
      genres: ['Jazz', 'Urban', 'Soundtrack'], keywords: ['noir', 'crime', 'jazz'],
    },
  },
};

// URL 里加 ?q=low / #low 强制低画质；手机默认低画质
{
  const q = new URLSearchParams(location.search).get('q') || location.hash.replace('#', '');
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
  if (q === 'low' || (mobile && q !== 'high')) {
    CONFIG.graphics.quality = 'low';
    CONFIG.graphics.pixelRatioMax = 1.5;
    CONFIG.graphics.dof.enabled = false;
    CONFIG.scene.maxTexture = 2048;
    CONFIG.scene.grid = 400;
  }
}
