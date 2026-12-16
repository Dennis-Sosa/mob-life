// “我的曲库”数据结构 + 校验（前端后台、Node 服务端共用；不依赖 DOM）
// 用户自己上传 / 外链的歌，打上情绪标签后参与配乐匹配（与 incompetech 曲库一起打分，自有曲目略优先）。
//
// playlist = { version, name, note, updatedAt, tracks: Track[] }
// Track    = { id, title, artist, source, note, moods, bpm, src, start, volume }
//   moods: 情绪标签（见 src/direct/schema.js → MOODS），按重要性排序，最多 5 个；没标签的歌匹配时得分很低
//   bpm  : 速度（可选，0 = 不知道）
//   src  : '' = 还没有音频（不参与匹配）
//          '/uploads/xxx.mp3' = 服务器上传 · 'idb:<id>' = 浏览器本地上传 · 'https://…' = 外链
//   start: 从第几秒开始播（跳过前奏）
import { MOOD_IDS } from '../direct/schema.js';

const LIMITS = { tracks: 200, title: 120, artist: 160, source: 160, note: 300, src: 500, name: 80 };

const str = (v, n) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

export function isValidId(id) { return typeof id === 'string' && /^[a-z0-9_-]{1,32}$/i.test(id); }
export function newId() { return 't' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

export function cleanSrc(src) {
  const s = str(src, LIMITS.src);
  if (!s) return '';
  if (/^\/?uploads\/[a-z0-9_.-]+$/i.test(s)) return s.startsWith('/') ? s : '/' + s;
  if (/^idb:[a-z0-9_-]{1,32}$/i.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return '';
}

export function cleanTrack(t = {}) {
  return {
    id: isValidId(t.id) ? t.id : newId(),
    title: str(t.title, LIMITS.title) || '未命名曲目',
    artist: str(t.artist, LIMITS.artist),
    source: str(t.source, LIMITS.source),
    note: str(t.note, LIMITS.note),
    moods: [...new Set((Array.isArray(t.moods) ? t.moods : []).map(m => String(m).toLowerCase()))].filter(m => MOOD_IDS.includes(m)).slice(0, 5),
    bpm: Math.round(num(t.bpm, 0, 260, 0)),
    src: cleanSrc(t.src),
    start: num(t.start, 0, 600, 0),
    volume: num(t.volume, 0, 1.5, 1),
  };
}

// 返回一份干净的歌单：去重 id、裁剪长度
export function cleanPlaylist(pl = {}) {
  const seen = new Set();
  const tracks = [];
  for (const raw of Array.isArray(pl.tracks) ? pl.tracks.slice(0, LIMITS.tracks) : []) {
    const t = cleanTrack(raw);
    if (seen.has(t.id)) t.id = newId();
    seen.add(t.id);
    tracks.push(t);
  }
  return {
    version: 1,
    name: str(pl.name, LIMITS.name) || '我的曲库',
    note: str(pl.note, 400),
    updatedAt: typeof pl.updatedAt === 'string' ? pl.updatedAt.slice(0, 40) : new Date().toISOString(),
    tracks,
  };
}

export const AUDIO_EXT = ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac', '.webm'];
export const MAX_AUDIO_MB = 60;
