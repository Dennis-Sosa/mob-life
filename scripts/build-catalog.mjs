// 生成配乐曲库元数据 public/music-catalog.json（只有元数据，不含任何音频）
//   npm run build-catalog
// 来源：Kevin MacLeod 的 incompetech 曲库（CC BY 4.0，开放给程序 / AI 读取的目录接口，见 https://incompetech.com/llms.txt）
//   pieces.json —— 全部曲目（标题、文件名、时长、BPM、流派、情绪 feel、乐器、描述）
//   genre.json  —— 流派 id → 名称
// 输出紧凑格式（体积小，前端整份加载后本地打分）：
//   { v, base, license, builtAt, genres:[名称], moods:[情绪 id], tracks:[[id,title,file,seconds,bpm,genreIdx,moodBits,instruments,desc]] }
//   moodBits 的第 i 位 = moods[i]（与 src/direct/schema.js 的 MOOD_IDS 同序）
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOOD_IDS } from '../src/direct/schema.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://incompetech.com/music/royalty-free/';
const OUT = join(ROOT, 'public', 'music-catalog.json');
const DROP_GENRES = new Set(['Holiday', 'Polka', 'Stings']);   // 节日歌 / 波尔卡 / 短音效不适合做画面配乐
const MIN_SECONDS = 75;

async function getJson(path) {
  const r = await fetch(API + path, { headers: { 'User-Agent': 'into-the-frame-catalog-builder' } });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

const secs = (len) => { const m = /^(\d+):(\d+):(\d+)$/.exec(len || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'track';
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };

const [pieces, genreList] = await Promise.all([getJson('pieces.json'), getJson('genre.json')]);
const genreName = new Map(genreList.map(g => [String(g.id), g.genre]));

const genres = [];
const gIdx = (name) => { let i = genres.indexOf(name); if (i < 0) { i = genres.length; genres.push(name); } return i; };
const seen = new Set();
const tracks = [];
let dropped = 0;
for (const p of pieces) {
  const seconds = secs(p.length);
  const g = genreName.get(String(p.genre)) || 'Unclassifiable';
  const feels = String(p.feel || '').split(',').map(s => s.trim().toLowerCase()).filter(f => MOOD_IDS.includes(f));
  if (!p.filename || seconds < MIN_SECONDS || DROP_GENRES.has(g) || !feels.length) { dropped++; continue; }
  let id = /^[A-Z0-9]{8,15}$/i.test(p.isrc || '') ? p.isrc.toUpperCase() : slug(p.title);
  while (seen.has(id)) id += '-2';
  seen.add(id);
  let bits = 0;
  for (const f of feels) bits |= 1 << MOOD_IDS.indexOf(f);
  const bpm = Number(p.bpm) > 0 ? Math.round(Number(p.bpm)) : 0;
  tracks.push([id, clip(p.title, 80), p.filename, seconds, bpm, gIdx(g), bits, clip(p.instruments, 60), clip(p.description, 140)]);
}

const out = { v: 1, base: API + 'mp3-royaltyfree/', license: 'CC BY 4.0', builtAt: new Date().toISOString().slice(0, 10), genres, moods: MOOD_IDS, tracks };
const json = JSON.stringify(out);
await writeFile(OUT, json);
console.log(`music-catalog.json: ${tracks.length} 首（丢弃 ${dropped}），${(json.length / 1024).toFixed(0)} KB → ${OUT}`);
