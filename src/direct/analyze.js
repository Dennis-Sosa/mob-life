// 本地"导演"：读一句话（中英文关键词）+ 看画面色彩 → Direction
// 不需要任何服务，离线可用；服务端配置了 Claude 时由 remote.js 覆盖（失败再退回这里）。
import { MOOD_IDS, MOOD_VE, cleanDirection, moodWeights } from './schema.js';

// 关键词 → { m: 情绪权重, p: 粒子, c: 运镜, g: 流派, k: 英文检索词, w: 冷暖, b: 辉光, f: 雾 }
// 关键词按"包含"匹配；中文不分词，英文按单词边界
const LEX = [
  [['雨', '下雨', '雨夜', '雨天', '细雨', '暴雨', 'rain', 'rainy', 'storm'], { m: { somber: 0.8, calming: 0.4, mysterious: 0.4 }, p: 'rain', w: -0.4, f: 0.7, k: ['rain', 'piano'] }],
  [['雪', '冬', '冰', '寒', 'snow', 'winter', 'frost', 'ice'], { m: { calming: 0.7, somber: 0.4, mystical: 0.4 }, p: 'snow', w: -0.6, f: 0.55, k: ['winter', 'bells', 'quiet'] }],
  [['星空', '星星', '星河', '银河', '宇宙', '太空', '星球', 'star', 'stars', 'galaxy', 'space', 'cosmos', 'universe', 'nebula'], { m: { mystical: 0.9, calming: 0.5, epic: 0.3 }, p: 'stars', g: ['Electronica', 'Soundtrack'], w: -0.4, b: 0.8, k: ['space', 'synth', 'ambient'] }],
  [['夜', '晚上', '深夜', '午夜', 'night', 'midnight'], { m: { mysterious: 0.5, calming: 0.3, dark: 0.3 }, w: -0.3, b: 0.65, k: ['night'] }],
  [['月', '月光', 'moon', 'moonlight'], { m: { mystical: 0.6, calming: 0.6, somber: 0.2 }, p: 'dust', w: -0.4, k: ['night', 'piano'] }],
  [['海', '大海', '海边', '沙滩', '浪', '海浪', '岛', 'ocean', 'sea', 'beach', 'wave', 'waves', 'island', 'coast'], { m: { relaxed: 0.8, calming: 0.6, bright: 0.4 }, g: ['Contemporary', 'World'], k: ['ocean', 'guitar', 'breeze'] }],
  [['水下', '海底', '深海', '鱼', 'underwater', 'deep sea', 'fish', 'reef'], { m: { mystical: 0.8, calming: 0.6 }, p: 'bubbles', w: -0.6, f: 0.8, k: ['underwater', 'ambient'] }],
  [['森林', '树林', '丛林', '树', '草地', '草原', 'forest', 'woods', 'jungle', 'tree', 'meadow'], { m: { mystical: 0.6, calming: 0.6, relaxed: 0.3 }, p: 'dust', g: ['World', 'Contemporary'], f: 0.55, k: ['forest', 'nature', 'flute'] }],
  [['山', '高山', '雪山', '峡谷', '悬崖', 'mountain', 'mountains', 'canyon', 'cliff', 'peak'], { m: { epic: 0.7, calming: 0.3, uplifting: 0.4 }, c: 'crane', g: ['Soundtrack'], f: 0.6, k: ['epic', 'strings', 'adventure'] }],
  [['沙漠', '荒漠', '戈壁', 'desert', 'dune', 'dunes'], { m: { mysterious: 0.6, epic: 0.5 }, p: 'dust', g: ['World', 'Soundtrack'], w: 0.6, k: ['desert', 'middle east'] }],
  [['城市', '都市', '街', '街道', '霓虹', '高楼', '摩天', 'city', 'street', 'urban', 'neon', 'skyline', 'downtown'], { m: { grooving: 0.6, driving: 0.5, mysterious: 0.2 }, c: 'drift', g: ['Electronica', 'Funk'], b: 0.85, k: ['city', 'synth', 'groove'] }],
  [['赛博', '朋克', '未来', '科幻', '机器人', 'cyber', 'cyberpunk', 'future', 'futuristic', 'sci-fi', 'robot'], { m: { driving: 0.7, dark: 0.5, intense: 0.4 }, c: 'push', g: ['Electronica'], b: 1, w: -0.5, k: ['synth', 'electronic', 'future'] }],
  [['复古', '怀旧', '老照片', '八十年代', '80年代', '胶片', 'retro', 'vintage', 'nostalgia', '80s', 'synthwave'], { m: { grooving: 0.5, relaxed: 0.4, somber: 0.3 }, g: ['Electronica', 'Jazz'], w: 0.4, k: ['retro', 'vintage'] }],
  [['战', '战争', '战斗', '战场', '军队', '士兵', '英雄', '史诗', '王', '王者', 'battle', 'war', 'army', 'hero', 'epic', 'warrior', 'king', 'legend'], { m: { epic: 1, intense: 0.7, action: 0.5 }, c: 'push', p: 'embers', g: ['Soundtrack'], k: ['epic', 'orchestra', 'drums', 'battle'] }],
  [['龙', '神', '神话', '传说', 'dragon', 'myth', 'god', 'titan'], { m: { epic: 0.9, mystical: 0.6 }, c: 'crane', g: ['Soundtrack'], k: ['epic', 'choir', 'fantasy'] }],
  [['恐怖', '鬼', '幽灵', '诡异', '惊悚', '废墟', '荒废', '墓', 'horror', 'ghost', 'haunted', 'creepy', 'ruins', 'abandoned', 'grave'], { m: { eerie: 1, unnerving: 0.7, dark: 0.6 }, c: 'vertigo', p: 'dust', g: ['Horror'], w: -0.5, f: 0.8, k: ['horror', 'creepy', 'drone'] }],
  [['悬疑', '侦探', '秘密', '阴谋', '谜', 'mystery', 'detective', 'secret', 'noir', 'conspiracy'], { m: { suspenseful: 0.8, mysterious: 0.8, dark: 0.3 }, c: 'vertigo', g: ['Jazz', 'Soundtrack'], k: ['mystery', 'noir', 'suspense'] }],
  [['黑帮', '黑手党', '帮派', '枪', 'gangster', 'mafia', 'mob', 'gang', 'gun'], { m: { dark: 0.8, suspenseful: 0.6, grooving: 0.4 }, c: 'drift', g: ['Jazz', 'Funk', 'Urban'], w: 0.3, k: ['noir', 'jazz', 'crime'] }],
  [['追', '追逐', '速度', '赛车', '飞驰', '奔跑', '冲', 'chase', 'speed', 'race', 'racing', 'run', 'running', 'fast'], { m: { action: 0.9, driving: 0.8, intense: 0.5 }, c: 'push', g: ['Rock', 'Electronica'], k: ['action', 'drums', 'rock'] }],
  [['悲伤', '难过', '伤心', '孤独', '寂寞', '思念', '离别', '失去', '眼泪', '哭', '遗憾', 'sad', 'lonely', 'alone', 'miss', 'tears', 'grief', 'goodbye', 'loss'], { m: { somber: 1, calming: 0.4 }, c: 'float', g: ['Contemporary', 'Classical'], w: -0.3, k: ['sad', 'piano', 'strings'] }],
  [['回忆', '记忆', '童年', '曾经', '过去', '故乡', '老家', 'memory', 'memories', 'childhood', 'past', 'hometown'], { m: { somber: 0.6, calming: 0.5, relaxed: 0.3 }, c: 'float', p: 'dust', g: ['Contemporary'], w: 0.35, k: ['piano', 'nostalgic', 'gentle'] }],
  [['快乐', '开心', '欢乐', '幸福', '笑', '阳光', '晴天', 'happy', 'joy', 'smile', 'sunshine', 'sunny', 'cheerful'], { m: { bright: 0.9, uplifting: 0.7, bouncy: 0.5 }, c: 'orbit', g: ['Pop', 'Contemporary'], w: 0.5, k: ['happy', 'ukulele', 'acoustic'] }],
  [['夏天', '夏日', '假期', '旅行', '度假', 'summer', 'holiday', 'vacation', 'travel', 'trip'], { m: { bright: 0.8, relaxed: 0.6, bouncy: 0.4 }, g: ['Pop', 'Latin', 'Reggae'], w: 0.6, k: ['summer', 'guitar', 'tropical'] }],
  [['派对', '庆祝', '狂欢', '节日', '舞', '跳舞', 'party', 'celebrate', 'celebration', 'festival', 'dance', 'dancing', 'club'], { m: { bouncy: 0.9, grooving: 0.8, bright: 0.5 }, c: 'spiral', g: ['Disco', 'Funk', 'Electronica'], b: 0.9, k: ['dance', 'party', 'disco'] }],
  [['爱', '爱情', '恋', '浪漫', '婚礼', '心动', '约会', 'love', 'romance', 'romantic', 'wedding', 'kiss', 'date'], { m: { relaxed: 0.6, uplifting: 0.5, calming: 0.4, bright: 0.3 }, c: 'orbit', p: 'petals', g: ['Classical', 'Jazz', 'Contemporary'], w: 0.5, k: ['romantic', 'piano', 'strings'] }],
  [['梦', '梦境', '幻想', '童话', '魔法', '仙', '精灵', 'dream', 'dreamy', 'fantasy', 'fairy', 'magic', 'magical', 'elf'], { m: { mystical: 1, uplifting: 0.4, calming: 0.4 }, c: 'float', p: 'fireflies', g: ['Soundtrack', 'Contemporary'], b: 0.85, k: ['magic', 'fantasy', 'celesta'] }],
  [['萤火', '萤火虫', 'firefly', 'fireflies'], { m: { mystical: 0.7, calming: 0.6 }, p: 'fireflies', k: ['night', 'magic'] }],
  [['樱花', '花', '春', '春天', '花园', '桃花', 'cherry', 'blossom', 'flower', 'flowers', 'spring', 'garden', 'sakura'], { m: { bright: 0.6, relaxed: 0.6, uplifting: 0.4 }, p: 'petals', g: ['World', 'Contemporary'], w: 0.3, k: ['spring', 'gentle', 'flute'] }],
  [['秋', '落叶', '枫', 'autumn', 'fall', 'leaves', 'maple'], { m: { somber: 0.5, relaxed: 0.5, calming: 0.4 }, p: 'petals', w: 0.6, k: ['autumn', 'guitar', 'gentle'] }],
  [['火', '燃烧', '火焰', '火山', '篝火', '熔岩', 'fire', 'flame', 'burning', 'volcano', 'campfire', 'lava'], { m: { intense: 0.7, dark: 0.3, epic: 0.4 }, p: 'embers', w: 0.9, b: 0.9, k: ['fire', 'drums', 'intense'] }],
  [['日落', '夕阳', '黄昏', '晚霞', '日出', '朝阳', 'sunset', 'dusk', 'sunrise', 'dawn', 'golden hour'], { m: { calming: 0.6, uplifting: 0.5, somber: 0.2 }, p: 'dust', c: 'drift', w: 0.8, b: 0.85, k: ['sunset', 'warm', 'guitar'] }],
  [['咖啡', '咖啡馆', '书店', '雨窗', '慵懒', '午后', 'cafe', 'coffee', 'bookstore', 'lazy', 'afternoon', 'lofi', 'lo-fi', 'chill'], { m: { relaxed: 0.9, grooving: 0.4, calming: 0.4 }, c: 'float', g: ['Jazz', 'Contemporary'], w: 0.4, k: ['jazz', 'piano', 'chill', 'lounge'] }],
  [['爵士', '酒吧', 'jazz', 'bar', 'lounge', 'whiskey'], { m: { relaxed: 0.7, grooving: 0.7, mysterious: 0.3 }, g: ['Jazz'], w: 0.5, k: ['jazz', 'saxophone', 'bass'] }],
  [['古风', '江湖', '武侠', '古代', '古城', '长安', '宫', '寺', '庙', '禅', '仙侠', 'temple', 'shrine', 'ancient', 'kungfu', 'wuxia', 'palace'], { m: { mystical: 0.8, epic: 0.4, calming: 0.4 }, c: 'crane', p: 'petals', g: ['World'], k: ['asian', 'koto', 'flute', 'ancient'] }],
  [['宁静', '安静', '平静', '冥想', '治愈', '放松', '慢', 'peace', 'peaceful', 'quiet', 'calm', 'meditation', 'zen', 'healing', 'relax', 'slow'], { m: { calming: 1, relaxed: 0.7, mystical: 0.3 }, c: 'float', g: ['Contemporary', 'World'], k: ['ambient', 'calm', 'meditation'] }],
  [['希望', '梦想', '出发', '启程', '自由', '飞', '飞翔', 'hope', 'freedom', 'free', 'fly', 'flying', 'journey', 'adventure', 'begin'], { m: { uplifting: 1, epic: 0.5, bright: 0.5 }, c: 'crane', g: ['Soundtrack', 'Contemporary'], w: 0.4, k: ['uplifting', 'inspiring', 'strings'] }],
  [['可爱', '猫', '狗', '宠物', '小孩', '玩', '搞笑', '有趣', 'cute', 'cat', 'dog', 'pet', 'kid', 'play', 'funny', 'silly'], { m: { humorous: 0.8, bouncy: 0.7, bright: 0.6 }, c: 'orbit', g: ['Pop'], w: 0.4, k: ['playful', 'pizzicato', 'quirky'] }],
  [['愤怒', '怒', '暴', '狂', '战栗', 'angry', 'rage', 'fury', 'wild', 'aggressive'], { m: { aggressive: 1, intense: 0.8 }, c: 'push', g: ['Rock'], k: ['heavy', 'rock', 'drums'] }],
  [['紧张', '危险', '逃', '危机', 'tense', 'danger', 'escape', 'crisis'], { m: { suspenseful: 0.9, intense: 0.8, unnerving: 0.4 }, c: 'vertigo', g: ['Soundtrack'], k: ['suspense', 'tension'] }],
  [['云', '天空', '雾', '朦胧', 'cloud', 'clouds', 'sky', 'fog', 'mist', 'haze'], { m: { calming: 0.5, mystical: 0.5 }, f: 0.85, k: ['ambient', 'air'] }],
];

const lower = (s) => s.toLowerCase();
function hit(text, word) {
  if (/^[\x00-\x7f]+$/.test(word)) return new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);
  return text.includes(word);
}

export function analyzeText(text) {
  const t = lower(text || '');
  const acc = { m: {}, p: {}, c: {}, g: {}, k: new Set(), w: [], b: [], f: [], hits: 0 };
  for (const [words, eff] of LEX) {
    const n = words.filter(w => hit(t, w)).length;
    if (!n) continue;
    const k = Math.min(1.5, 1 + (n - 1) * 0.25);
    acc.hits++;
    for (const [m, v] of Object.entries(eff.m || {})) acc.m[m] = (acc.m[m] || 0) + v * k;
    if (eff.p) acc.p[eff.p] = (acc.p[eff.p] || 0) + k;
    if (eff.c) acc.c[eff.c] = (acc.c[eff.c] || 0) + k;
    for (const g of eff.g || []) acc.g[g] = (acc.g[g] || 0) + k;
    for (const kw of eff.k || []) acc.k.add(kw);
    if (eff.w != null) acc.w.push(eff.w);
    if (eff.b != null) acc.b.push(eff.b);
    if (eff.f != null) acc.f.push(eff.f);
  }
  // 感叹号 / 强烈语气 → 提升能量
  acc.excite = (t.match(/[!！]/g) || []).length;
  return acc;
}

// 画面 → 情绪：暗 → 暗黑/神秘；亮且艳 → 明亮/振奋/轻快；灰 → 忧郁/宁静；对比强 → 紧张
export function analyzeImage(st) {
  const m = {};
  const add = (k, v) => { if (v > 0) m[k] = (m[k] || 0) + v; };
  const B = st.brightness, S = st.saturation, C = st.contrast;
  add('dark', (0.35 - B) * 2.2);
  add('mysterious', (0.42 - B) * 1.4 + (0.3 - S) * 0.6);
  add('bright', (B - 0.5) * 2 + (S - 0.35) * 1.2);
  add('uplifting', (B - 0.55) * 1.4 + (S - 0.4));
  add('bouncy', (S - 0.5) * 1.6 + (B - 0.5));
  add('calming', (0.3 - C) * 2 + (0.35 - S) * 0.8 + 0.15);
  add('somber', (0.25 - S) * 1.8 + (0.45 - B) * 0.6);
  add('intense', (C - 0.25) * 2.2);
  add('mystical', (0.3 - B) * 0.6 + (st.warmth < -0.03 ? 0.3 : 0));
  add('relaxed', st.warmth > 0.03 ? 0.3 : 0);
  return m;
}

// 文本 + 画面 → Direction
export function localDirection(text, stats) {
  const T = analyzeText(text);
  const I = analyzeImage(stats);
  const textW = T.hits ? 1 : 0.25;      // 句子里没有命中关键词时，主要听画面的
  const score = {};
  for (const id of MOOD_IDS) score[id] = (T.m[id] || 0) * textW + (I[id] || 0) * 0.55;
  const moods = MOOD_IDS.filter(id => score[id] > 0.12).sort((a, b) => score[b] - score[a]).slice(0, 4);
  if (!moods.length) moods.push('calming', 'mystical');
  // 效价 / 能量：按情绪权重平均
  const w = moodWeights(moods);
  let sv = 0, se = 0, sw = 0;
  for (const [m, k] of Object.entries(w)) { sv += MOOD_VE[m][0] * k; se += MOOD_VE[m][1] * k; sw += k; }
  const valence = sv / sw;
  let energy = se / sw + Math.min(0.15, T.excite * 0.05);
  energy = Math.min(1, Math.max(0, energy));

  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  // 运镜：文本优先；否则按能量 / 情绪
  let camera = top(T.c)[0];
  if (!camera) {
    if (moods.includes('epic')) camera = 'crane';
    else if (moods.includes('eerie') || moods.includes('suspenseful')) camera = 'vertigo';
    else if (energy > 0.72) camera = 'push';
    else if (energy > 0.55) camera = 'spiral';
    else if (energy < 0.25) camera = 'float';
    else camera = stats.aspect > 1.6 ? 'drift' : 'orbit';
  }
  // 粒子：文本优先；否则暗图 → 星尘/浮尘，亮图 → 浮尘
  let particles = top(T.p)[0];
  if (!particles) particles = stats.brightness < 0.22 && stats.skyLike > 0.3 ? 'stars' : 'dust';
  const avg = (a, d) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : d);
  const genres = top(T.g).slice(0, 3);
  return cleanDirection({
    title: '',
    caption: '',
    moods, valence, energy, camera,
    pace: 0.25 + energy * 0.6,
    particles,
    density: particles === 'rain' || particles === 'snow' ? 0.65 : 0.45,
    fog: avg(T.f, 0.3 + (0.5 - stats.contrast) * 0.4),
    bloom: avg(T.b, 0.35 + Math.max(0, 0.45 - stats.brightness) * 0.8),
    warmth: Math.max(-1, Math.min(1, avg(T.w, 0) * 0.7 + stats.warmth * 3)),
    saturation: 1 + (valence > 0.3 ? 0.08 : valence < -0.3 ? -0.12 : 0),
    genres,
    bpm: 0,
    keywords: [...T.k].slice(0, 6),
    track: '',
    source: 'local',
  });
}

// 没有标题时，从句子里截一段当标题
export function autoTitle(text) {
  const s = (text || '').trim().replace(/[。.!！?？,，;；].*$/s, '');
  if (!s) return '无题';
  return s.length > 14 ? s.slice(0, 13) + '…' : s;
}
