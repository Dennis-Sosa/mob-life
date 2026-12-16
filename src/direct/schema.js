// 导演指令 Direction：一句话 + 一张图 → 这一幕怎么拍、什么氛围、配什么音乐。
// 前端本地分析（src/direct/analyze.js）和服务端 Claude 导演（server/director.mjs）都产出这个结构，
// 统一用 cleanDirection() 清洗。不依赖 DOM，浏览器和 Node 共用。

// 情绪词表：与 incompetech 曲库的 feel 字段一一对应（小写），配乐匹配直接按它打分
export const MOODS = [
  ['dark', '暗黑'], ['mysterious', '神秘'], ['eerie', '诡异'], ['unnerving', '不安'], ['suspenseful', '悬疑'],
  ['somber', '忧郁'], ['calming', '宁静'], ['relaxed', '慵懒'], ['mystical', '空灵'], ['bright', '明亮'],
  ['uplifting', '振奋'], ['bouncy', '轻快'], ['humorous', '俏皮'], ['grooving', '律动'], ['driving', '推进'],
  ['action', '动作'], ['intense', '紧张'], ['aggressive', '凶猛'], ['epic', '史诗'],
];
export const MOOD_IDS = MOODS.map(m => m[0]);

// 每种情绪在 效价(valence, -1 悲伤/压抑 … +1 愉快) × 能量(energy, 0 静 … 1 燃) 平面上的位置
export const MOOD_VE = {
  dark: [-0.6, 0.45], mysterious: [-0.2, 0.3], eerie: [-0.7, 0.35], unnerving: [-0.75, 0.5], suspenseful: [-0.4, 0.6],
  somber: [-0.7, 0.15], calming: [0.25, 0.05], relaxed: [0.4, 0.15], mystical: [0.1, 0.2], bright: [0.75, 0.55],
  uplifting: [0.8, 0.65], bouncy: [0.7, 0.7], humorous: [0.75, 0.55], grooving: [0.35, 0.65], driving: [0.05, 0.8],
  action: [-0.05, 0.9], intense: [-0.35, 0.85], aggressive: [-0.55, 0.95], epic: [0.2, 0.9],
};

// 曲库流派（incompetech genre）
export const GENRES = [
  'Soundtrack', 'Contemporary', 'Electronica', 'Classical', 'World', 'Jazz', 'Rock', 'Pop', 'Funk', 'Blues',
  'Horror', 'Silent Film Score', 'Modern', 'Latin', 'African', 'Reggae', 'Disco', 'Urban', 'Unclassifiable',
];

// 运镜风格（实现见 src/camera/shots.js）
export const CAMERAS = [
  ['orbit', '环绕'], ['push', '推进'], ['vertigo', '眩晕变焦'], ['crane', '升降'],
  ['drift', '平移'], ['spiral', '螺旋'], ['float', '漂浮'],
];
export const CAMERA_IDS = CAMERAS.map(c => c[0]);

// 空气中的粒子（实现见 src/scene/atmosphere.js）
export const PARTICLES = [
  ['none', '无'], ['dust', '浮尘光斑'], ['rain', '雨'], ['snow', '雪'], ['fireflies', '萤火'],
  ['petals', '花瓣'], ['embers', '火星'], ['stars', '星尘'], ['bubbles', '气泡'],
];
export const PARTICLE_IDS = PARTICLES.map(p => p[0]);

const str = (v, n) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const pick = (v, ids, d) => (ids.includes(v) ? v : d);
const uniq = (arr, ids, n) => [...new Set((Array.isArray(arr) ? arr : []).map(x => String(x).toLowerCase().trim()))].filter(x => !ids || ids.includes(x)).slice(0, n);

export function emptyDirection() {
  return {
    title: '', caption: '', moods: [], valence: 0, energy: 0.4,
    camera: 'orbit', pace: 0.5, particles: 'dust', density: 0.5,
    fog: 0.35, bloom: 0.5, warmth: 0, saturation: 1,
    genres: [], bpm: 0, keywords: [], track: '', source: 'local',
  };
}

// 把任意来源（本地 / Claude / 用户手改）的导演指令收拾成合法值
export function cleanDirection(d = {}) {
  const e = emptyDirection();
  const genreLc = GENRES.map(g => g.toLowerCase());
  return {
    title: str(d.title, 24) || e.title,
    caption: str(d.caption, 80),
    moods: uniq(d.moods, MOOD_IDS, 5),
    valence: num(d.valence, -1, 1, e.valence),
    energy: num(d.energy, 0, 1, e.energy),
    camera: pick(d.camera, CAMERA_IDS, e.camera),
    pace: num(d.pace, 0, 1, e.pace),
    particles: pick(d.particles, PARTICLE_IDS, e.particles),
    density: num(d.density, 0, 1, e.density),
    fog: num(d.fog, 0, 1, e.fog),
    bloom: num(d.bloom, 0, 1, e.bloom),
    warmth: num(d.warmth, -1, 1, e.warmth),
    saturation: num(d.saturation, 0.4, 1.6, e.saturation),
    genres: uniq(d.genres, genreLc, 3).map(g => GENRES[genreLc.indexOf(g)]),
    bpm: Math.round(num(d.bpm, 0, 220, 0)),
    keywords: uniq(d.keywords, null, 8).map(k => k.slice(0, 24)).filter(Boolean),
    track: str(d.track, 40),
    source: d.source === 'claude' ? 'claude' : 'local',
  };
}

// 情绪数组（按重要性排序）→ 权重向量 { mood: 0..1 }
export function moodWeights(moods) {
  const w = {};
  const rank = [1, 0.75, 0.55, 0.4, 0.3];
  (moods || []).forEach((m, i) => { if (MOOD_VE[m]) w[m] = rank[i] ?? 0.25; });
  return w;
}

// JSON Schema（给 Claude 的结构化输出用）。数值范围在 cleanDirection 里再收紧一次
export const DIRECTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'caption', 'moods', 'valence', 'energy', 'camera', 'pace', 'particles', 'density', 'fog', 'bloom', 'warmth', 'saturation', 'genres', 'bpm', 'keywords', 'track'],
  properties: {
    title: { type: 'string', description: '作品标题，2-10 个字，与用户的语言一致' },
    caption: { type: 'string', description: '一句电影感旁白，不超过 30 个字，与用户的语言一致' },
    moods: { type: 'array', items: { type: 'string', enum: MOOD_IDS }, description: '1-4 个情绪，按重要性排序' },
    valence: { type: 'number', description: '-1 悲伤压抑 … +1 愉快明亮' },
    energy: { type: 'number', description: '0 静止冥想 … 1 激烈燃' },
    camera: { type: 'string', enum: CAMERA_IDS },
    pace: { type: 'number', description: '运镜速度 0 极慢 … 1 很快' },
    particles: { type: 'string', enum: PARTICLE_IDS },
    density: { type: 'number', description: '粒子密度 0…1' },
    fog: { type: 'number', description: '空气透视 / 雾 0…1' },
    bloom: { type: 'number', description: '高光辉光 0…1（霓虹、夜景、阳光可以高）' },
    warmth: { type: 'number', description: '调色冷暖 -1 冷 … +1 暖' },
    saturation: { type: 'number', description: '饱和度 0.6 … 1.4' },
    genres: { type: 'array', items: { type: 'string', enum: GENRES }, description: '1-3 个最合适的音乐流派' },
    bpm: { type: 'number', description: '理想速度，0 表示不在乎' },
    keywords: { type: 'array', items: { type: 'string' }, description: '3-6 个英文关键词，用来在曲库描述里搜索（乐器、场景、意象）' },
    track: { type: 'string', description: '从候选曲目里选一首最贴切的，填它的 id；都不合适就填空字符串' },
  },
};
