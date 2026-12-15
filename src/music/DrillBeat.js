// 占位节拍：曲目还没上传音频时，用 WebAudio 实时合成一段 drill 风格的伴奏
// （滑音 808、三连音踩镲、半拍军鼓、阴郁小调钟琴）。每首歌按 id 生成不同的调性 / 速度 / 旋律，
// 上传真实音频后自动替换，不需要改代码。
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function seeded(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

// 和声小调 / 弗里几亚：drill 常用的阴暗音阶
const SCALES = [[0, 2, 3, 5, 7, 8, 11], [0, 1, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 8, 10]];

export class DrillBeat {
  constructor(ctx, out, seedKey = 'x') {
    this.ctx = ctx;
    const r = seeded(seedKey);
    this.bpm = 138 + Math.floor(r() * 8);
    this.root = 41 + Math.floor(r() * 7);          // F2 ~ B2
    this.scale = SCALES[Math.floor(r() * SCALES.length)];
    this.voice = ['bell', 'piano', 'choir'][Math.floor(r() * 3)];
    // 4 小节的 808 根音走向（音阶度数）
    const prog = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 5, 6, 4], [0, 0, 5, 3]][Math.floor(r() * 4)];
    this.prog = prog;
    // 2 小节旋律（16 分音符格子，null = 休止）
    this.mel = Array.from({ length: 32 }, (_, i) => (i % 3 === 0 || r() < 0.18) && r() < 0.75 ? Math.floor(r() * 7) + (r() < 0.25 ? 7 : 0) : null);
    this.kickPat = [[0, 10], [0, 7, 10], [0, 11], [0, 6, 10, 13]][Math.floor(r() * 4)];
    this.step = 60 / this.bpm / 4;

    const c = ctx;
    this.out = c.createGain(); this.out.gain.value = 0.9; this.out.connect(out);
    this.drive = c.createWaveShaper(); this.drive.curve = this._curve(2.2);
    this.bassBus = c.createGain(); this.bassBus.gain.value = 0.55; this.bassBus.connect(this.drive); this.drive.connect(this.out);
    this.verb = c.createConvolver(); this.verb.buffer = this._impulse(2.6, 2.2);
    this.verbSend = c.createGain(); this.verbSend.gain.value = 0.5; this.verbSend.connect(this.verb); this.verb.connect(this.out);
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.n = 0; this.next = 0; this.timer = null; this.lastBass = null;
    this.intensity = 0;
  }

  start() {
    this.next = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this._tick(), 25);
  }
  stop() { clearInterval(this.timer); this.timer = null; try { this.out.disconnect(); } catch (_) { /* 已断开 */ } }

  _tick() {
    const c = this.ctx;
    while (this.next < c.currentTime + 0.15) { this._play(this.n, this.next); this.n++; this.next += this.step; }
  }

  _deg(d, oct = 0) { const s = this.scale; return this.root + s[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct); }

  _play(n, t) {
    const s = n % 16, bar = Math.floor(n / 16), phrase = bar % 4;
    const intro = bar < 2;
    // 808：按小节根音，带滑音
    if (this.kickPat.includes(s) && !(intro && bar === 0)) {
      const midi = this._deg(this.prog[phrase]) - 12 + (s === this.kickPat[this.kickPat.length - 1] && phrase === 3 ? 7 : 0);
      this.b808(t, midi, s === 0 ? this.step * 6 : this.step * 3);
    }
    if (!intro) {
      // 军鼓 / 拍手：半拍感（第 3 拍），偶尔加装饰音
      if (s === 8) { this.snare(t, 0.9); }
      if ((s === 15 && phrase % 2 === 1) || (s === 14 && phrase === 3)) this.snare(t, 0.35);
      // 踩镲：八分音符为主，随机三连音滚奏
      if (s % 2 === 0) {
        if ((s === 6 || s === 14) && (bar + s) % 3 === 0) { for (let k = 0; k < 3; k++) this.hat(t + k * this.step * 2 / 3, 0.22); }
        else this.hat(t, s % 4 === 0 ? 0.28 : 0.18);
      }
      if (s === 3 && phrase === 2) this.hat(t, 0.12);
    }
    // 旋律（2 小节循环），前奏只有旋律 + 垫音
    const m = this.mel[n % 32];
    if (m != null) this.lead(t, this._deg(m, 2), this.step * 3);
    if (s === 0) this.pad(t, [this._deg(this.prog[phrase], 1), this._deg(this.prog[phrase] + 2, 1), this._deg(this.prog[phrase] + 4, 1)], this.step * 16);
  }

  _env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  b808(t, midi, dur) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    const f = mtof(midi);
    // 起音“咚”一下 + 从上一个音滑过来
    o.frequency.setValueAtTime(this.lastBass && Math.random() < 0.35 ? this.lastBass : f * 2.2, t);
    o.frequency.exponentialRampToValueAtTime(f, t + (this.lastBass ? 0.09 : 0.03));
    this.lastBass = f;
    this._env(g, t, 0.004, 1.0, dur + 0.25);
    o.connect(g); g.connect(this.bassBus); o.start(t); o.stop(t + dur + 0.3);
  }
  snare(t, vel) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    const g = c.createGain(); this._env(g, t, 0.002, 0.55 * vel, 0.2);
    s.connect(f); f.connect(g); g.connect(this.out); g.connect(this.verbSend); s.start(t, Math.random() * 0.5); s.stop(t + 0.25);
    const o = c.createOscillator(), og = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    this._env(og, t, 0.002, 0.3 * vel, 0.1); o.connect(og); og.connect(this.out); o.start(t); o.stop(t + 0.12);
  }
  hat(t, vel) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 8500;
    const g = c.createGain(); this._env(g, t, 0.001, vel * 0.5, 0.045);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + 0.06);
  }
  lead(t, midi, dur) {
    const c = this.ctx, g = c.createGain();
    const f = mtof(midi);
    if (this.voice === 'bell') {
      const o = c.createOscillator(), m = c.createOscillator(), mg = c.createGain();
      o.type = 'sine'; m.type = 'sine'; m.frequency.value = f * 3.5; mg.gain.value = f * 1.2;
      m.connect(mg); mg.connect(o.frequency); o.frequency.value = f;
      this._env(g, t, 0.003, 0.15, dur + 0.8);
      o.connect(g); m.start(t); o.start(t); m.stop(t + dur + 0.9); o.stop(t + dur + 0.9);
    } else if (this.voice === 'piano') {
      for (const [mul, v] of [[1, 0.13], [2, 0.04], [0.5, 0.035]]) {
        const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f * mul;
        const og = c.createGain(); this._env(og, t, 0.002, v, dur + 1.2); o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 1.3);
      }
      g.gain.value = 1;
    } else {
      const o = c.createOscillator(), o2 = c.createOscillator(); o.type = 'sawtooth'; o2.type = 'sawtooth';
      o.frequency.value = f; o2.frequency.value = f * 1.006;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      this._env(g, t, 0.08, 0.05, dur + 0.6);
      o.connect(lp); o2.connect(lp); lp.connect(g); o.start(t); o2.start(t); o.stop(t + dur + 0.7); o2.stop(t + dur + 0.7);
    }
    g.connect(this.out); g.connect(this.verbSend);
  }
  pad(t, notes, dur) {
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const m of notes) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (Math.random() - 0.5) * 14;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.05);
    }
    lp.connect(g); g.connect(this.verbSend); g.connect(this.out);
  }

  _curve(k) {
    const n = 1024, a = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = Math.tanh(x * k) / Math.tanh(k); }
    return a;
  }
  _impulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
}
