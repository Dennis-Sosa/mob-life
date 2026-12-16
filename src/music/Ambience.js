// 环境声床：全部用噪声实时合成（不加载任何音频文件），跟着画面换：
//   雨 · 风（雪 / 山 / 沙漠）· 篝火噼啪 · 夏夜虫鸣（萤火 / 星空）· 水下 · 海浪 · 城市低鸣 · 默认的房间底噪
// 选择依据：导演指令里的粒子类型 + 标题 / 旁白 / 英文关键词。
// API：new Ambience(ctx, out) · set(direction) 交叉淡换（null = 全部淡出）· setEnabled(on) · setVolume(v) · stop()
const XFADE = 2.5;

export function pickBeds(d = {}) {
  const text = [d.title, d.caption, ...(d.keywords || [])].join(' ').toLowerCase();
  const has = (re) => re.test(text);
  const w = {};
  const up = (k, v) => { w[k] = Math.max(w[k] || 0, v); };
  switch (d.particles) {
    case 'rain': up('rain', 1); break;
    case 'snow': up('wind', 0.6); break;
    case 'embers': up('fire', 0.8); break;
    case 'fireflies': up('night', 0.85); break;
    case 'stars': up('night', 0.5); up('wind', 0.2); break;
    case 'bubbles': up('underwater', 1); break;
    default: break;
  }
  if (has(/rain|storm|drizzle|monsoon|雨|暴风/)) up('rain', 0.9);
  if (has(/\bsea\b|ocean|beach|wave|shore|coast|surf|tide|海|浪|沙滩|潮/)) up('waves', 0.9);
  if (has(/wind|mountain|desert|cliff|snow|blizzard|peak|tundra|风|山|沙漠|雪|峰/)) up('wind', 0.55);
  if (has(/fire|campfire|candle|hearth|flame|lava|火|篝火|烛|炉/)) up('fire', 0.6);
  if (has(/forest|night|field|meadow|cricket|summer|森林|夜|田野|草地|夏/)) up('night', 0.45);
  if (has(/underwater|deep sea|coral|abyss|水下|海底|深海/)) { up('underwater', 1); delete w.waves; }
  if (has(/city|street|traffic|neon|cyber|downtown|metro|城市|街|霓虹|赛博|都市/)) up('city', 0.6);
  // 只留最响的三层，避免糊成一片
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const out = Object.fromEntries(top);
  if (!top.length) out.room = 0.6;
  return out;
}

export class Ambience {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.volume = 0.5; this.enabled = true;
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(out);
    this.beds = new Map();
    this.white = this._noise('white');
    this.brown = this._noise('brown');
  }

  _noise(kind) {
    const c = this.ctx, n = c.sampleRate * 4, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
      // 首尾交叉淡化，循环无接缝
      const f = Math.floor(c.sampleRate * 0.05);
      for (let i = 0; i < f; i++) { const a = i / f; d[n - f + i] = d[n - f + i] * (1 - a) + d[i] * a; }
    }
    return b;
  }

  set(direction) {
    const want = direction ? pickBeds(direction) : {};   // null = 全部淡出
    const t = this.ctx.currentTime;
    for (const [name, lvl] of Object.entries(want)) {
      let bed = this.beds.get(name);
      if (!bed) { bed = this._make(name); if (!bed) continue; this.beds.set(name, bed); }
      clearTimeout(bed.kill);
      bed.gain.gain.cancelScheduledValues(t);
      bed.gain.gain.setTargetAtTime(lvl, t, XFADE / 3);
    }
    for (const [name, bed] of this.beds) {
      if (want[name]) continue;
      bed.gain.gain.cancelScheduledValues(t);
      bed.gain.gain.setTargetAtTime(0, t, XFADE / 3);
      clearTimeout(bed.kill);
      bed.kill = setTimeout(() => { bed.stop(); this.beds.delete(name); }, XFADE * 1000 * 2);
    }
    this._applyVolume();
    return want;
  }
  setEnabled(on) { this.enabled = !!on; this._applyVolume(); }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, Number(v) || 0)); this._applyVolume(); }
  _applyVolume() { this.out.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.4); }
  stop() { for (const b of this.beds.values()) b.stop(); this.beds.clear(); }

  // ------------------------------------------------------------ 声床 ----
  _src(buf, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.start(this.ctx.currentTime, Math.random() * 3); return s;
  }
  _filter(type, freq, q = 0.7) { const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
  _g(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _lfo(freq, depth, param, type = 'sine') {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this._g(depth); o.connect(g); g.connect(param); o.start(); return o;
  }
  _chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
  _pan(v) { const p = this.ctx.createStereoPanner(); p.pan.value = v; return p; }

  _make(name) {
    const c = this.ctx;
    const gain = this._g(0); gain.connect(this.out);
    const nodes = [], timers = [];   // nodes：需要 stop() 的源（噪声循环 / LFO / 振荡器）
    const src = (buf, rate) => { const s = this._src(buf, rate); nodes.push(s); return s; };
    const every = (ms, fn) => timers.push(setInterval(fn, ms));
    switch (name) {
      case 'rain': {
        this._chain(src(this.white), this._filter('highpass', 600), this._filter('lowpass', 6500), this._g(0.16), gain);
        this._chain(src(this.brown, 0.8), this._filter('lowpass', 420), this._g(0.35), gain);
        // 近处雨滴
        every(70, () => { if (Math.random() < 0.55) this._tick(gain, 1800 + Math.random() * 4200, 0.02 + Math.random() * 0.05, 0.012 + Math.random() * 0.02, Math.random() * 1.6 - 0.8); });
        break;
      }
      case 'wind': {
        const bp = this._filter('bandpass', 520, 0.6);
        const g = this._g(0.55);
        this._chain(src(this.brown), bp, g, gain);
        nodes.push(this._lfo(0.07, 260, bp.frequency), this._lfo(0.045, 0.3, g.gain), this._lfo(0.11, 0.12, g.gain));
        const wh = this._filter('bandpass', 1300, 9);
        this._chain(src(this.white), wh, this._g(0.035), gain);
        nodes.push(this._lfo(0.09, 450, wh.frequency));
        break;
      }
      case 'fire': {
        const g = this._g(0.5);
        this._chain(src(this.brown, 0.7), this._filter('lowpass', 320), g, gain);
        nodes.push(this._lfo(0.6, 0.15, g.gain), this._lfo(1.7, 0.08, g.gain));
        every(55, () => { if (Math.random() < 0.35) this._tick(gain, 2500 + Math.random() * 5000, 0.05 + Math.random() * 0.22 * Math.random(), 0.004 + Math.random() * 0.01, Math.random() * 0.8 - 0.4, 'highpass'); });
        break;
      }
      case 'night': {
        this._chain(src(this.brown), this._filter('lowpass', 700), this._g(0.12), gain);
        for (const [f, rate, pan] of [[4300, 900, -0.5], [4750, 1300, 0.45], [3900, 1700, 0.1]]) {
          every(rate + Math.random() * 300, () => { if (Math.random() < 0.8) this._chirp(gain, f, pan); });
        }
        break;
      }
      case 'underwater': {
        const lp = this._filter('lowpass', 170, 1.6);
        this._chain(src(this.brown, 0.6), lp, this._g(0.9), gain);
        nodes.push(this._lfo(0.06, 60, lp.frequency));
        every(140, () => { if (Math.random() < 0.3) this._bubble(gain); });
        break;
      }
      case 'waves': {
        const lp = this._filter('lowpass', 900, 0.5);
        const g = this._g(0);
        this._chain(src(this.white, 0.9), lp, g, gain);
        const bias = c.createConstantSource(); bias.offset.value = 0.16; bias.connect(g.gain); bias.start(); nodes.push(bias);
        nodes.push(this._lfo(0.11, 0.1, g.gain), this._lfo(0.073, 0.05, g.gain), this._lfo(0.11, 520, lp.frequency));
        this._chain(src(this.brown), this._filter('lowpass', 200), this._g(0.3), gain);
        break;
      }
      case 'city': {
        this._chain(src(this.brown, 0.6), this._filter('lowpass', 160), this._g(0.6), gain);
        const hum = c.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 98; hum.start(); nodes.push(hum);
        this._chain(hum, this._filter('lowpass', 240), this._g(0.012), gain);
        every(2600, () => { if (Math.random() < 0.4) this._pass(gain); });
        break;
      }
      default: { // room
        this._chain(src(this.brown), this._filter('lowpass', 260), this._g(0.25), gain);
        this._chain(src(this.white), this._filter('lowpass', 2800), this._g(0.008), gain);
      }
    }
    return {
      gain, kill: 0,
      stop: () => {
        for (const t of timers) clearInterval(t);
        for (const n of nodes) { try { n.stop?.(); } catch (_) { /* 已停 */ } try { n.disconnect(); } catch (_) { /* 已断开 */ } }
        try { gain.disconnect(); } catch (_) { /* 已断开 */ }
      },
    };
  }

  // 短噪声粒（雨滴 / 火星爆裂）
  _tick(dest, freq, vel, dur, pan, type = 'bandpass') {
    const c = this.ctx, t = c.currentTime + Math.random() * 0.05;
    const s = c.createBufferSource(); s.buffer = this.white;
    const f = this._filter(type, freq, type === 'bandpass' ? 2.5 : 0.7);
    const g = c.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    this._chain(s, f, g, this._pan(pan), dest);
    s.start(t, Math.random() * 3); s.stop(t + dur + 0.02);
  }
  // 蟋蟀：3~4 个短促的高频脉冲
  _chirp(dest, freq, pan) {
    const c = this.ctx, t0 = c.currentTime + Math.random() * 0.2;
    const g = c.createGain(); g.gain.value = 0;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq + Math.random() * 60;
    this._chain(o, g, this._pan(pan), dest);
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.048;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.03, t + 0.006); g.gain.linearRampToValueAtTime(0, t + 0.028);
    }
    o.start(t0); o.stop(t0 + n * 0.048 + 0.05);
  }
  // 气泡：快速上滑的正弦
  _bubble(dest) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine';
    const f0 = 250 + Math.random() * 400, d = 0.05 + Math.random() * 0.08;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 3, t + d);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    this._chain(o, g, this._pan(Math.random() * 1.4 - 0.7), dest);
    o.start(t); o.stop(t + d + 0.02);
  }
  // 远处驶过的车：带通噪声扫频 + 声像从一侧移到另一侧
  _pass(dest) {
    const c = this.ctx, t = c.currentTime, dur = 3 + Math.random() * 2, dir = Math.random() < 0.5 ? -1 : 1;
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true;
    const f = this._filter('bandpass', 300, 0.8);
    f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(520, t + dur / 2); f.frequency.linearRampToValueAtTime(240, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + dur / 2); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const p = this._pan(-0.8 * dir); p.pan.linearRampToValueAtTime(0.8 * dir, t + dur);
    this._chain(s, f, g, p, dest);
    s.start(t, Math.random() * 3); s.stop(t + dur + 0.1);
  }
}
