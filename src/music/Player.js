// 配乐播放器：按导演指令给曲库排序，放最合适的一首；两路播放器交叉淡入淡出。
//   · incompetech 曲目：有后台时走同源代理（api/music/<文件名>，可接 WebAudio 做频谱 / 节拍分析），
//     代理失败或没有后台就直接播 incompetech 原链接（对方没开 CORS，只能用普通 <audio>，不做分析）
//   · 我的曲库（后台上传 / 本地 IndexedDB / 外链）：store.resolve(track) 拿地址，同源的接 WebAudio
//   · 加载失败 / 8 秒没出声：换下一个地址 → 下一首 → 连续失败两次就改用程序生成配乐（Generative）
//   · 播完自动换排序里的下一首；next() / prev() 手动切
// clock() 给画面用：{ bpm, beat, bar, level, analysed, playing } —— 运镜和光效可以踩拍子
import { loadCatalog, rankTracks, emptyCatalog, libraryCandidates } from './catalog.js';
import { Generative } from './Generative.js';
import { CONFIG } from '../config.js';

const FADE = 2.5;
const STALL_MS = 8000;
const LICENSE = 'CC BY 4.0';

function sameOrigin(url) {
  return url.startsWith('blob:') || !/^https?:/i.test(url) || url.startsWith(location.origin);
}

export class MusicPlayer {
  // store：src/music/store.js 的 createStore() 结果（可为 null）；proxyBase：有后台时传 'api/music/'
  constructor(ctx, out, { store = null, proxyBase = null } = {}) {
    this.ctx = ctx; this.store = store; this.proxyBase = proxyBase;
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(out);
    // sum → 分析器（在音量之前取样：静音时画面仍然跟着节奏走）
    this.sum = ctx.createGain(); this.sum.connect(this.master);
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 1024; this.analyser.smoothingTimeConstant = 0.5;
    this.sum.connect(this.analyser);
    this._abuf = new Float32Array(this.analyser.fftSize);
    this.decks = [0, 1].map(() => {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.sum);
      return { gain: g, el: null, src: null, direct: null, gen: null, kind: null, level: 0, target: 0, vol: 1, cand: null, fade: FADE, urls: [], ui: 0, ok: false, stall: 0, token: 0 };
    });
    this.cur = null;
    this.volume = 0.8; this.enabled = true; this._mv = 0;
    this.catalog = emptyCatalog(); this.library = [];
    this.candidates = []; this.index = 0; this.direction = null; this.seed = '';
    this.failures = 0; this._token = 0; this._level = 0; this._blocked = false; this._genCount = 0;
    this._streak = 0;   // 连续加载失败次数（成功一次清零）；曲库源整体不可达时直接用生成配乐，不再挨个试
    this.now = null;
    this.onNowPlaying = () => {};
    this._initP = null;
  }

  init() {
    if (!this._initP) {
      this._initP = (async () => {
        const [cat, pl] = await Promise.all([
          loadCatalog(),
          this.store ? this.store.load().catch(() => null) : null,
        ]);
        this.catalog = cat;
        this.library = pl?.tracks || [];
        this.store?.onChange?.((p) => { this.library = p.tracks || []; this._onLibrary(); });
        return this;
      })();
    }
    return this._initP;
  }

  // ------------------------------------------------------------ 选歌 ----
  async playFor(direction, { seed = '' } = {}) {
    await this.init();
    // 服务器曲库没开实时推送（观看页）：每次选歌前重新读一次，拿到后台最新加的歌
    if (this.store?.mode === 'server' && !this.store.live) {
      const pl = await this.store.load().catch(() => null);
      if (pl) this.library = pl.tracks || [];
    }
    this.direction = direction || {}; this.seed = seed;
    this.candidates = rankTracks(this.direction, this.catalog, { library: this.library, seed, ...CONFIG.music }).slice(0, 40);
    this.index = 0; this.failures = 0;
    if (!this.candidates.length) return this._playGenerative();
    return this._playCand(this.candidates[0]);
  }

  next(dir = 1) {
    this.failures = 0;
    if (!this.candidates.length || (this.cur?.kind === 'gen' && this._genOnly) || this._streak >= 4) return this._playGenerative(1.6);
    const n = this.candidates.length;
    this.index = (((this.index + dir) % n) + n) % n;
    return this._playCand(this.candidates[this.index], { fade: 1.6 });
  }
  prev() { return this.next(-1); }

  // 后台“播放”按钮：立即放我的曲库里的某一首
  async playLibrary(id) {
    await this.init();
    const t = this.library.find(x => x.id === id);
    if (!t || !t.src) return;
    const [cand] = libraryCandidates([t]);
    return this._playCand(cand, { fade: 1.2 });
  }

  // 明确要求程序生成配乐（例如离线、或用户想要“生成式原声”）
  playGenerative() { this._genOnly = true; return this._playGenerative(1.6); }

  _onLibrary() {
    const c = this.cur?.cand;
    if (c?.kind !== 'library') return;
    const t = this.library.find(x => x.id === c.id);
    if (!t || !t.src) this.next();
    else if (t.src !== c.track.src) this.playLibrary(t.id);
  }

  // ------------------------------------------------------------ 播放 ----
  async _urlsFor(cand) {
    if (cand.kind === 'catalog') {
      const out = [];
      if (this.proxyBase) out.push({ url: this.proxyBase + encodeURIComponent(cand.file), routed: true });
      out.push({ url: cand.url, routed: false });
      return out;
    }
    if (cand.kind === 'library' && this.store) {
      const url = await this.store.resolve(cand.track).catch(() => null);
      return url ? [{ url, routed: sameOrigin(url), start: cand.track.start || 0 }] : [];
    }
    return [];
  }

  _freeDeck() { return this.decks.find(d => d !== this.cur) || this.decks[0]; }

  async _playCand(cand, { fade = FADE } = {}) {
    this._genOnly = false;
    const token = ++this._token;
    const urls = await this._urlsFor(cand);
    if (token !== this._token) return;            // 期间又切了歌
    if (!urls.length) return this._candFailed(token);
    const d = this._freeDeck();
    this._stop(d);
    Object.assign(d, { cand, vol: cand.track?.volume ?? 1, fade, urls, ui: 0, token, ok: false });
    this._tryUrl(d);
    this._switchTo(d);
  }

  _tryUrl(d) {
    const u = d.urls[d.ui];
    clearTimeout(d.stall);
    let el;
    if (u.routed) {
      if (!d.el) {
        d.el = new Audio(); d.el.preload = 'auto';
        d.src = this.ctx.createMediaElementSource(d.el); d.src.connect(d.gain);
        d.el.addEventListener('ended', () => this._ended(d));
      }
      el = d.el; d.kind = 'media';
    } else {
      d.direct = new Audio(); d.direct.preload = 'auto'; d.direct.volume = 0;
      d.direct.addEventListener('ended', () => this._ended(d));
      el = d.direct; d.kind = 'link';
    }
    const token = d.token;
    d.ok = false;
    el.onerror = () => this._urlFailed(d, token);
    el.onplaying = () => { if (d.token === token) { d.ok = true; this._streak = 0; clearTimeout(d.stall); if (this.cur === d) this._announce(d); } };
    el.src = u.url;
    if (u.start > 0) {
      const seek = () => { try { el.currentTime = u.start; } catch (_) { /* 不可寻址 */ } };
      if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
    }
    el.play().catch((e) => {
      if (e?.name === 'NotAllowedError') this._blocked = true;       // 等用户手势后 resume()
      else if (e?.name !== 'AbortError') this._urlFailed(d, token);
    });
    this._armStall(d);
  }

  _armStall(d) {
    clearTimeout(d.stall);
    const token = d.token;
    d.stall = setTimeout(() => { if (d.token === token && !d.ok && !this._blocked && this.ctx.state === 'running') this._urlFailed(d, token); }, STALL_MS);
  }

  _urlFailed(d, token) {
    if (d.token !== token || !d.kind || d.kind === 'gen') return;
    clearTimeout(d.stall);
    this._release(d);
    d.ui++;
    if (d.ui < d.urls.length) { this._tryUrl(d); return; }
    console.warn('[music] 加载失败：', d.cand?.title);
    if (this.cur === d) this._candFailed(this._token);
  }

  _candFailed(token) {
    if (token !== this._token) return;
    this.failures++; this._streak++;
    if (this.failures >= 2 || this.candidates.length < 2) { this._playGenerative(1.2); return; }
    this.index = (this.index + 1) % this.candidates.length;
    this._playCand(this.candidates[this.index], { fade: 1.2 });
  }

  _ended(d) { if (this.cur === d && d.kind !== 'gen') this.next(); }

  _playGenerative(fade = FADE) {
    const token = ++this._token;
    const d = this._freeDeck();
    this._stop(d);
    d.gen = new Generative(this.ctx, d.gain, this.direction || {}, (this.seed || 'gen') + '#' + this._genCount++);
    d.gen.start();
    Object.assign(d, { kind: 'gen', vol: 1, fade, token, ok: true, urls: [], ui: 0,
      cand: { id: 'generative', title: '生成配乐', artist: '入画 · 程序实时合成', kind: 'generative', bpm: d.gen.bpm } });
    this._switchTo(d);
  }

  _switchTo(d) {
    if (this.cur && this.cur !== d) this.cur.target = 0;
    d.target = 1;
    this.cur = d;
    this._announce(d);
  }

  _announce(d) {
    const c = d.cand || {};
    const catalog = c.kind === 'catalog';
    this.now = {
      id: c.id, title: c.title || '', artist: c.artist || '', kind: c.kind || 'generative',
      bpm: c.bpm || 0, genre: c.genre || '', feel: c.feel || [],
      attribution: catalog ? `"${c.title}" Kevin MacLeod (incompetech.com) · ${LICENSE}` : '',
      link: catalog ? 'https://incompetech.com/music/royalty-free/music.html' : '',
      license: catalog ? 'https://creativecommons.org/licenses/by/4.0/' : '',
      analysed: d.kind === 'media' || d.kind === 'gen',
      loading: !d.ok,
      index: this.candidates.indexOf(c), total: this.candidates.length,
    };
    try { this.onNowPlaying(this.now); } catch (e) { console.error(e); }
  }

  // 只释放当前地址对应的播放元素（换地址用）
  _release(d) {
    if (d.kind === 'media' && d.el) { d.el.onerror = null; d.el.onplaying = null; d.el.pause(); d.el.removeAttribute('src'); try { d.el.load(); } catch (_) { /* 忽略 */ } }
    if (d.kind === 'link' && d.direct) { d.direct.onerror = null; d.direct.onplaying = null; d.direct.pause(); d.direct.removeAttribute('src'); d.direct = null; }
  }

  _stop(d) {
    clearTimeout(d.stall);
    d.token = -1;
    if (d.gen) { d.gen.stop(); d.gen = null; }
    this._release(d);
    if (d.direct) { d.direct.pause(); d.direct = null; }
    d.kind = null; d.level = 0; d.target = 0; d.ok = false; d.gain.gain.value = 0;
  }

  // ------------------------------------------------------------ 控制 ----
  // 用户手势之后调用（浏览器自动播放策略）
  resume() {
    this._blocked = false;
    for (const d of this.decks) {
      if (d.target <= 0) continue;
      const el = d.kind === 'media' ? d.el : d.kind === 'link' ? d.direct : null;
      if (el && el.paused) { el.play().catch(() => {}); if (!d.ok) this._armStall(d); }
    }
  }
  // 淡出并停止（回到创作页时用）；进行中的加载也一并作废
  stop() {
    this._token++;
    for (const d of this.decks) { clearTimeout(d.stall); d.target = 0; }
    this.cur = null; this.now = null; this.candidates = [];
  }
  setEnabled(on) { this.enabled = !!on; }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, Number(v) || 0)); }

  update(dt) {
    const target = this.enabled ? this.volume : 0;
    this._mv += (target - this._mv) * Math.min(1, dt * 4);
    this.master.gain.value = this._mv;
    for (const d of this.decks) {
      if (!d.kind) continue;
      const rate = dt / Math.max(0.2, d.fade || FADE);
      d.level += Math.sign(d.target - d.level) * Math.min(Math.abs(d.target - d.level), rate);
      if (d.kind === 'link' && d.direct) d.direct.volume = Math.max(0, Math.min(1, d.level * d.vol * this._mv));
      else d.gain.gain.value = d.level * d.vol;
      if (d.level <= 0 && d.target === 0 && d !== this.cur) this._stop(d);
    }
    // 节奏能量：接了 WebAudio 的用真实 RMS，快起慢落
    const c = this.cur;
    if (c && (c.kind === 'media' || c.kind === 'gen')) {
      this.analyser.getFloatTimeDomainData(this._abuf);
      let s = 0; for (let i = 0; i < this._abuf.length; i++) s += this._abuf[i] * this._abuf[i];
      const rms = Math.sqrt(s / this._abuf.length);
      const v = Math.min(1, rms * 3);
      this._level += (v - this._level) * Math.min(1, dt * (v > this._level ? 18 : 3));
    } else this._level *= Math.max(0, 1 - dt * 3);
  }

  clock() {
    const d = this.cur;
    const bpm = d?.cand?.bpm || d?.gen?.bpm || 90;
    let sec = 0, playing = false;
    if (d?.kind === 'gen') { sec = this.ctx.currentTime - d.gen.startTime; playing = this.ctx.state === 'running'; }
    else if (d?.kind === 'media' && d.el) { sec = d.el.currentTime; playing = !d.el.paused && d.ok; }
    else if (d?.kind === 'link' && d.direct) { sec = d.direct.currentTime; playing = !d.direct.paused && d.ok; }
    const beat = Math.max(0, sec) * bpm / 60;
    const analysed = !!d && (d.kind === 'media' || d.kind === 'gen');
    const level = analysed ? this._level : playing ? (0.3 + 0.4 * Math.exp(-(beat % 1) * 5)) * d.level : 0;
    return { bpm, beat, bar: beat / 4, level, analysed, playing };
  }
}
