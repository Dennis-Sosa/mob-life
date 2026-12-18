// 配乐匹配：导演指令（情绪 / 效价能量 / 流派 / 速度 / 关键词）→ 给曲库里每首歌打分排序
//   曲库 = incompetech 元数据（public/music-catalog.json，npm run build-catalog 生成）+ 用户自己上传的歌（曲库后台，带情绪标签）
//   同样的输入（seed）总是选同一首；“换一首”就是沿着排序往下走。
import { MOOD_IDS, MOOD_VE, moodWeights } from '../direct/schema.js';

let _catalog = null;
export function loadCatalog(url = 'music-catalog.json') {
  if (!_catalog) {
    _catalog = fetch(url, { cache: 'force-cache' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(parseCatalog)
      .catch((e) => { console.warn('[music] 曲库目录加载失败，改用程序生成配乐', e); _catalog = null; return emptyCatalog(); });
  }
  return _catalog;
}

export function emptyCatalog() { return { base: '', license: '', genres: [], tracks: [] }; }

// 紧凑数组 → 对象；预先算好每首歌的情绪集合和效价/能量坐标
export function parseCatalog(raw) {
  const moods = raw.moods || MOOD_IDS;
  const tracks = (raw.tracks || []).map(([id, title, file, seconds, bpm, g, bits, instruments, desc]) => {
    const feel = moods.filter((_, i) => bits & (1 << i)).filter(m => MOOD_VE[m]);
    return {
      id, title, file, seconds, bpm, genre: raw.genres[g] || '', feel, instruments: instruments || '', desc: desc || '',
      url: raw.base + encodeURIComponent(file), artist: 'Kevin MacLeod', kind: 'catalog',
      ve: veOf(feel), text: `${title} ${instruments} ${desc}`.toLowerCase(),
    };
  });
  return { base: raw.base, license: raw.license || 'CC BY 4.0', genres: raw.genres || [], tracks };
}

function veOf(feel) {
  if (!feel.length) return [0, 0.4];
  let v = 0, e = 0;
  for (const f of feel) { v += MOOD_VE[f][0]; e += MOOD_VE[f][1]; }
  return [v / feel.length, e / feel.length];
}

function hash01(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// 能量 → 理想速度
export function targetBpm(d) { return d.bpm > 0 ? d.bpm : Math.round(62 + 88 * (d.energy ?? 0.4)); }

// 单首打分（越大越合适）。parts 用于调试
function scoreTrack(t, d, ctx) {
  const { w, wSum, dve, genres, kws, tbpm } = ctx;
  let s = 0;
  // 1) 情绪重合（主导项）
  if (wSum > 0) {
    let hit = 0;
    for (const f of t.feel) if (w[f]) hit += w[f];
    s += 1.0 * hit / wSum;
    // 曲子里和画面情绪相距很远的情绪：小扣分（比如“俏皮”配“忧郁的雨夜”）
    for (const f of t.feel) {
      if (w[f]) continue;
      const fv = MOOD_VE[f];
      const dist = Math.hypot(fv[0] - dve[0], (fv[1] - dve[1]) * 1.3);
      if (dist > 0.9) s -= 0.07 * (dist - 0.9) * 2;
    }
  }
  // 2) 效价 / 能量接近
  const dist = Math.hypot(t.ve[0] - dve[0], (t.ve[1] - dve[1]) * 1.3);
  s += 0.5 * Math.max(0, 1 - dist / 1.6);
  // 3) 流派
  const gi = genres.indexOf(t.genre);
  if (gi >= 0) s += [0.35, 0.25, 0.18][gi] || 0.15;
  // 4) 速度（考虑半速 / 倍速，扣一点）
  if (t.bpm > 0) {
    const diff = Math.min(Math.abs(t.bpm - tbpm), Math.abs(t.bpm / 2 - tbpm) + 6, Math.abs(t.bpm * 2 - tbpm) + 6);
    s += 0.2 * Math.exp(-((diff / 22) ** 2));
  } else if (t.kind === 'catalog') {
    s += (d.energy ?? 0.4) < 0.35 ? 0.12 : -0.04;   // 无固定节拍的多是氛围曲
  }
  // 5) 英文关键词命中标题 / 描述 / 乐器
  if (kws.length && t.text) {
    let k = 0;
    for (const kw of kws) if (kw.length > 2 && t.text.includes(kw)) k += 0.08;
    s += Math.min(0.32, k);
  }
  // 6) 时长：2–6 分钟最合适
  if (t.seconds) {
    if (t.seconds >= 120 && t.seconds <= 360) s += 0.08;
    else if (t.seconds < 100) s -= 0.1;
    else if (t.seconds > 480) s -= 0.05;
  }
  // 7) 导演（Claude）点名的那首
  if (d.track && t.id === d.track) s += 2;
  return s;
}

function scoreCtx(d) {
  const w = moodWeights(d.moods || []);
  const wSum = Object.values(w).reduce((a, b) => a + b, 0);
  return {
    w, wSum,
    dve: [d.valence ?? 0, d.energy ?? 0.4],
    genres: d.genres || [],
    kws: (d.keywords || []).map(k => String(k).toLowerCase().trim()).filter(Boolean),
    tbpm: targetBpm(d),
  };
}

// 用户曲库（后台上传 / 外链，带情绪标签）→ 与 catalog 同形的候选
export function libraryCandidates(library = []) {
  return library.filter(t => t && t.src).map(t => {
    const feel = (t.moods || []).filter(m => MOOD_VE[m]);
    return {
      id: t.id, title: t.title, artist: t.artist || '', seconds: 0, bpm: t.bpm || 0, genre: '', feel,
      instruments: '', desc: t.note || '', url: null, kind: 'library', track: t,
      ve: veOf(feel), text: `${t.title} ${t.artist} ${t.source} ${t.note}`.toLowerCase(),
    };
  });
}

// 情绪吻合度 0..1：画面的情绪（按权重）有多少落在这首歌的情绪标签里
function moodFit(t, ctx) {
  if (!ctx.wSum) return 0;
  let hit = 0;
  for (const f of t.feel) if (ctx.w[f]) hit += ctx.w[f];
  return hit / ctx.wSum;
}

// 排序后的候选：{ id, title, artist, url, seconds, bpm, genre, feel, kind, score, ... }
//   libraryFill / libraryPrefer：自有曲目的补分和优先分（默认值见 CONFIG.music，Player 会传进来）
export function rankTracks(direction, catalog, { library = [], seed = '', libraryFill = 0.9, libraryPrefer = 0.2 } = {}) {
  const d = direction || {};
  const ctx = scoreCtx(d);
  const out = [];
  const lib = libraryCandidates(library);
  for (const t of lib) {
    // 自有曲目没有流派 / 速度 / 时长，这几项拿不到分：按情绪吻合度补上，情绪对不上就补得少。
    // 没打情绪标签的也给机会，但别压过真正匹配的
    const base = t.feel.length ? scoreTrack(t, d, ctx) + libraryFill * moodFit(t, ctx) : 0.35;
    out.push({ ...t, score: base + libraryPrefer + 0.06 * hash01(seed + '|' + t.id) });
  }
  for (const t of (catalog?.tracks || [])) {
    out.push({ ...t, score: scoreTrack(t, d, ctx) + 0.06 * hash01(seed + '|' + t.id) });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

// 给 LLM 挑选的候选短名单：前 2/3 按综合分，后 1/3 保证流派多样性
export function shortlist(direction, catalog, n = 24) {
  const d = { ...(direction || {}), track: '' };
  const ranked = rankTracks(d, catalog, { seed: 'shortlist' });
  const pick = [];
  const ids = new Set();
  const add = (t) => { if (!ids.has(t.id)) { ids.add(t.id); pick.push(t); } };
  const head = Math.ceil(n * 0.66);
  for (const t of ranked) { if (pick.length >= head) break; add(t); }
  const genresSeen = new Set(pick.map(t => t.genre));
  for (const t of ranked.slice(0, 160)) {
    if (pick.length >= n) break;
    if (!genresSeen.has(t.genre)) { genresSeen.add(t.genre); add(t); }
  }
  for (const t of ranked) { if (pick.length >= n) break; add(t); }
  return pick.map(t => ({
    id: t.id, title: t.title, genre: t.genre, feel: t.feel, bpm: t.bpm || null, seconds: t.seconds,
    instruments: t.instruments, desc: t.desc,
  }));
}
