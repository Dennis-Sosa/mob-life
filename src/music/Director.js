// 音乐导演：按“一镜到底”的时间线和玩家所在区域切歌，两路播放器交叉淡入淡出
//   · 有音频的曲目：<audio> 播放（同源文件走 WebAudio，可做隔墙闷音；外链直接播放，避免跨域静音）
//   · 还没上传音频的曲目：DrillBeat 占位节拍（每首歌不同调性/速度），上传后自动替换
//     只要歌单里有一首传了音频，占位节拍就不会打断真歌：走进“绑定的歌还没音频”的区域时继续放当前的歌，
//     下一首 / 放完自动切歌也跳过没音频的；整个歌单都没音频时才轮播占位节拍
//   · 自由模式里离开一个区域再回来，接着上次的位置放（一镜到底、按 N 切歌仍从头 / 起播秒数开始）
//   · 后台保存歌单 → store.onChange → 正在播的歌被替换/删除时立即切换
import { DrillBeat } from './DrillBeat.js';

const FADE = 2.4;

export class MusicDirector {
  constructor(ctx, out, store, { volume = 0.5 } = {}) {
    this.ctx = ctx; this.store = store;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 18000; this.filter.Q.value = 0.6;
    this.filter.connect(out);
    this.decks = [0, 1].map(() => { const g = ctx.createGain(); g.gain.value = 0; g.connect(this.filter); return { gain: g, level: 0, target: 0, el: null, node: null, direct: null, beat: null, track: null, kind: null }; });
    this.cur = null;
    this.track = null;
    this.playlist = { tracks: [] };
    this.volume = volume; this.enabled = true;
    this.muffle = 0;
    this.intensity = 0;
    this.zone = null; this.pendingZone = null; this.zoneHold = 0; this.prevZone = null;
    this.tourCues = []; this.tourIdx = 0;
    this._token = 0;
    this.resumeAt = new Map();   // 曲目 id|src → 上次停在第几秒（回到区域时接着放）
    this.onNowPlaying = () => {};
  }

  _hasAnyAudio() { return this.playlist.tracks.some(t => t.src); }
  _isSong(d) { return !!d && (d.kind === 'media' || d.kind === 'link'); }
  _key(t) { return t.id + '|' + t.src; }

  async init() {
    this.playlist = await this.store.load();
    this.store.onChange((pl) => this._onPlaylist(pl));
    return this.playlist;
  }

  _onPlaylist(pl) {
    const old = this.track;
    this.playlist = pl;
    if (!old) return;
    const t = pl.tracks.find(x => x.id === old.id);
    if (!t) { this.next(); return; }
    this.track = t;
    if (t.src !== old.src || t.start !== old.start) {
      // 正在放的歌音频被删了：有别的真歌就换过去，别退成占位节拍
      if (!t.src && this._hasAnyAudio()) this.next();
      else this.play(t.id, { force: true, fade: 1.2 });
    } else this.onNowPlaying(t, this.decks.find(d => d === this.cur)?.kind);
  }

  byCue(cue) { return this.playlist.tracks.find(t => t.cue === cue) || null; }
  // 切到某个场景绑定的歌。那首还没上传音频、而歌单里有别的真歌时：正在放真歌就不打断，没在放就从歌单里挑一首有音频的
  cue(cue, opts) {
    const t = this.byCue(cue);
    if (!t) return false;
    if (!t.src && this._hasAnyAudio()) { if (!this._isSong(this.cur)) this.next(0); return true; }
    this.play(t.id, opts);
    return true;
  }

  // resume: 从上次离开的位置接着放（自由模式区域切歌用）；否则从起播秒数开始
  async play(id, { fade = FADE, force = false, resume = false } = {}) {
    const t = this.playlist.tracks.find(x => x.id === id);
    if (!t) return;
    if (!force && this.track?.id === id && this.cur) return;
    const token = ++this._token;
    const url = await this.store.resolve(t).catch(() => null);
    if (token !== this._token) return;   // 期间又切了歌
    const d = this.decks.find(x => x !== this.cur);
    this._stop(d);
    d.track = t; d.fade = fade;
    const vol = t.volume ?? 1;
    const from = resume ? Math.max(t.start, this.resumeAt.get(this._key(t)) || 0) : t.start;
    if (url) {
      const sameOrigin = url.startsWith('blob:') || !/^https?:/i.test(url) || url.startsWith(location.origin);
      if (sameOrigin) {
        if (!d.el) {
          d.el = new Audio(); d.el.preload = 'auto';
          d.node = this.ctx.createMediaElementSource(d.el); d.node.connect(d.gain);
          d.el.addEventListener('ended', () => { if (this.cur === d && d.kind === 'media') this.next(); });
        }
        this._startEl(d, d.el, url, t, 'media', from);
      } else {
        // 外链：不经 WebAudio（对方没开 CORS 也能播），音量手动控制
        d.direct = new Audio();
        d.direct.addEventListener('ended', () => { if (this.cur === d) this.next(); });
        this._startEl(d, d.direct, url, t, 'link', from);
      }
    } else {
      d.beat = new DrillBeat(this.ctx, d.gain, t.id);
      d.beat.start();
      d.kind = 'beat';
      d.endAt = this.ctx.currentTime + 95;   // 占位节拍 ~95 秒后轮到下一首
    }
    d.vol = vol;
    if (this.cur) this.cur.target = 0;
    d.target = 1;
    this.cur = d; this.track = t;
    this.onNowPlaying(t, d.kind);
  }

  _startEl(d, el, url, t, kind, from = t.start) {
    d.kind = kind;
    el.src = url;
    const seek = () => {
      // 接着放时如果离结尾不到 8 秒，就从起播秒数重新开始
      const at = from > t.start && from > el.duration - 8 ? t.start : from;
      if (at > 0) try { el.currentTime = at; } catch (_) { /* 不可寻址 */ }
    };
    if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
    el.play().catch(() => { /* 等用户手势后 resume() 重试 */ });
    el.onerror = () => {
      if (this.cur !== d) return;
      // 音频加载失败：退回占位节拍，并提示
      console.warn('[music] 音频加载失败，改用占位节拍：', t.title);
      d.kind = 'beat'; d.beat = new DrillBeat(this.ctx, d.gain, t.id); d.beat.start(); d.endAt = this.ctx.currentTime + 95;
      this.onNowPlaying(t, 'error');
    };
  }

  _stop(d) {
    const e = d.kind === 'media' ? d.el : d.kind === 'link' ? d.direct : null;
    if (e && d.track && e.currentTime > 0) this.resumeAt.set(this._key(d.track), e.currentTime);
    if (d.beat) { d.beat.stop(); d.beat = null; }
    if (d.el) { d.el.pause(); d.el.onerror = null; }
    if (d.direct) { d.direct.pause(); d.direct.src = ''; d.direct = null; }
    d.kind = null; d.level = 0; d.target = 0; d.gain.gain.value = 0;
  }

  // 下一首（dir=-1 上一首；dir=0 从当前这首开始找）。歌单里有传了音频的歌时跳过没音频的
  next(dir = 1) {
    const ts = this.playlist.tracks, n = ts.length;
    if (!n) return;
    const any = this._hasAnyAudio();
    const i = Math.max(0, ts.findIndex(t => t.id === this.track?.id));
    const step = dir < 0 ? -1 : 1;
    for (let k = dir === 0 ? 0 : 1; k <= n; k++) {
      const t = ts[(((i + step * k) % n) + n) % n];
      // force：只有一首真歌时，放完 / 按 N 也要能重新开始
      if (!any || t.src) { this.play(t.id, { fade: 1.6, force: dir !== 0 }); return; }
    }
  }

  // 用户手势后调用：浏览器自动播放策略
  resume() { for (const d of this.decks) { if (d.kind === 'media' && d.el?.paused && d.target > 0) d.el.play().catch(() => {}); if (d.kind === 'link' && d.direct?.paused && d.target > 0) d.direct.play().catch(() => {}); } }
  setEnabled(on) { this.enabled = on; }
  boost(v = 1) { this.intensity = Math.min(1, this.intensity + 0.35 * v); }

  // ------------------------------------------------------------ 场景提示 --
  startTour(cues) { this.tourCues = cues.slice().sort((a, b) => a.at - b.at); this.tourIdx = 0; this.zone = null; }
  tourTime(s) {
    while (this.tourIdx < this.tourCues.length && s >= this.tourCues[this.tourIdx].at) {
      this.cue(this.tourCues[this.tourIdx].cue);
      this.tourIdx++;
    }
  }
  // 自由探索：在一个区域停留 1.2 秒后切到该区域绑定的歌；从街道走进室内 → “进门”那首
  setZone(z) { if (z !== this.pendingZone) { this.pendingZone = z; this.zoneHold = 0; } }

  update(dt) {
    // 区域切歌
    if (this.pendingZone && this.pendingZone !== this.zone) {
      this.zoneHold += dt;
      if (this.zoneHold > 1.2) {
        const from = this.zone; this.zone = this.pendingZone;
        if (from === 'street' && this.zone !== 'street' && this.byCue('entrance')) this.cue('entrance', { resume: true });
        else if (this.byCue(this.zone)) this.cue(this.zone, { resume: true });
      }
    }
    // 闷音（隔墙 / 在街上听里面）
    const f = 18000 * (1 - this.muffle) + 480 * this.muffle;
    this.filter.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.25);
    this.intensity = Math.max(0, this.intensity - dt * 0.05);
    // 交叉淡入淡出
    for (const d of this.decks) {
      if (!d.kind) continue;
      const rate = dt / Math.max(0.2, d.fade || FADE);
      d.level += Math.sign(d.target - d.level) * Math.min(Math.abs(d.target - d.level), rate);
      const v = d.level * (d.vol ?? 1);
      if (d.kind === 'link' && d.direct) d.direct.volume = Math.min(1, v * (this.enabled ? this.volume : 0) * (1 - this.muffle * 0.6));
      else d.gain.gain.value = v;
      if (d.level <= 0 && d.target === 0 && d !== this.cur) this._stop(d);
      if (d === this.cur && d.kind === 'beat' && this.ctx.currentTime > d.endAt) this.next();
    }
  }
}
