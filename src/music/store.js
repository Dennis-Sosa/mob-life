// “我的曲库”存储：两种实现，同一套接口
//   ApiStore   —— 有 Node 后台（npm run server）时：歌单 / 音频存在服务器，所有访客看到同一份；SSE 实时推送更新
//   LocalStore —— 纯静态部署（GitHub Pages / 单文件 / Claude Artifact）：歌单存 localStorage，音频存 IndexedDB，仅本浏览器可见
// 默认曲库是空的（public/playlist.json）：配乐默认来自 incompetech 曲库（src/music/catalog.js），这里只放用户自己的歌。
// 接口：mode · load() · save(pl) · uploadAudio(id, file, onProgress) · removeAudio(id) · resolve(track) · onChange(fn)
// 剧照库（短片用的图，见 src/film/schema.js）也存在这里：loadStills() · saveStills(s) · addStill({ image, depth, meta }, onProgress)
//   · stillURL(src) · onStills(fn)
import DEFAULT_PLAYLIST from '../../public/playlist.json';
import { cleanPlaylist, newId, AUDIO_EXT, MAX_AUDIO_MB } from './schema.js';
import { cleanStills, cleanStill } from '../film/schema.js';

const LS_PLAYLIST = 'itf-library-v1';   // 旧版赌场歌单用的是 or-playlist-v1，故意换 key 不再读取
const LS_TOKEN = 'itf-admin-token';
const LS_STILLS = 'itf-stills-v1';

export function defaultPlaylist() { return cleanPlaylist(structuredClone(DEFAULT_PLAYLIST)); }

export function checkAudioFile(file) {
  const ext = ('.' + (file.name.split('.').pop() || '')).toLowerCase();
  if (!AUDIO_EXT.includes(ext) && !(file.type || '').startsWith('audio/')) return `不支持的格式（${ext}），请用 mp3 / m4a / ogg / wav / flac`;
  if (file.size > MAX_AUDIO_MB * 1024 * 1024) return `文件太大（>${MAX_AUDIO_MB} MB）`;
  return null;
}

async function fetchTimeout(url, ms, opts = {}) {
  const ac = new AbortController(); const id = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal }); } finally { clearTimeout(id); }
}

const IS_FILE = location.protocol === 'file:';   // 双击打开的单文件版：没有后台、也读不了相邻文件

// live：是否和后台保持 SSE 长连接、实时收到歌单变更。
// 只有曲库后台页需要；观看页不连 —— 长连接会让 Container Apps 一直有"进行中的请求"，
// 副本缩不到 0、一直计费。观看页每次生成前会重新读一次歌单（见 Player.playFor）。
export async function createStore({ live = true } = {}) {
  if (IS_FILE) return new LocalStore();
  try {
    const r = await fetchTimeout('api/health', 1500, { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      const h = await r.json();
      if (h.ok) return new ApiStore(h, { live });
    }
  } catch (_) { /* 没有后台 → 本地模式 */ }
  return new LocalStore();
}

class Emitter {
  constructor() { this._fns = new Set(); this._sfns = new Set(); }
  onChange(fn) { this._fns.add(fn); return () => this._fns.delete(fn); }
  _emit(pl) { for (const f of this._fns) try { f(pl); } catch (e) { console.error(e); } }
  onStills(fn) { this._sfns.add(fn); return () => this._sfns.delete(fn); }
  _emitStills(s) { for (const f of this._sfns) try { f(s); } catch (e) { console.error(e); } }
}

// ------------------------------------------------------------ 服务器模式 --
class ApiStore extends Emitter {
  constructor(health, { live = true } = {}) {
    super();
    this.mode = 'server';
    this.auth = health.auth;           // 'token' | 'localhost'
    this.live = live;
    try { this.token = localStorage.getItem(LS_TOKEN) || ''; } catch (_) { this.token = ''; }
    // SSE：后台一保存，所有开着 SSE 的页面立即收到新歌单
    if (live) {
      try {
        this.es = new EventSource('api/events');
        this.es.addEventListener('playlist', (e) => { try { this._emit(cleanPlaylist(JSON.parse(e.data))); } catch (_) { /* 忽略 */ } });
        this.es.addEventListener('stills', (e) => { try { this._emitStills(cleanStills(JSON.parse(e.data))); } catch (_) { /* 忽略 */ } });
      } catch (_) { /* 不支持 SSE */ }
    }
  }
  setToken(t) { this.token = t.trim(); try { localStorage.setItem(LS_TOKEN, this.token); } catch (_) { /* 无存储 */ } }
  _h(json = true) { const h = {}; if (json) h['Content-Type'] = 'application/json'; if (this.token) h.Authorization = 'Bearer ' + this.token; return h; }
  async _ok(r) {
    if (r.ok) return r.json();
    let msg = r.status + ' ' + r.statusText;
    try { msg = (await r.json()).error || msg; } catch (_) { /* 非 JSON */ }
    const e = new Error(msg); e.status = r.status; throw e;
  }
  async checkAuth() { return this._ok(await fetch('api/auth', { headers: this._h(false) })); }
  async load() { return cleanPlaylist(await this._ok(await fetch('api/playlist', { cache: 'no-store' }))); }
  async save(pl) {
    const out = cleanPlaylist(await this._ok(await fetch('api/playlist', { method: 'PUT', headers: this._h(), body: JSON.stringify(cleanPlaylist(pl)) })));
    this._emit(out); return out;
  }
  uploadAudio(id, file, onProgress = () => {}) {
    const err = checkAudioFile(file); if (err) return Promise.reject(new Error(err));
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', `api/tracks/${encodeURIComponent(id)}/audio`);
      if (this.token) x.setRequestHeader('Authorization', 'Bearer ' + this.token);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        let body = {}; try { body = JSON.parse(x.responseText); } catch (_) { /* 非 JSON */ }
        if (x.status >= 200 && x.status < 300) { const pl = cleanPlaylist(body.playlist); this._emit(pl); resolve(pl); }
        else reject(Object.assign(new Error(body.error || ('上传失败 ' + x.status)), { status: x.status }));
      };
      x.onerror = () => reject(new Error('网络错误'));
      const fd = new FormData(); fd.append('file', file); x.send(fd);
    });
  }
  async removeAudio(id) {
    const body = await this._ok(await fetch(`api/tracks/${encodeURIComponent(id)}/audio`, { method: 'DELETE', headers: this._h(false) }));
    const pl = cleanPlaylist(body.playlist); this._emit(pl); return pl;
  }
  async resolve(t) { return t.src && !t.src.startsWith('idb:') ? (t.src.startsWith('/') ? t.src.slice(1) : t.src) : null; }

  // ---- 剧照库
  async loadStills() { return cleanStills(await this._ok(await fetch('api/stills', { cache: 'no-store' }))); }
  async saveStills(st) {
    const out = cleanStills(await this._ok(await fetch('api/stills', { method: 'PUT', headers: this._h(), body: JSON.stringify(cleanStills(st)) })));
    this._emitStills(out); return out;
  }
  // image / depth：Blob；meta：{ role, title, note, focus, w, h, depthMethod }
  addStill({ image, depth = null, meta = {} }, onProgress = () => {}) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', 'api/stills');
      if (this.token) x.setRequestHeader('Authorization', 'Bearer ' + this.token);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        let body = {}; try { body = JSON.parse(x.responseText); } catch (_) { /* 非 JSON */ }
        if (x.status >= 200 && x.status < 300) { const st = cleanStills(body.stills); this._emitStills(st); resolve({ item: cleanStill(body.item), stills: st }); }
        else reject(Object.assign(new Error(body.error || ('上传失败 ' + x.status)), { status: x.status }));
      };
      x.onerror = () => reject(new Error('网络错误'));
      const fd = new FormData();
      fd.append('meta', JSON.stringify(meta));
      fd.append('image', image, 'still' + (image.type === 'image/png' ? '.png' : image.type === 'image/webp' ? '.webp' : '.jpg'));
      if (depth) fd.append('depth', depth, 'depth.png');
      x.send(fd);
    });
  }
  async stillURL(src) { return src && !src.startsWith('idb:') ? (src.startsWith('/') ? src.slice(1) : src) : null; }
}

// ------------------------------------------------------------ 本地模式 ----
class LocalStore extends Emitter {
  constructor() {
    super();
    this.mode = 'local';
    this._urls = new Map();
    addEventListener('storage', (e) => {
      if (e.key === LS_PLAYLIST) this.load().then(pl => this._emit(pl));
      if (e.key === LS_STILLS) this.loadStills().then(st => this._emitStills(st));
    });
  }
  async load() {
    try { const s = localStorage.getItem(LS_PLAYLIST); if (s) return cleanPlaylist(JSON.parse(s)); } catch (_) { /* 无存储 */ }
    if (!IS_FILE) try {
      const r = await fetchTimeout('playlist.json', 2000, { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) return cleanPlaylist(await r.json());
    } catch (_) { /* 单文件版没有 playlist.json */ }
    return defaultPlaylist();
  }
  async save(pl) {
    const out = cleanPlaylist({ ...pl, updatedAt: new Date().toISOString() });
    try { localStorage.setItem(LS_PLAYLIST, JSON.stringify(out)); } catch (e) { throw new Error('浏览器不允许保存（隐私模式？）'); }
    this._emit(out); return out;
  }
  async uploadAudio(id, file, onProgress = () => {}) {
    const err = checkAudioFile(file); if (err) throw new Error(err);
    await idb('put', id, file);
    onProgress(1);
    this._revoke(id);
    const pl = await this.load();
    const t = pl.tracks.find(x => x.id === id); if (t) t.src = 'idb:' + id;
    return this.save(pl);
  }
  async removeAudio(id) {
    await idb('delete', id).catch(() => {});
    this._revoke(id);
    const pl = await this.load();
    const t = pl.tracks.find(x => x.id === id); if (t) t.src = '';
    return this.save(pl);
  }
  async resolve(t) {
    if (!t.src) return null;
    if (!t.src.startsWith('idb:')) return t.src.startsWith('/') ? t.src.slice(1) : t.src;
    const id = t.src.slice(4);
    if (this._urls.has(id)) return this._urls.get(id);
    const blob = await idb('get', id).catch(() => null);
    if (!blob) return null;
    const u = URL.createObjectURL(blob); this._urls.set(id, u); return u;
  }
  _revoke(id) { const u = this._urls.get(id); if (u) { URL.revokeObjectURL(u); this._urls.delete(id); } }

  // ---- 剧照库：元数据在 localStorage，图片和景深图在 IndexedDB（key = still:<id>:img / still:<id>:depth）
  async loadStills() {
    try { const s = localStorage.getItem(LS_STILLS); if (s) return cleanStills(JSON.parse(s)); } catch (_) { /* 无存储 */ }
    return cleanStills({});
  }
  async saveStills(st) {
    const before = await this.loadStills();
    const out = cleanStills({ ...st, updatedAt: new Date().toISOString() });
    // 本地模式也和服务器一样：地址不能被改，被删掉的剧照连同图片一起清理
    const byId = new Map(before.items.map(t => [t.id, t]));
    out.items = out.items.filter(t => byId.has(t.id)).map(t => ({ ...t, src: byId.get(t.id).src, depth: byId.get(t.id).depth, depthMethod: byId.get(t.id).depthMethod }));
    for (const t of out.items) byId.delete(t.id);
    try { localStorage.setItem(LS_STILLS, JSON.stringify(out)); } catch (e) { throw new Error('浏览器不允许保存（隐私模式？）'); }
    for (const t of byId.values()) for (const src of [t.src, t.depth]) if (src.startsWith('idb:')) { await idb('delete', src.slice(4)).catch(() => {}); this._revoke(src.slice(4)); }
    this._emitStills(out); return out;
  }
  async addStill({ image, depth = null, meta = {} }, onProgress = () => {}) {
    const id = 's' + newId().slice(1);
    await idb('put', `still:${id}:img`, image);
    if (depth) await idb('put', `still:${id}:depth`, depth);
    onProgress(1);
    const item = cleanStill({ ...meta, id, src: `idb:still:${id}:img`, depth: depth ? `idb:still:${id}:depth` : '', depthMethod: depth ? meta.depthMethod : '' });
    const cur = await this.loadStills();
    const out = cleanStills({ ...cur, items: [...cur.items, item], updatedAt: new Date().toISOString() });
    try { localStorage.setItem(LS_STILLS, JSON.stringify(out)); } catch (e) { throw new Error('浏览器不允许保存（隐私模式？）'); }
    this._emitStills(out);
    return { item, stills: out };
  }
  async stillURL(src) {
    if (!src) return null;
    if (!src.startsWith('idb:')) return src.startsWith('/') ? src.slice(1) : src;
    const key = src.slice(4);
    if (this._urls.has(key)) return this._urls.get(key);
    const blob = await idb('get', key).catch(() => null);
    if (!blob) return null;
    const u = URL.createObjectURL(blob); this._urls.set(key, u); return u;
  }
}

// 极简 IndexedDB 封装
let _db = null;
function openDb() {
  if (_db) return _db;
  _db = new Promise((res, rej) => {
    const r = indexedDB.open('into-the-frame-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tracks');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return _db;
}
async function idb(op, key, val) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('tracks', op === 'get' ? 'readonly' : 'readwrite');
    const st = tx.objectStore('tracks');
    const rq = op === 'put' ? st.put(val, key) : op === 'get' ? st.get(key) : st.delete(key);
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
}
