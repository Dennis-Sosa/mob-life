// incompetech 配乐的同源代理 + 磁盘缓存
//   GET /api/music/:file   只接受 public/music-catalog.json 里登记过的文件名（白名单，不是开放代理）
//   · 已缓存：res.sendFile（支持 Range，可拖动进度），长缓存头
//   · 未缓存：边从 incompetech 下载边转发给浏览器，同时写临时文件，下载完整后原子 rename 进缓存
//   · 缓存目录超过上限（默认 1.5 GB，MUSIC_CACHE_MB 可改）时按最近使用时间删最旧的
// 为什么要代理：incompetech 的 mp3 没有 CORS 头，浏览器只能用普通 <audio> 播，拿不到频谱；
// 走同源后前端可以接 WebAudio 分析节拍能量，让运镜和光效跟着音乐走。
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { readdir, stat, rename, unlink, utimes } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Readable } from 'node:stream';

const IDLE_MS = 20000;

export function mountMusicProxy(app, { dataDir, catalogFile }) {
  let files, base;
  try {
    const cat = JSON.parse(readFileSync(catalogFile, 'utf8'));
    files = new Set((cat.tracks || []).map(t => t[2]).filter(Boolean));
    base = cat.base || 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
  } catch (e) {
    console.warn('[music] 读不到曲库目录，配乐代理不启用：', e.message);
    return false;
  }
  if (!files.size || !/^https:\/\//.test(base)) return false;
  const dir = join(dataDir, 'cache', 'music');
  mkdirSync(dir, { recursive: true });
  const maxBytes = Math.max(50, Number(process.env.MUSIC_CACHE_MB) || 1536) * 1024 * 1024;
  const local = (file) => join(dir, createHash('sha1').update(file).digest('hex') + '.mp3');

  let pruning = false;
  async function prune() {
    if (pruning) return; pruning = true;
    try {
      const list = [];
      for (const name of await readdir(dir)) {
        if (!name.endsWith('.mp3')) continue;
        const p = join(dir, name);
        try { const s = await stat(p); list.push({ p, size: s.size, t: s.mtimeMs }); } catch (_) { /* 刚被删 */ }
      }
      let total = list.reduce((a, b) => a + b.size, 0);
      list.sort((a, b) => a.t - b.t);
      while (total > maxBytes && list.length > 1) { const f = list.shift(); total -= f.size; await unlink(f.p).catch(() => {}); }
    } finally { pruning = false; }
  }

  app.get('/api/music/:file', async (req, res) => {
    const file = req.params.file;
    if (!files.has(file)) return res.status(404).json({ error: '不在曲库目录里' });
    const p = local(file);
    if (existsSync(p)) {
      const now = new Date(); utimes(p, now, now).catch(() => {});   // 记录最近使用，供清理时排序
      return res.sendFile(p, { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    const ac = new AbortController();
    let idle = setTimeout(() => ac.abort(), IDLE_MS);
    let up;
    try {
      up = await fetch(base + encodeURIComponent(file), { signal: ac.signal, headers: { 'User-Agent': 'into-the-frame-music-proxy' } });
    } catch (e) {
      clearTimeout(idle);
      return res.status(502).json({ error: '上游不可达：' + e.message });
    }
    if (!up.ok || !up.body) { clearTimeout(idle); return res.status(502).json({ error: '上游返回 ' + up.status }); }
    const len = Number(up.headers.get('content-length')) || 0;
    res.status(200);
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'none' });
    if (len) res.set('Content-Length', String(len));
    const tmp = `${p}.${process.pid}.${Date.now()}.part`;
    const ws = createWriteStream(tmp);
    let got = 0, failed = false;
    // 浏览器中途离开也继续下载完，缓存完整
    const body = Readable.fromWeb(up.body);
    body.on('data', (chunk) => {
      clearTimeout(idle); idle = setTimeout(() => ac.abort(), IDLE_MS);
      got += chunk.length;
      ws.write(chunk);
      if (!res.destroyed) res.write(chunk);
    });
    body.on('end', () => {
      clearTimeout(idle);
      if (!res.destroyed) res.end();
      ws.end(async () => {
        if (failed || (len && got !== len)) { await unlink(tmp).catch(() => {}); return; }
        try { await rename(tmp, p); prune(); } catch (_) { await unlink(tmp).catch(() => {}); }
      });
    });
    body.on('error', () => {
      failed = true; clearTimeout(idle);
      ws.destroy(); unlink(tmp).catch(() => {});
      if (!res.headersSent) res.status(502).end(); else res.destroy();
    });
  });
  console.log(`  ➜  配乐代理：/api/music/*（${files.size} 首，缓存上限 ${Math.round(maxBytes / 1048576)} MB → ${dir}）`);
  return true;
}
