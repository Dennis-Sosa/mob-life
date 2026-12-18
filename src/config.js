// ============================================================================
//  入画 · INTO THE FRAME —— 全局调参中心
//  一句话 + 一张图 → 可环绕的 3D 场景 + 电影运镜 + 匹配的配乐。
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

  // ------------------------------------------------------------ 导演 AI ----
  director: {
    // 服务端配置了 ANTHROPIC_API_KEY 时，由 Claude 看图读句子来决定情绪 / 运镜 / 选曲；
    // 否则（或请求失败）用本地的关键词 + 画面色彩分析。
    remote: true,
    timeoutMs: 25000,
    shortlist: 24,           // 给 Claude 挑选的候选曲目数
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
