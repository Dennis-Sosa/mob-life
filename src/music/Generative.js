// 程序生成配乐：离线 / 曲库不可用时的兜底，也能当“生成式原声”用。
// 跟着导演指令走：效价 → 调式（大调 / 利底亚 / 多利亚 / 小调 / 弗里几亚），能量 → 速度和织体密度，
// 情绪 → 编制（宁静：长音垫 + 毛毡钢琴琶音；空灵：利底亚 + 高音铃声延迟；诡异：音簇 + 低频嗡鸣、不加鼓；
// 史诗：低音鼓 + 弦乐长音；律动：摇摆踩镲 + 切分贝斯）。
// 曲式按 8 小节一段：引子 → 铺垫 → 主段 → 间奏 → 主段 …，每段配器不同，不会原地打转。
// API：new Generative(ctx, out, direction, seed) · start({ prerender }) · stop() · bpm · startTime
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function rngFrom(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};
// 和弦走向（音阶级数，0 = 主和弦），每个和弦 1~2 小节
const PROGS = {
  ionian: [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 5, 4]],
  lydian: [[0, 1, 0, 1], [0, 1, 5, 4], [0, 4, 1, 0]],
  mixolydian: [[0, 6, 3, 0], [0, 3, 6, 3]],
  dorian: [[0, 3, 0, 3], [0, 6, 3, 0], [0, 2, 3, 6]],
  aeolian: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 5, 3, 6], [5, 6, 0, 0]],
  phrygian: [[0, 1, 0, 6], [0, 1, 5, 1]],
  harmonic: [[0, 5, 4, 0], [0, 3, 4, 0], [0, 5, 3, 4]],
};
// 曲式：第一轮从引子开始，之后从“铺垫”循环
const FORM = ['intro', 'build', 'main', 'break', 'main', 'build', 'main', 'break'];
const INTENSITY = { intro: 0.3, build: 0.6, main: 1, break: 0.45 };

function styleOf(d, r) {
  const m = new Set(d.moods || []);
  const v = d.valence ?? 0, e = d.energy ?? 0.4;
  const eerie = m.has('eerie') || m.has('unnerving');
  const epic = m.has('epic') || (m.has('action') && !m.has('grooving'));
  const groove = m.has('grooving') || m.has('bouncy') || m.has('humorous');
  const mystical = m.has('mystical') || (m.has('mysterious') && v > -0.3);
  const calm = m.has('calming') || m.has('relaxed') || e < 0.3;
  let mode;
  if (eerie) mode = 'phrygian';
  else if (v > 0.35) mode = mystical ? 'lydian' : groove ? 'mixolydian' : 'ionian';
  else if (v > -0.15) mode = mystical ? (v > 0.1 ? 'lydian' : 'dorian') : groove ? 'dorian' : (r() < 0.5 ? 'dorian' : 'aeolian');
  else mode = (m.has('dark') || m.has('aggressive')) && e > 0.6 ? 'harmonic' : 'aeolian';
  const drums = eerie ? 'none' : epic ? 'epic' : e < 0.3 ? 'none' : groove ? 'groove' : e > 0.66 ? 'drive' : 'soft';
  let bpm = d.bpm > 0 ? d.bpm : Math.round(64 + 84 * e + (r() - 0.5) * 8);
  if (groove && !d.bpm) bpm = Math.max(84, Math.min(118, bpm));
  while (bpm > 150) bpm /= 2;
  while (bpm < 56) bpm *= 2;
  bpm = Math.round(bpm);
  const lead = eerie ? 'none' : (m.has('bright') || mystical || m.has('uplifting')) ? 'bell' : epic ? 'lead' : 'piano';
  const arp = epic || m.has('driving') || m.has('action') ? 'pluck' : (mystical || m.has('bright')) && !calm ? 'bell' : 'piano';
  return { mode, drums, bpm, eerie, epic, groove, mystical, calm, lead, arp, energy: e, valence: v };
}

export class Generative {
  constructor(ctx, out, direction = {}, seed = 'x') {
    this.ctx = ctx;
    const r = this.r = rngFrom(seed + '|' + (direction.moods || []).join(','));
    const S = this.style = styleOf(direction, r);
    this.bpm = S.bpm;
    this.beat = 60 / S.bpm;
    this.stepDur = this.beat / 4;
    this.scale = MODES[S.mode];
    // 主音：根据 seed 挑一个调，让垫音落在 C3~B3 附近
    this.root = 48 + Math.floor(r() * 12);
    if (this.root > 54) this.root -= 12;
    const progs = PROGS[S.mode];
    this.prog = progs[Math.floor(r() * progs.length)];
    this.prog2 = progs[Math.floor(r() * progs.length)];
    this.chordBars = S.energy >= 0.62 ? 1 : 2;
    this.arpPat = ['up', 'updown', 'walk', 'broken'][Math.floor(r() * 4)];
    this.swing = S.groove ? 0.16 : S.drums === 'soft' ? 0.06 : 0;
    this.motif = this._makeMotif();
    this.motif2 = this._makeMotif();

    const c = ctx;
    // 总线：干声 + 混响 + 延迟 → 压缩 → 输出
    this.out = c.createGain(); this.out.gain.value = 0.82; this.out.connect(out);
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 12; this.comp.ratio.value = 3; this.comp.attack.value = 0.01; this.comp.release.value = 0.3;
    this.comp.connect(this.out);
    this.bus = c.createGain(); this.bus.gain.value = 0.9; this.bus.connect(this.comp);
    this.verb = c.createConvolver();
    this.verb.buffer = this._impulse(S.eerie || S.mystical ? 4.6 : S.calm ? 3.6 : 2.6, S.eerie ? 2.2 : 3);
    this.verbIn = c.createGain(); this.verbIn.gain.value = S.calm || S.mystical || S.eerie ? 0.75 : 0.5;
    const verbHp = c.createBiquadFilter(); verbHp.type = 'highpass'; verbHp.frequency.value = 180;
    this.verbIn.connect(verbHp); verbHp.connect(this.verb); this.verb.connect(this.bus);
    // 附点八分的乒乓延迟（铃声 / 琶音用）
    this.dlyIn = c.createGain(); this.dlyIn.gain.value = 0.5;
    const dl = c.createDelay(2), dr = c.createDelay(2);
    dl.delayTime.value = this.beat * 0.75; dr.delayTime.value = this.beat * 0.75;
    const fb = c.createGain(); fb.gain.value = S.mystical ? 0.42 : 0.3;
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
    const merger = c.createChannelMerger(2);
    this.dlyIn.connect(dl); dl.connect(dlp); dlp.connect(dr); dr.connect(fb); fb.connect(dl);
    dl.connect(merger, 0, 0); dr.connect(merger, 0, 1);
    const dlyOut = c.createGain(); dlyOut.gain.value = 0.55; merger.connect(dlyOut); dlyOut.connect(this.bus); dlyOut.connect(this.verbIn);

    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.timer = null; this.step = 0; this.nextT = 0; this.startTime = 0;
    this._drone = null;
  }

  // ------------------------------------------------------------ 调度 ----
  start({ prerender = 0 } = {}) {
    const c = this.ctx;
    this.startTime = c.currentTime + 0.08;
    this.nextT = this.startTime; this.step = 0;
    if (this.style.eerie) this._startDrone(this.startTime);
    if (prerender > 0) { this._schedule(this.startTime + prerender); return; }
    // 提前 1.2 秒排程：后台标签页的计时器被限流到 1 秒一次时也不断音
    this._schedule(c.currentTime + 1.2);
    this.timer = setInterval(() => this._schedule(this.ctx.currentTime + 1.2), 200);
  }
  stop() {
    clearInterval(this.timer); this.timer = null;
    const c = this.ctx, t = c.currentTime;
    try { this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, 0.08); } catch (_) { /* 已停 */ }
    if (this._drone) { for (const o of this._drone) try { o.stop(t + 0.5); } catch (_) { /* 已停 */ } this._drone = null; }
    setTimeout(() => { try { this.out.disconnect(); } catch (_) { /* 已断开 */ } }, 400);
  }
  _schedule(until) {
    while (this.nextT < until) { this._play(this.step, this.nextT); this.step++; this.nextT += this.stepDur; }
  }

  // ------------------------------------------------------------ 乐理 ----
  _deg(d, base) {
    const s = this.scale, o = Math.floor(d / 7);
    return base + s[((d % 7) + 7) % 7] + 12 * o;
  }
  _chord(deg, { seventh = false, ninth = false } = {}) {
    const ks = [0, 2, 4]; if (seventh) ks.push(6); if (ninth) ks.push(8);
    return ks.map(k => this._deg(deg + k, this.root));
  }
  // 把和弦音折叠进一个音区，得到自然的声部进行
  _fold(notes, lo, hi) { return notes.map(n => { while (n < lo) n += 12; while (n > hi) n -= 12; return n; }).sort((a, b) => a - b); }

  _makeMotif() {
    const r = this.r, cells = [];
    // 2 小节 = 32 个十六分格；强拍附近放音，级数相对和弦根音
    let deg = [0, 2, 4][Math.floor(r() * 3)];
    for (let i = 0; i < 32; i++) {
      const strong = i % 8 === 0, mid = i % 4 === 0;
      const p = strong ? 0.75 : mid ? 0.35 : i % 2 === 0 ? 0.12 : 0.04;
      if (r() < p) {
        deg += [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(r() * 8)];
        deg = Math.max(-2, Math.min(9, deg));
        const len = strong ? 4 + Math.floor(r() * 5) : 2 + Math.floor(r() * 3);
        cells.push({ at: i, deg: strong && r() < 0.6 ? [0, 2, 4, 7][Math.floor(r() * 4)] : deg, len });
      }
    }
    return cells;
  }

  // ------------------------------------------------------------ 每个十六分音符 --
  _play(n, t0) {
    const S = this.style, r = this.r;
    const s16 = n % 16, bar = Math.floor(n / 16);
    const secNo = Math.floor(bar / 8);
    const sec = secNo === 0 ? 'intro' : FORM[1 + ((secNo - 1) % (FORM.length - 1))];
    const barIn = bar % 8;
    let inten = INTENSITY[sec];
    if (sec === 'build') inten = 0.4 + 0.6 * (barIn / 7);
    // 摇摆：反拍的十六分后移
    const t = t0 + (s16 % 2 === 1 ? this.swing * this.stepDur * 2 : 0);
    const prog = secNo % 4 === 3 ? this.prog2 : this.prog;
    const ci = Math.floor(barIn / this.chordBars) % prog.length;
    const deg = prog[ci];
    const chordStart = s16 === 0 && barIn % this.chordBars === 0;
    const chordLen = this.beat * 4 * this.chordBars;
    const jazzy = S.groove || S.calm || S.mode === 'dorian';
    const chord = this._chord(deg, { seventh: jazzy || S.mystical, ninth: S.mystical || (S.calm && ci % 2 === 1) });

    // 1) 长音垫 / 弦乐
    if (chordStart) {
      const notes = this._fold(chord, 50, 67);
      if (S.eerie) this._cluster(t, chordLen, inten);
      else this._pad(t, notes, chordLen, inten, S.epic ? 'strings' : 'pad');
      if (S.epic && sec !== 'intro') this._pad(t, this._fold(chord.slice(0, 3), 38, 50), chordLen, inten * 0.7, 'strings');
    }
    // 2) 贝斯
    if (sec !== 'intro' && !(sec === 'build' && barIn < 4) && !S.eerie) {
      const bassNote = this._fold([this._deg(deg, this.root)], 33, 45)[0];
      const pat = S.drums === 'groove' ? [0, 6, 10, 14] : S.drums === 'drive' ? [0, 4, 8, 12] : S.drums === 'epic' ? [0, 8] : [0];
      if (pat.includes(s16) && (S.drums !== 'none' || s16 === 0)) {
        const len = S.drums === 'none' || S.drums === 'soft' ? this.beat * 3.5 : this.stepDur * (s16 === 0 ? 3.5 : 2.2);
        this._bass(t, s16 === 10 && S.groove ? bassNote + 12 : bassNote, len, 0.32 * (0.6 + 0.4 * inten));
      }
    }
    // 3) 琶音
    const arpOn = sec !== 'intro' || barIn >= (S.calm ? 2 : 4);
    if (arpOn && !S.eerie) {
      const rate = sec === 'break' ? 4 : (S.energy > 0.55 || sec === 'main') && !S.calm ? 2 : 4;
      const rate2 = S.calm ? (sec === 'main' ? 2 : 4) : rate;
      if (s16 % rate2 === 0) {
        const tones = this._fold(chord, 57, 72);
        const all = tones.concat(tones.map(x => x + 12));
        const k = Math.floor(n / rate2);
        let idx;
        switch (this.arpPat) {
          case 'up': idx = k % all.length; break;
          case 'updown': { const L = all.length * 2 - 2; const p = k % L; idx = p < all.length ? p : L - p; break; }
          case 'broken': idx = [0, 2, 1, 3, 2, 4, 3, 5][k % 8] % all.length; break;
          default: idx = Math.min(all.length - 1, Math.max(0, Math.floor((Math.sin(k * 0.9) * 0.5 + 0.5) * all.length)));
        }
        if ((sec !== 'break' && sec !== 'intro') || r() < (sec === 'intro' ? 0.55 : 0.7)) {
          const vel = (0.09 + 0.05 * inten) * (s16 % 4 === 0 ? 1 : 0.75) * (0.85 + r() * 0.3);
          const pan = Math.sin(k * 1.7) * 0.45;
          if (S.arp === 'pluck') this._pluck(t, all[idx], this.stepDur * rate2 * 1.6, vel * 0.9, pan);
          else if (S.arp === 'bell') this._bell(t, all[idx] + 12, 1.6, vel * 0.55, pan, 0.4);
          else this._piano(t, all[idx], 2.4, vel * 1.1, pan);
        }
      }
    }
    // 4) 旋律（主段 / 间奏）
    if ((sec === 'main' || (sec === 'break' && secNo % 2 === 0)) && S.lead !== 'none') {
      const motif = secNo % 2 === 0 ? this.motif : this.motif2;
      const cell = (bar % 2) * 16 + s16;
      for (const m of motif) {
        if (m.at !== cell) continue;
        // 第 4 次重复改最后一个音，避免太机械
        const varied = barIn >= 6 && m === motif[motif.length - 1] ? m.deg + 2 : m.deg;
        const note = this._fold([this._deg(deg + varied, this.root + 12)], 64, 84)[0];
        const dur = m.len * this.stepDur;
        const vel = (sec === 'break' ? 0.1 : 0.15) * (0.9 + r() * 0.2);
        if (S.lead === 'bell') this._bell(t, note + 12, 2.2, vel * 0.7, -0.15, 0.6);
        else if (S.lead === 'lead') this._lead(t, note, dur * 1.2, vel * 0.8);
        else this._piano(t, note, 3, vel * 1.25, 0.1);
      }
    }
    // 5) 空灵：每两小节一个高音铃声
    if (S.mystical && s16 === 8 && bar % 2 === 1 && sec !== 'intro') {
      const n2 = this._fold([this._deg(deg + [4, 7, 9][Math.floor(r() * 3)], this.root + 24)], 79, 93)[0];
      this._bell(t, n2, 3, 0.05, (r() - 0.5) * 0.8, 0.9);
    }
    // 6) 鼓
    this._drums(S, sec, barIn, s16, t, inten);
    // 段落开头：一个柔和的上扬气声，提示段落切换
    if (s16 === 0 && barIn === 7 && (S.drums === 'drive' || S.drums === 'epic') && sec === 'build') this._swell(t, this.beat * 4, 0.08);
  }

  _drums(S, sec, barIn, s, t, inten) {
    if (S.drums === 'none') return;
    const full = sec === 'main';
    const light = sec === 'build';
    if (sec === 'intro' || (sec === 'break' && S.drums !== 'soft')) return;
    const v = 0.7 + 0.3 * inten;
    switch (S.drums) {
      case 'groove':
        if (full || (light && barIn >= 4)) { if ([0, 7, 10].includes(s)) this._kick(t, 0.55 * v); if (s === 4 || s === 12) this._snare(t, 0.22 * v); }
        if (s % 2 === 0) this._hat(t, (s % 4 === 2 ? 0.075 : 0.05) * v, s === 14 && full ? 0.22 : 0.045);
        else if (full && this.r() < 0.3) this._hat(t, 0.025, 0.03);
        break;
      case 'drive':
        if (full) { if (s % 4 === 0) this._kick(t, 0.6 * v); if (s === 4 || s === 12) this._snare(t, 0.24 * v); }
        else if (light && barIn >= 4 && s % 4 === 0) this._kick(t, 0.4 * v * (barIn / 7));
        if (full || light) this._hat(t, (s % 4 === 2 ? 0.07 : 0.04) * v, 0.04);
        if (light && barIn === 7 && s >= 8) this._snare(t, 0.06 + 0.02 * (s - 8));   // 军鼓滚奏推进
        break;
      case 'epic':
        if (full) {
          if ([0, 3, 6, 8, 11, 14].includes(s)) this._tom(t, (s === 0 || s === 8 ? 0.6 : 0.4) * v, s % 8 === 0 ? 70 : 92);
          if (s === 4 || s === 12) this._snare(t, 0.18 * v);
          if (barIn === 0 && s === 0) this._swell(t, 0.1, 0.18, true);
        } else if (light && s % 4 === 0) this._tom(t, 0.2 + 0.25 * (barIn / 7), 70);
        break;
      default: // soft
        if (full || light) {
          if (s === 0 || (s === 10 && full)) this._kick(t, 0.38 * v);
          if ((s === 4 || s === 12) && full) this._rim(t, 0.1 * v);
          if (s % 2 === 0) this._shaker(t, (s % 4 === 2 ? 0.05 : 0.03) * v);
        } else if (sec === 'break' && s % 4 === 2) this._shaker(t, 0.025);
    }
  }

  // ------------------------------------------------------------ 音色 ----
  _env(g, t, a, peak, d, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(0.0001, t + a + d, (end - t - a - d) / 4);
  }
  _out(node, pan = 0, verb = 0.3, dly = 0) {
    const c = this.ctx;
    let last = node;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node.connect(p); last = p; }
    last.connect(this.bus);
    if (verb) { const s = c.createGain(); s.gain.value = verb; last.connect(s); s.connect(this.verbIn); }
    if (dly) { const s = c.createGain(); s.gain.value = dly; last.connect(s); s.connect(this.dlyIn); }
  }

  // 长音垫：每个音两只失谐锯齿 + 一只三角，走低通，慢起慢收
  _pad(t, notes, dur, inten, kind) {
    const c = this.ctx;
    const strings = kind === 'strings';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
    const cut = (strings ? 1400 : 700) + 1500 * inten * (this.style.valence > 0 ? 1 : 0.7);
    lp.frequency.setValueAtTime(cut * 0.6, t);
    lp.frequency.linearRampToValueAtTime(cut, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(cut * 0.8, t + dur);
    const g = c.createGain();
    const atk = strings ? 0.7 : Math.min(2.2, dur * 0.35), rel = strings ? 1.2 : 2.2;
    const level = (strings ? 0.06 : 0.068) * (0.72 + 0.28 * inten) / Math.sqrt(notes.length / 3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + atk);
    g.gain.setValueAtTime(level, t + dur);
    g.gain.setTargetAtTime(0.0001, t + dur, rel / 3);
    lp.connect(g);
    const stop = t + dur + rel * 1.5;
    // 弦乐颤音：整组共用一只 LFO（省节点）
    let vg = null;
    if (strings) {
      const vib = c.createOscillator(); vib.frequency.value = 4.8;
      vg = c.createGain(); vg.gain.value = 8; vib.connect(vg); vib.start(t); vib.stop(stop);
    }
    notes.forEach((m, i) => {
      const f = mtof(m);
      for (const [type, det, gain] of [['sawtooth', -7, 0.5], ['sawtooth', 7, 0.5], ['triangle', 0, 0.7]]) {
        const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det + (i - 1) * 2;
        if (vg && type === 'sawtooth') vg.connect(o.detune);
        const og = c.createGain(); og.gain.value = gain;
        o.connect(og); og.connect(lp); o.start(t); o.stop(stop);
      }
    });
    this._out(g, 0, strings ? 0.45 : 0.6);
  }

  // 毛毡钢琴：正弦基音 + 少量泛音，快起、指数衰减，低通让它发闷发暖
  _piano(t, m, dur, vel, pan = 0) {
    const c = this.ctx, f = mtof(m);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.006);
    g.gain.setTargetAtTime(vel * 0.35, t + 0.01, 0.12);
    g.gain.setTargetAtTime(0.0001, t + 0.3, dur / 3.5);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.3;
    lp.frequency.setValueAtTime(Math.min(9000, 900 + f * 4), t);
    lp.frequency.setTargetAtTime(600 + f * 1.2, t + 0.02, 0.25);
    lp.connect(g);
    const end = t + dur + 0.5;
    for (const [type, mul, gain, det] of [['sine', 1, 1, 0], ['triangle', 2, 0.16, 3], ['sine', 3, 0.05, -4], ['sine', 1, 0.3, 6]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul; o.detune.value = det;
      const og = c.createGain(); og.gain.value = gain; o.connect(og); og.connect(lp); o.start(t); o.stop(end);
    }
    this._out(g, pan, 0.42, 0.06);
  }

  // 铃声 / 钢片琴：非谐波泛音，适合空灵、明亮
  _bell(t, m, dur, vel, pan = 0, dly = 0.4) {
    const c = this.ctx, f = mtof(m);
    const g = c.createGain(); this._env(g, t, 0.004, vel, 0.02, t + dur);
    const end = t + dur + 0.3;
    for (const [mul, gain] of [[1, 1], [2.0, 0.35], [2.76, 0.18], [5.4, 0.06]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
      const og = c.createGain(); og.gain.setValueAtTime(gain, t); og.gain.setTargetAtTime(0, t, (dur / mul) / 2.5);
      o.connect(og); og.connect(g); o.start(t); o.stop(end);
    }
    this._out(g, pan, 0.55, dly);
  }

  // 拨弦：锯齿 + 滤波包络（推进 / 动作）
  _pluck(t, m, dur, vel, pan = 0) {
    const c = this.ctx, f = mtof(m);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 0.5; o2.detune.value = 4;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(Math.min(12000, f * 7), t); lp.frequency.setTargetAtTime(f * 1.2, t, 0.06);
    const g = c.createGain(); this._env(g, t, 0.003, vel * 0.6, 0.01, t + dur);
    const g2 = c.createGain(); g2.gain.value = 0.3;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    o.start(t); o2.start(t); o.stop(t + dur + 0.2); o2.stop(t + dur + 0.2);
    this._out(g, pan, 0.25, 0.22);
  }

  // 柔和主奏：三角 + 一点锯齿，带颤音（史诗）
  _lead(t, m, dur, vel) {
    const c = this.ctx, f = mtof(m);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.08);
    g.gain.setValueAtTime(vel, t + dur); g.gain.setTargetAtTime(0.0001, t + dur, 0.25);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.connect(g);
    const vib = c.createOscillator(); vib.frequency.value = 5.2; const vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(12, t + 0.4);
    vib.connect(vg);
    for (const [type, gain] of [['triangle', 1], ['sawtooth', 0.18]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f; vg.connect(o.detune);
      const og = c.createGain(); og.gain.value = gain; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 1.2);
    }
    vib.start(t); vib.stop(t + dur + 1.2);
    this._out(g, 0, 0.5, 0.15);
  }

  _bass(t, m, dur, vel) {
    const c = this.ctx, f = mtof(m);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.012);
    g.gain.setTargetAtTime(vel * 0.7, t + 0.02, 0.2);
    g.gain.setValueAtTime(vel * 0.6, t + dur); g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.8; lp.connect(g);
    for (const [type, mul, gain] of [['sine', 1, 1], ['triangle', 2, 0.25]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const og = c.createGain(); og.gain.value = gain; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 0.4);
    }
    this._out(g, 0, 0.04);
  }

  // 诡异：高音区小二度音簇 + 颤音，慢慢浮现
  _cluster(t, dur, inten) {
    const c = this.ctx;
    const base = this.root + 24 + Math.floor(this.r() * 5);
    const g = c.createGain();
    const lvl = 0.024 * (0.6 + 0.4 * inten);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lvl, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.1);
    const trem = c.createOscillator(); trem.frequency.value = 3 + this.r() * 4;
    const tg = c.createGain(); tg.gain.value = lvl * 0.5; trem.connect(tg); tg.connect(g.gain);
    trem.start(t); trem.stop(t + dur * 1.2);
    for (const iv of [0, 1, 6, 13]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(base + iv); o.detune.value = (this.r() - 0.5) * 20;
      o.connect(g); o.start(t); o.stop(t + dur * 1.2);
    }
    this._out(g, (this.r() - 0.5) * 0.8, 0.9, 0.3);
  }
  _startDrone(t) {
    const c = this.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 2;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 90; lfo.connect(lg); lg.connect(lp.frequency);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 6);
    lp.connect(g); this._out(g, 0, 0.4);
    const f = mtof(this.root - 12);
    const os = [lfo];
    for (const det of [0, 0.35 * 1200 / f]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); os.push(o);
    }
    lfo.start(t);
    this._drone = os;
  }

  // ------------------------------------------------------------ 鼓 ----
  _noiseHit(t, { type = 'highpass', freq = 6000, q = 0.7, dur = 0.05, vel = 0.1, pan = 0, verb = 0.1 }) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); s.start(t, this.r() * 1.5); s.stop(t + dur + 0.02);
    this._out(g, pan, verb);
  }
  _kick(t, vel) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    const g = c.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.connect(g); o.start(t); o.stop(t + 0.45);
    this._out(g, 0, 0.02);
    this._noiseHit(t, { type: 'bandpass', freq: 3500, q: 1, dur: 0.012, vel: vel * 0.12, verb: 0 });
  }
  _snare(t, vel) {
    const c = this.ctx;
    this._noiseHit(t, { type: 'bandpass', freq: 1900, q: 0.8, dur: 0.2, vel, verb: 0.35 });
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    const g = c.createGain(); g.gain.setValueAtTime(vel * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); o.start(t); o.stop(t + 0.15); this._out(g, 0, 0.2);
  }
  _hat(t, vel, dur) { this._noiseHit(t, { freq: 7500, dur, vel, pan: 0.25, verb: 0.08 }); }
  _shaker(t, vel) { this._noiseHit(t, { type: 'bandpass', freq: 5200, q: 1.4, dur: 0.06, vel, pan: -0.2, verb: 0.15 }); }
  _rim(t, vel) { this._noiseHit(t, { type: 'bandpass', freq: 2800, q: 4, dur: 0.03, vel, verb: 0.3 }); }
  _tom(t, vel, f0) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.25, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.35);
    const g = c.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g); o.start(t); o.stop(t + 0.75); this._out(g, 0, 0.55);
    this._noiseHit(t, { type: 'lowpass', freq: 500, q: 0.5, dur: 0.18, vel: vel * 0.35, verb: 0.5 });
  }
  // 上扬的气声（段落转换） / 镲片似的冲击
  _swell(t, dur, vel, crash = false) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = crash ? 'highpass' : 'bandpass'; f.Q.value = 0.8;
    const g = c.createGain();
    if (crash) {
      f.frequency.value = 4000; g.gain.setValueAtTime(vel, t); g.gain.setTargetAtTime(0.0001, t, 0.6);
      s.start(t); s.stop(t + 3);
    } else {
      f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08);
      s.start(t); s.stop(t + dur + 0.1);
    }
    s.connect(f); f.connect(g); this._out(g, 0, 0.5);
  }

  // 混响冲激：双声道指数衰减噪声
  _impulse(sec, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = Math.random() * 2 - 1;
        lp += (x - lp) * (0.35 + 0.6 * (1 - i / len));   // 越往后越暗
        d[i] = lp * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }
}
