// 音频总线：BGM + 环境声（雨、人群嘈杂、筹码声）+ 交互音效
import { CONFIG } from '../config.js';
import { MusicDirector } from '../music/Director.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.musicOn = true;
  }

  init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    const A = CONFIG.audio;
    this.master = c.createGain(); this.master.gain.value = A.masterVolume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(c.destination);
    this.musicGain = c.createGain(); this.musicGain.gain.value = A.musicVolume; this.musicGain.connect(this.master);
    this.sfxGain = c.createGain(); this.sfxGain.gain.value = A.sfxVolume; this.sfxGain.connect(this.master);
    this.ambGain = c.createGain(); this.ambGain.gain.value = A.ambienceVolume; this.ambGain.connect(this.master);
    // 曲库驱动的 BGM（歌单 / 音频在后台管理，见 src/music/）
    this.music = new MusicDirector(c, this.musicGain, this.store, { volume: A.musicVolume });
    this.music.onNowPlaying = (t, kind) => this.onNowPlaying?.(t, kind);
    this.musicReady = this.music.init().catch((e) => { console.warn('[music] 歌单加载失败', e); });
    const nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this._ambience();
    this.ready = true;
  }

  resume() { if (!this.ctx) return; if (this.ctx.state === 'suspended') this.ctx.resume(); this.music?.resume(); }

  // 开始放歌：优先某个场景绑定的歌，否则从歌单第一首开始
  startMusic(cue) {
    if (!this.ready) return;
    this.musicReady.then(() => { if (!this.music.track && !(cue && this.music.cue(cue))) this.music.next(0); });
  }
  toggleMusic() {
    if (!this.ready) return false;
    this.musicOn = !this.musicOn;
    this.music.setEnabled(this.musicOn);
    this.musicGain.gain.setTargetAtTime(this.musicOn ? CONFIG.audio.musicVolume : 0, this.ctx.currentTime, 0.2);
    return this.musicOn;
  }
  _ambience() {
    const c = this.ctx;
    // 雨
    const rain = c.createBufferSource(); rain.buffer = this.noise; rain.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 2600;
    const rf2 = c.createBiquadFilter(); rf2.type = 'highpass'; rf2.frequency.value = 400;
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
    rain.connect(rf); rf.connect(rf2); rf2.connect(this.rainGain); this.rainGain.connect(this.ambGain); rain.start();
    // 人群嘈杂
    const crowd = c.createBufferSource(); crowd.buffer = this.noise; crowd.loop = true; crowd.playbackRate.value = 0.7;
    const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 650; cf.Q.value = 0.9;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.31;
    const lfoG = c.createGain(); lfoG.gain.value = 180; lfo.connect(lfoG); lfoG.connect(cf.frequency); lfo.start();
    this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0;
    crowd.connect(cf); cf.connect(this.crowdGain); this.crowdGain.connect(this.ambGain); crowd.start();
    // 偶发的筹码 / 酒杯声
    this._chipTimer = setInterval(() => {
      if (this.inside > 0.5 && Math.random() < 0.6) this.play(Math.random() < 0.75 ? 'chipsAmb' : 'glassAmb');
    }, 900);
    this.inside = 0;
  }

  // inside: 0 街道 ~ 1 赌场里；muffle: 隔墙（点钞房 / 办公室）
  setLocation(inside, muffle) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.inside = inside;
    this.rainGain.gain.setTargetAtTime((1 - inside) * 0.55 + 0.04, t, 0.5);
    this.crowdGain.gain.setTargetAtTime(inside * (1 - muffle * 0.8) * 0.5, t, 0.5);
    this.music.muffle = Math.max(muffle, (1 - inside) * 0.75);
  }

  update(dt) { if (this.ready) this.music.update(dt); }

  // ------------------------------------------------------------ 音效 -----
  _tone(type, f0, f1, t, dur, vel, dest = this.sfxGain) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  _click(t, freq, vel, dur = 0.03, q = 2) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start(t, Math.random() * 2); s.stop(t + dur + 0.01);
  }

  play(name) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.01;
    switch (name) {
      case 'rouletteStart': for (let i = 0; i < 6; i++) this._click(t + i * 0.04, 3000, 0.25, 0.02); this._tone('sine', 300, 120, t, 0.6, 0.05); break;
      case 'rouletteTick': this._click(t, 4200, 0.22, 0.015, 6); break;
      case 'rouletteDrop': for (let i = 0; i < 4; i++) this._click(t + i * (0.07 + i * 0.03), 3600, 0.4 / (i + 1), 0.03, 5); break;
      case 'slotPull': for (let i = 0; i < 8; i++) this._click(t + i * 0.035, 1800 + i * 200, 0.2, 0.02, 4); break;
      case 'slotStop': this._tone('square', 180, 90, t, 0.09, 0.12); this._click(t, 900, 0.3, 0.05); break;
      case 'win': [74, 78, 81, 86].forEach((m, i) => this._tone('triangle', 440 * Math.pow(2, (m - 69) / 12), 440 * Math.pow(2, (m - 69) / 12), t + i * 0.08, 0.5, 0.15)); this.play('chips'); break;
      case 'jackpot':
        for (let i = 0; i < 16; i++) { const m = [86, 90, 93, 98][i % 4]; this._tone('triangle', 440 * Math.pow(2, (m - 69) / 12), 440 * Math.pow(2, (m - 69) / 12), t + i * 0.07, 0.4, 0.12); }
        for (let i = 0; i < 30; i++) this._click(t + 0.2 + Math.random() * 2, 5000 + Math.random() * 3000, 0.15, 0.04, 8);
        break;
      case 'lose': this._tone('sawtooth', 160, 70, t, 0.9, 0.08); this._tone('sawtooth', 151, 66, t, 0.9, 0.06); break;
      case 'chips': for (let i = 0; i < 7; i++) this._click(t + i * 0.035 + Math.random() * 0.02, 3500 + Math.random() * 2000, 0.25, 0.03, 7); break;
      case 'chipsAmb': for (let i = 0; i < 4; i++) this._click(t + i * 0.04 + Math.random() * 0.03, 3200 + Math.random() * 2000, 0.05 + Math.random() * 0.04, 0.03, 7); break;
      case 'glassAmb': this._tone('sine', 2600 + Math.random() * 800, 2600, t, 0.5, 0.025); break;
      case 'cash':
        this._tone('triangle', 2093, 2093, t + 0.12, 0.6, 0.18); this._tone('triangle', 2637, 2637, t + 0.12, 0.6, 0.12);
        for (let i = 0; i < 10; i++) this._click(t + i * 0.012, 2000, 0.2, 0.02, 3);
        break;
      case 'drink': this._tone('sine', 3100, 3100, t, 0.6, 0.06); this._tone('sine', 2400, 1800, t + 0.2, 0.8, 0.03); break;
      case 'money': for (let i = 0; i < 24; i++) this._click(t + Math.random() * 1.5, 1200 + Math.random() * 1500, 0.08, 0.08, 1); break;
      case 'step': this._click(t, 1500 + Math.random() * 400, 0.06, 0.05, 1.5); this._tone('sine', 110, 70, t, 0.06, 0.04); break;
      case 'ui': this._click(t, 2400, 0.2, 0.03, 3); break;
    }
  }
}
