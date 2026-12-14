// 程序化 BGM：D 和声小调的"黑帮探戈 × 电子"——曼陀林颤音旋律 + 弦乐断奏 + 铜管重音 + 四踩底鼓 + 侧链抽吸
// 全部用 WebAudio 实时合成，零音频文件。想换成自己的音乐见 CONFIG.audio.customTrackUrl
import { CONFIG } from '../config.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 和弦进行（每小节一个）：Dm – B♭ – Gm – A（经典西西里式小调走向）
const CHORDS = [
  { root: 38, notes: [62, 65, 69] },      // Dm
  { root: 34, notes: [62, 65, 70] },      // B♭
  { root: 43, notes: [62, 67, 70] },      // Gm
  { root: 45, notes: [61, 64, 69] },      // A
];
// 曼陀林主旋律：每小节 8 个八分音符位置，[midi, 长度(八分音符)]
const MELODY = [
  [[74, 2], [77, 1], [76, 1], [74, 1], [73, 1], [74, 2]],
  [[77, 2], [79, 1], [77, 1], [76, 1], [74, 1], [76, 2]],
  [[74, 2], [70, 1], [74, 1], [79, 2], [77, 1], [76, 1]],
  [[76, 1], [77, 1], [76, 1], [74, 1], [73, 3], [69, 1]],
];
const MELODY_B = [
  [[81, 3], [79, 1], [77, 1], [76, 1], [77, 2]],
  [[82, 2], [81, 1], [79, 1], [77, 2], [74, 2]],
  [[79, 1], [81, 1], [82, 2], [81, 1], [79, 1], [77, 2]],
  [[76, 2], [73, 2], [76, 1], [79, 1], [81, 2]],
];
// 贝斯 16 分音符型：相对根音的半音偏移，null 为休止
const BASS = [0, null, 12, 0, null, 0, 12, null, 0, null, 12, 0, 7, null, 12, 0];

export class Music {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    const c = ctx;
    this.bus = c.createGain(); this.bus.gain.value = 1;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 18000; this.filter.Q.value = 0.7;
    this.duck = c.createGain();
    this.drums = c.createGain(); this.drums.gain.value = 0.9;
    this.inst = c.createGain(); this.inst.gain.value = 0.8;
    this.inst.connect(this.duck); this.duck.connect(this.filter);
    this.drums.connect(this.filter);
    this.filter.connect(this.bus); this.bus.connect(out);
    // 混响
    this.verb = c.createConvolver(); this.verb.buffer = this._impulse(2.8, 2.4);
    this.verbSend = c.createGain(); this.verbSend.gain.value = 0.35;
    this.verbSend.connect(this.verb); this.verb.connect(this.filter);
    // 噪声
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;

    this.bpm = CONFIG.audio.bpm;
    this.step16 = 60 / this.bpm / 4;
    this.playing = false;
    this.intensity = 0;     // 事件推高的"上头"程度 0..1
    this.muffle = 0;        // 隔墙闷音 0..1
    this.custom = null;
  }

  _impulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec;
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.bar = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 25);
  }
  stop() { this.playing = false; clearInterval(this.timer); }

  boost(v = 1) { this.intensity = Math.min(1, this.intensity + 0.35 * v); }

  update(dt) {
    this.intensity = Math.max(0, this.intensity - dt * 0.05);
    const base = 18000 * (1 - this.muffle) + 420 * this.muffle;
    const f = this.filter.frequency;
    f.setTargetAtTime(this._sectionCut ? Math.min(base, this._sectionCut) : base, this.ctx.currentTime, 0.4);
  }

  // ------------------------------------------------------------ 调度 -----
  _schedule() {
    const c = this.ctx;
    while (this.nextTime < c.currentTime + 0.15) {
      this._playStep(this.step, this.nextTime);
      this.nextTime += this.step16 * (this.step % 2 === 1 ? 0.94 : 1.06) * 1; // 轻微摇摆
      this.step++;
      if (this.step % 16 === 0) this.bar++;
    }
  }

  _section(bar) {
    // 第一遍：前奏 8 小节；之后在 build(8) + drop(16) 之间循环
    if (bar < 8) return { name: 'intro', i: bar };
    const b = (bar - 8) % 24;
    return b < 8 ? { name: 'build', i: b } : { name: 'drop', i: b - 8 };
  }

  _playStep(step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sec = this._section(bar);
    const chord = CHORDS[bar % 4];
    const hot = this.intensity;

    // 前奏渐渐打开滤波
    if (sec.name === 'intro') this._sectionCut = 900 + sec.i * 500;
    else if (sec.name === 'build') this._sectionCut = 3500 + sec.i * 1600 + hot * 4000;
    else this._sectionCut = null;

    // ---------- 鼓
    if (sec.name === 'intro') {
      if ((s === 0 || s === 3) && sec.i >= 2) this.kick(t, 0.55); // 心跳
      if (sec.i >= 4 && s % 4 === 2) this.hat(t, 0.12, false);
    } else {
      if (s % 4 === 0) this.kick(t, 1);
      if (sec.name === 'drop' && (s === 4 || s === 12)) this.clap(t);
      if (sec.name === 'build' && sec.i >= 6) {
        // 军鼓滚奏推高
        const dens = sec.i === 7 ? 1 : 2;
        if (s % dens === 0) this.snare(t, 0.25 + (s / 16) * 0.5);
      }
      const hatVel = s % 4 === 2 ? 0.32 : (s % 2 ? 0.12 : 0.18);
      if (sec.name === 'drop' || sec.i >= 2) this.hat(t, hatVel + hot * 0.1, s % 4 === 2 && sec.name === 'drop');
      if (sec.name === 'drop' && (s === 7 || s === 15) && Math.random() < 0.5 + hot * 0.5) this.hat(t + this.step16 * 0.5, 0.1, false);
      if (sec.name === 'drop' && s === 14 && sec.i % 4 === 3) this.tom(t, 1);
    }

    // ---------- 贝斯
    if (sec.name !== 'intro' || sec.i >= 6) {
      const off = BASS[s];
      if (off !== null) this.bass(t, chord.root + off, this.step16 * 0.9, sec.name === 'intro' ? 0.5 : 1);
    }

    // ---------- 铺底 pad（每小节）
    if (s === 0) this.pad(t, chord.notes, this.step16 * 16, sec.name === 'drop' ? 0.12 : 0.18);

    // ---------- 曼陀林旋律（八分音符网格）
    if (s % 2 === 0) {
      const pos8 = s / 2;
      const useB = sec.name === 'drop' && sec.i >= 8;
      const mel = (useB ? MELODY_B : MELODY)[bar % 4];
      let acc = 0;
      for (const [note, len] of mel) {
        if (acc === pos8 && (sec.name !== 'build' || sec.i >= 4)) {
          this.mandolin(t, note - (sec.name === 'intro' ? 12 : 0), len * this.step16 * 2, sec.name === 'drop' ? 0.2 : 0.16);
        }
        acc += len;
      }
    }

    // ---------- 弦乐断奏
    if (sec.name !== 'intro' && s % 2 === 1 && (sec.name === 'drop' || sec.i >= 2)) {
      this.stab(t, chord.notes.map(n => n - 12), 0.07 + hot * 0.04);
    }

    // ---------- 铜管重音
    if (sec.name === 'drop') {
      if (s === 0 && bar % 2 === 0) this.brass(t, chord.notes, this.step16 * 3, 0.22);
      if (bar % 4 === 3 && (s === 10 || s === 12 || s === 14)) this.brass(t, chord.notes.map(n => n + (s === 14 ? 2 : 0)), this.step16 * 1.5, 0.18);
    }

    // ---------- 过渡
    if (sec.name === 'build' && sec.i === 6 && s === 0) this.riser(t, this.step16 * 32);
    if (sec.name === 'drop' && sec.i === 0 && s === 0) this.impact(t);
    if (sec.name === 'intro' && sec.i === 7 && s === 8) this.riser(t, this.step16 * 8);
  }

  // ------------------------------------------------------------ 音色 -----
  _env(g, t, a, peak, d, sustain = 0) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }

  kick(t, vel = 1) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    this._env(g, t, 0.002, 1.1 * vel, 0.42);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 0.5);
    // 侧链压缩
    const dg = this.duck.gain;
    dg.cancelScheduledValues(t);
    dg.setValueAtTime(0.28, t);
    dg.linearRampToValueAtTime(1, t + 0.24);
  }

  _noise(t, dur, type, freq, q, vel, decay, dest = this.drums) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    this._env(g, t, 0.001, vel, decay);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur);
    return g;
  }

  hat(t, vel, open) { this._noise(t, open ? 0.3 : 0.06, 'highpass', 8000, 0.8, vel, open ? 0.25 : 0.04); }
  clap(t) {
    for (let i = 0; i < 3; i++) this._noise(t + i * 0.011, 0.2, 'bandpass', 1500, 1.2, 0.55, 0.12);
    const g = this._noise(t + 0.03, 0.4, 'bandpass', 1800, 0.8, 0.25, 0.3);
    g.connect(this.verbSend);
  }
  snare(t, vel) {
    this._noise(t, 0.15, 'bandpass', 2200, 0.9, vel, 0.1);
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = 190;
    this._env(g, t, 0.001, vel * 0.5, 0.08);
    o.connect(g); g.connect(this.drums); o.start(t); o.stop(t + 0.12);
  }
  tom(t, vel) {
    const c = this.ctx;
    [0, 0.06, 0.12].forEach((dt, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(140 - i * 25, t + dt); o.frequency.exponentialRampToValueAtTime(60, t + dt + 0.25);
      this._env(g, t + dt, 0.002, 0.5 * vel, 0.3);
      o.connect(g); g.connect(this.drums); g.connect(this.verbSend); o.start(t + dt); o.stop(t + dt + 0.35);
    });
  }

  bass(t, midi, dur, vel = 1) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(1400 + this.intensity * 1500, t);
    f.frequency.exponentialRampToValueAtTime(220, t + dur);
    const g = c.createGain();
    this._env(g, t, 0.004, 0.32 * vel, dur);
    for (const det of [-8, 8]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
    const sub = c.createOscillator(); sub.type = 'sine'; sub.frequency.value = mtof(midi - 12);
    const sg = c.createGain(); this._env(sg, t, 0.004, 0.35 * vel, dur);
    sub.connect(sg); sg.connect(this.inst); sub.start(t); sub.stop(t + dur + 0.05);
    f.connect(g); g.connect(this.inst);
  }

  pad(t, notes, dur, vel) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100; f.Q.value = 0.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.6);
    g.gain.setValueAtTime(vel, t + dur - 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.4);
    for (const n of notes) for (const det of [-12, 0, 12]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n - 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.5);
    }
    f.connect(g); g.connect(this.inst); g.connect(this.verbSend);
  }

  mandolin(t, midi, dur, vel) {
    // 颤音拨弦：在音符时长内以 32 分音符反复拨奏
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.7;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) pan.pan.value = 0.18;
    const out = c.createGain(); out.gain.value = 1;
    f.connect(out); if (pan) { out.connect(pan); pan.connect(this.inst); pan.connect(this.verbSend); } else { out.connect(this.inst); }
    const rate = this.step16 / 2;
    const n = Math.max(1, Math.floor(dur / rate));
    for (let i = 0; i < n; i++) {
      const tt = t + i * rate;
      const g = c.createGain();
      this._env(g, tt, 0.002, vel * (i % 2 ? 0.7 : 1), rate * 1.6);
      for (const [type, mult, det] of [['sawtooth', 1, 4], ['triangle', 2, -4]]) {
        const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(midi) * mult; o.detune.value = det;
        o.connect(g); o.start(tt); o.stop(tt + rate * 2);
      }
      g.connect(f);
    }
  }

  stab(t, notes, vel) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.12);
    const g = c.createGain(); this._env(g, t, 0.003, vel, 0.11);
    for (const n of notes) for (const det of [-10, 10]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n + 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + 0.18);
    }
    f.connect(g); g.connect(this.inst);
  }

  brass(t, notes, dur, vel) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(3200, t + 0.06); f.frequency.exponentialRampToValueAtTime(1100, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.03);
    g.gain.setValueAtTime(vel * 0.8, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
    for (const n of [...notes, notes[0] - 12]) for (const [type, det] of [['sawtooth', -7], ['sawtooth', 7], ['square', 0]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(n - 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.15);
    }
    f.connect(g); g.connect(this.inst); g.connect(this.verbSend);
  }

  riser(t, dur) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    s.connect(f); f.connect(g); g.connect(this.drums); g.connect(this.verbSend);
    s.start(t); s.stop(t + dur + 0.1);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.06, t + dur); og.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    o.connect(og); og.connect(this.inst); o.start(t); o.stop(t + dur + 0.1);
  }

  impact(t) {
    const c = this.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    const g = c.createGain(); this._env(g, t, 0.003, 0.9, 1.4);
    o.connect(g); g.connect(this.drums); g.connect(this.verbSend); o.start(t); o.stop(t + 1.5);
    const ng = this._noise(t, 1.2, 'lowpass', 1800, 0.5, 0.5, 1.0);
    ng.connect(this.verbSend);
  }

  // ------------------------------------------------------------ 自定义曲目 --
  playCustom(url) {
    this.stop();
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.loop = true;
      this.audioEl.crossOrigin = 'anonymous';
      const src = this.ctx.createMediaElementSource(this.audioEl);
      src.connect(this.filter);
    }
    this.audioEl.src = url;
    this.custom = url;
    return this.audioEl.play();
  }
}
