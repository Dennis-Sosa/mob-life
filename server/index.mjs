// 入局 · 后台服务（Express 5 + multer）：剧照库 + 我的曲库 + 音乐 / 深度模型缓存代理
//   npm run build && npm run server        → http://localhost:8787  （网页 + 曲库后台 + API 同一个端口）
//   ADMIN_TOKEN=xxxx npm run server         → 写操作需要 Authorization: Bearer xxxx
//   不设 ADMIN_TOKEN 时：只允许本机（localhost）写入，方便本地演示
//
// API
//   GET    /api/health                 服务状态（musicProxy / modelProxy 表示可选功能是否开启）
//   GET    /api/music/:file            incompetech 曲目缓存代理（同源播放 → 可做音乐律动分析，见 server/musicProxy.mjs）
//   GET    /api/model/:file            深度模型缓存代理（见 server/modelProxy.mjs）
//   GET    /api/auth                   校验令牌
//   GET    /api/playlist               读取歌单
//   PUT    /api/playlist               整体保存（排序 / 改信息 / 情绪标签 / 增删曲目）
//   POST   /api/tracks/:id/audio       上传或替换音频（multipart, 字段名 file）
//   DELETE /api/tracks/:id/audio       删除音频（这首歌不再参与匹配）
//   GET    /api/stills                 读取剧照库（短片用的图）
//   PUT    /api/stills                 整体保存（排序 / 用途 / 字幕 / 焦点 / 删除；图片地址由服务器管，客户端改不了）
//   POST   /api/stills                 上传一张剧照（multipart：image 必填，depth 可选 = 预先算好的景深 PNG，meta = JSON）
//   GET    /api/events                 SSE：歌单 / 剧照库变更实时推送给打开的后台页面
//   GET    /uploads/*                  音频文件（支持 Range，可拖动进度）
import express from 'express';
import multer from 'multer';
import { timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanPlaylist, isValidId, AUDIO_EXT, MAX_AUDIO_MB } from '../src/music/schema.js';
import { cleanStills, cleanStill, IMAGE_EXT, MAX_IMAGE_MB } from '../src/film/schema.js';
import { mountMusicProxy } from './musicProxy.mjs';
import { mountModelProxy } from './modelProxy.mjs';
import { importCasinoUploads } from './casinoImport.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.ADMIN_TOKEN || '';
const DATA = process.env.DATA_DIR || join(ROOT, 'data');
const UPLOADS = join(DATA, 'uploads');
const PLAYLIST = join(DATA, 'playlist.json');
const STILLS = join(DATA, 'stills.json');
const DIST = join(ROOT, 'dist');

await mkdir(UPLOADS, { recursive: true });
// 旧版（黑帮赌场）歌单按场景绑定，和现在的情绪匹配不兼容：备份后换成新的空曲库
if (existsSync(PLAYLIST)) {
  try {
    const old = JSON.parse(await readFile(PLAYLIST, 'utf8'));
    if (Array.isArray(old.tracks) && old.tracks.some(t => 'cue' in t)) {
      await rename(PLAYLIST, join(DATA, 'playlist.casino-backup.json'));
      console.log('  ➜  旧版歌单已备份为 playlist.casino-backup.json');
    }
  } catch (_) { /* 读不了就保持原样 */ }
}
if (!existsSync(PLAYLIST)) await copyFile(join(ROOT, 'public', 'playlist.json'), PLAYLIST);

// ---------------------------------------------------------------- 存储 ----
let cache = null;
let queue = Promise.resolve();
async function readPlaylist() {
  if (!cache) cache = cleanPlaylist(JSON.parse(await readFile(PLAYLIST, 'utf8')));
  return structuredClone(cache);
}
// 写入串行化 + 原子替换（先写临时文件再 rename），避免并发写坏 JSON
function writePlaylist(mutator) {
  const job = queue.then(async () => {
    const cur = await readPlaylist();
    const next = cleanPlaylist({ ...(await mutator(cur)), updatedAt: new Date().toISOString() });
    // 指向 /uploads 的地址必须真实存在（防止伪造路径）
    for (const t of next.tracks) {
      if (t.src.startsWith('/uploads/') && !existsSync(join(UPLOADS, basename(t.src)))) t.src = '';
    }
    const tmp = PLAYLIST + '.tmp';
    await writeFile(tmp, JSON.stringify(next, null, 1));
    await rename(tmp, PLAYLIST);
    cache = next;
    broadcast(next);
    return structuredClone(next);
  });
  queue = job.catch(() => {});
  return job;
}
async function removeUpload(src) {
  if (!src || !src.startsWith('/uploads/')) return;
  await unlink(join(UPLOADS, basename(src))).catch(() => {});
}

// ---------------------------------------------------------------- SSE -----
const clients = new Set();
function broadcast(pl, event = 'playlist') {
  const msg = `event: ${event}\ndata: ${JSON.stringify(pl)}\n\n`;
  for (const res of clients) res.write(msg);
}

// 旧版曲库里已经有音频的歌：搬进"我的曲库"并打好情绪标签（只做一次，见 casinoImport.mjs）
await importCasinoUploads(DATA, writePlaylist);

// ---------------------------------------------------------------- 剧照库 --
// 文件名都以剧照 id 开头（<id>-<时间戳>.jpg / <id>-<时间戳>.depth.png），只认自己名下的文件，删剧照时不会误删别的上传
const ownsFile = (t, src, depth = false) => {
  const b = basename(src || '');
  if (!b.startsWith(t.id + '-')) return false;
  if (depth ? !b.endsWith('.depth.png') : !IMAGE_EXT.includes(extname(b).toLowerCase()) || b.endsWith('.depth.png')) return false;
  return existsSync(join(UPLOADS, b));
};
let stillsCache = null;
let stillsQueue = Promise.resolve();
async function readStills() {
  if (!stillsCache) {
    try { stillsCache = cleanStills(JSON.parse(await readFile(STILLS, 'utf8'))); } catch (_) { stillsCache = cleanStills({}); }
  }
  return structuredClone(stillsCache);
}
function writeStills(mutator) {
  const job = stillsQueue.then(async () => {
    const cur = await readStills();
    const next = cleanStills({ ...(await mutator(cur)), updatedAt: new Date().toISOString() });
    next.items = next.items.filter(t => ownsFile(t, t.src));
    for (const t of next.items) if (t.depth && !ownsFile(t, t.depth, true)) { t.depth = ''; t.depthMethod = ''; }
    const tmp = STILLS + '.tmp';
    await writeFile(tmp, JSON.stringify(next, null, 1));
    await rename(tmp, STILLS);
    stillsCache = next;
    broadcast(next, 'stills');
    return structuredClone(next);
  });
  stillsQueue = job.catch(() => {});
  return job;
}
const newStillId = () => 's' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);

// ---------------------------------------------------------------- 鉴权 ----
function isLoopback(req) {
  const ip = req.socket.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}
function auth(req, res, next) {
  if (TOKEN) {
    const got = Buffer.from((req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    const want = Buffer.from(TOKEN);
    if (got.length === want.length && timingSafeEqual(got, want)) return next();
    return res.status(401).json({ error: '令牌无效：请在后台右上角填写 ADMIN_TOKEN' });
  }
  if (isLoopback(req)) return next();
  return res.status(403).json({ error: '服务器未设置 ADMIN_TOKEN，只允许本机修改。部署到公网请设置 ADMIN_TOKEN 环境变量。' });
}

// ---------------------------------------------------------------- 上传 ----
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    // 文件名完全由服务器生成：<曲目id>-<时间戳><扩展名>，杜绝路径穿越
    filename: (req, file, cb) => cb(null, `${req.params.id}-${Date.now().toString(36)}${extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: MAX_AUDIO_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    if (!AUDIO_EXT.includes(ext)) return cb(Object.assign(new Error(`不支持的格式 ${ext}`), { status: 415 }));
    if (file.mimetype && !/^(audio\/|video\/webm|application\/octet-stream)/.test(file.mimetype)) return cb(Object.assign(new Error('不是音频文件'), { status: 415 }));
    cb(null, true);
  },
});

const stillUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    filename: (req, file, cb) => cb(null, file.fieldname === 'depth'
      ? `${req.stillId}-${req.stillTs}.depth.png`
      : `${req.stillId}-${req.stillTs}${extname(file.originalname).toLowerCase().replace('.jpeg', '.jpg')}`),
  }),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 2, fields: 4, fieldSize: 4096 },
  fileFilter: (req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    if (file.fieldname === 'depth') {
      if (ext !== '.png' || !/^image\/png$/.test(file.mimetype)) return cb(Object.assign(new Error('景深图必须是 PNG'), { status: 415 }));
      return cb(null, true);
    }
    if (file.fieldname !== 'image') return cb(Object.assign(new Error('多余的文件字段'), { status: 400 }));
    if (!IMAGE_EXT.includes(ext)) return cb(Object.assign(new Error(`不支持的格式 ${ext}`), { status: 415 }));
    if (!/^image\//.test(file.mimetype)) return cb(Object.assign(new Error('不是图片文件'), { status: 415 }));
    cb(null, true);
  },
});

// ---------------------------------------------------------------- 路由 ----
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);   // Azure Container Apps 等反向代理后面，限流按真实 IP
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

const CATALOG = [join(DIST, 'music-catalog.json'), join(ROOT, 'public', 'music-catalog.json')].find(f => existsSync(f));
const features = {
  musicProxy: CATALOG ? !!mountMusicProxy(app, { dataDir: DATA, catalogFile: CATALOG }) : false,
  modelProxy: process.env.MODEL_PROXY !== 'off' ? mountModelProxy(app, { dataDir: DATA }) : false,
};

app.get('/api/health', async (req, res) => {
  const pl = await readPlaylist();
  const st = await readStills();
  res.json({ ok: true, auth: TOKEN ? 'token' : 'localhost', tracks: pl.tracks.length, withAudio: pl.tracks.filter(t => t.src).length, stills: st.items.length, ...features });
});
app.get('/api/auth', auth, (req, res) => res.json({ ok: true }));
app.get('/api/playlist', async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await readPlaylist()); });

app.put('/api/playlist', auth, express.json({ limit: '512kb' }), async (req, res, next) => {
  try {
    if (!Array.isArray(req.body?.tracks)) return res.status(400).json({ error: '歌单格式不对' });
    const before = await readPlaylist();
    const next_ = await writePlaylist(() => req.body);
    // 被删掉的曲目 / 被换掉的音频：清理磁盘上的旧文件
    const keep = new Set(next_.tracks.map(t => t.src));
    for (const t of before.tracks) if (!keep.has(t.src)) await removeUpload(t.src);
    res.json(next_);
  } catch (e) { next(e); }
});

app.post('/api/tracks/:id/audio', auth, (req, res, next) => {
  if (!isValidId(req.params.id)) return res.status(400).json({ error: '曲目 id 不合法' });
  next();
}, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: '没有收到文件（字段名应为 file）' });
    let old = '';
    const pl = await writePlaylist((cur) => {
      const t = cur.tracks.find(x => x.id === req.params.id);
      if (!t) throw Object.assign(new Error('曲目不存在'), { status: 404 });
      old = t.src; t.src = '/uploads/' + req.file.filename;
      return cur;
    }).catch(async (e) => { await unlink(req.file.path).catch(() => {}); throw e; });
    await removeUpload(old);
    res.json({ ok: true, src: '/uploads/' + req.file.filename, playlist: pl });
  } catch (e) { next(e); }
});

app.delete('/api/tracks/:id/audio', auth, async (req, res, next) => {
  try {
    let old = '';
    const pl = await writePlaylist((cur) => {
      const t = cur.tracks.find(x => x.id === req.params.id);
      if (!t) throw Object.assign(new Error('曲目不存在'), { status: 404 });
      old = t.src; t.src = ''; return cur;
    });
    await removeUpload(old);
    res.json({ ok: true, playlist: pl });
  } catch (e) { next(e); }
});

app.get('/api/stills', async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await readStills()); });

// 整体保存：只接受已有剧照的可编辑字段（用途 / 字幕 / 备注 / 焦点 / 顺序）；不在列表里的剧照连同文件一起删除
app.put('/api/stills', auth, express.json({ limit: '256kb' }), async (req, res, next) => {
  try {
    if (!Array.isArray(req.body?.items)) return res.status(400).json({ error: '剧照库格式不对' });
    let removed = [];
    const out = await writeStills((cur) => {
      const byId = new Map(cur.items.map(t => [t.id, t]));
      const items = [];
      for (const raw of req.body.items) {
        const old = byId.get(raw?.id); if (!old) continue;
        const c = cleanStill({ ...raw, id: old.id });
        items.push({ ...old, role: c.role, title: c.title, note: c.note, focus: c.focus });
        byId.delete(old.id);
      }
      removed = [...byId.values()];
      return { ...cur, items };
    });
    for (const t of removed) { await removeUpload(t.src); await removeUpload(t.depth); }
    res.json(out);
  } catch (e) { next(e); }
});

app.post('/api/stills', auth, (req, res, next) => { req.stillId = newStillId(); req.stillTs = Date.now().toString(36); next(); },
  stillUpload.fields([{ name: 'image', maxCount: 1 }, { name: 'depth', maxCount: 1 }]), async (req, res, next) => {
    const img = req.files?.image?.[0], dep = req.files?.depth?.[0];
    const cleanup = async () => { for (const f of [img, dep]) if (f) await unlink(f.path).catch(() => {}); };
    try {
      if (!img) { await cleanup(); return res.status(400).json({ error: '没有收到图片（字段名应为 image）' }); }
      let meta = {};
      try { meta = JSON.parse(req.body?.meta || '{}'); } catch (_) { /* 没有 meta 就用默认值 */ }
      const item = cleanStill({
        ...meta, id: req.stillId,
        src: '/uploads/' + img.filename, depth: dep ? '/uploads/' + dep.filename : '',
        depthMethod: dep ? meta.depthMethod : '',
      });
      const out = await writeStills((cur) => ({ ...cur, items: [...cur.items, item] }));
      if (!out.items.some(t => t.id === item.id)) { await cleanup(); return res.status(507).json({ error: '剧照库已满' }); }
      res.json({ ok: true, item: out.items.find(t => t.id === item.id), stills: out });
    } catch (e) { await cleanup(); next(e); }
  });

app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write(': connected\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

app.use('/uploads', express.static(UPLOADS, { fallthrough: false, maxAge: '7d', immutable: true }));
// 本机已下载的深度模型（npm run fetch-model）；构建时会被复制进 dist/models
const MODELS = join(ROOT, 'public', 'models');
if (existsSync(MODELS)) app.use('/models', express.static(MODELS));
if (existsSync(DIST)) app.use(express.static(DIST, { index: 'index.html' }));
else app.get(['/', '/admin.html'], (req, res) => res.type('text').send(
  '这里是入局的后台 API，还没有构建好的网页。\n' +
  '开发：运行 npm run dev，打开它打印的地址（默认 http://localhost:5173/，后台 /admin.html）。\n' +
  '或者：运行 npm start（先构建再启动），然后刷新本页。'));

app.use('/api', (req, res) => res.status(404).json({ error: '没有这个接口' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.type === 'entity.too.large' ? 413 : 500);
  const max = req.path.startsWith('/api/stills') ? MAX_IMAGE_MB : MAX_AUDIO_MB;
  const msg = err.code === 'LIMIT_FILE_SIZE' ? `文件超过 ${max} MB` : err.message || '服务器错误';
  if (status >= 500) console.error(err);
  res.status(status).json({ error: msg });
});

const httpServer = app.listen(PORT, () => {
  const tokenMsg = TOKEN ? '写操作需要 ADMIN_TOKEN' : '未设置 ADMIN_TOKEN：仅本机可修改歌单';
  if (process.env.MOB_LIFE_VIA_VITE) {
    // 由 npm run dev 带起来：网页地址看 Vite 打印的那一行，这里只报后台状态
    console.log(`  ➜  后台 API：已启动（端口 ${PORT}，${tokenMsg}，数据目录 ${DATA}）`);
  } else if (existsSync(DIST)) {
    console.log(`入局  网页：http://localhost:${PORT}/   后台（剧照库 / 曲库）：http://localhost:${PORT}/admin.html`);
    console.log(tokenMsg);
    console.log('数据目录：' + DATA);
  } else {
    console.log(`入局 · 后台 API 已启动（端口 ${PORT}）`);
    console.log('还没有构建网页（dist/）：开发请运行 npm run dev 并打开它打印的地址；或运行 npm start。');
    console.log(tokenMsg);
    console.log('数据目录：' + DATA);
  }
});
httpServer.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`端口 ${PORT} 已被占用：可能后台已经在另一个终端运行了（npm run dev 会自动启动它）。`);
  console.error(`如需换端口：PORT=8788 npm run server（开发时配合 API_URL=http://localhost:8788 npm run dev）。`);
  process.exit(1);
});
export { app };
