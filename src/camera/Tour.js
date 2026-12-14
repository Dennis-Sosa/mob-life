// 一镜到底：一条连续不断的 Catmull-Rom 运镜轨道，带旁白字幕，结束时无缝交接给第三人称
import * as THREE from 'three';
import { CONFIG } from '../config.js';

// 单调三次 Hermite（Fritsch–Carlson）：把"时间→关键帧序号"映射成速度连续的曲线
function monotoneSpline(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  // 首尾缓入缓出
  m[0] = 0; m[n - 1] = 0;
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

export class Tour {
  constructor(camera, hud) {
    this.camera = camera;
    this.hud = hud;
    this.active = false;
    this.t = 0;
    this.onEnd = null;
  }

  start(finalPose, onEnd) {
    const T = CONFIG.tour;
    const keys = T.keys.map(k => ({ ...k }));
    const last = keys[keys.length - 1];
    last.p = finalPose.pos.toArray();
    last.t = finalPose.target.toArray();
    // 在办公室与交接点之间插入一个侧向的注视点，避免 180° 甩镜时注视点穿过相机
    const pen = keys[keys.length - 2];
    if (pen && last.s - pen.s > 3) {
      const mid = { s: (pen.s + last.s) / 2, p: [(pen.p[0] + last.p[0]) / 2 + 0.6, (pen.p[1] + last.p[1]) / 2 + 0.1, (pen.p[2] + last.p[2]) / 2], t: [pen.p[0] + 6, 2.2, (pen.p[2] + last.p[2]) / 2] };
      keys.splice(keys.length - 1, 0, mid);
    }
    this.duration = last.s;
    this.posCurve = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.p)), false, 'centripetal', 0.5);
    this.tgtCurve = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.t)), false, 'centripetal', 0.5);
    this.idx = monotoneSpline(keys.map(k => k.s), keys.map((_, i) => i));
    this.n = keys.length;
    this.narr = T.narration.map(n => ({ ...n, shown: false }));
    this.t = 0;
    this.active = true;
    this.onEnd = onEnd;
    this.hud.letterbox(T.letterbox);
  }

  skip() {
    if (!this.active) return;
    for (const n of this.narr) n.shown = true;
    this.hud.subtitle('', null, 0);
    this.t = this.duration;
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const u = Math.min(1, this.idx(this.t) / (this.n - 1));
    const p = this.posCurve.getPoint(u);
    const tg = this.tgtCurve.getPoint(u);
    // 手持感的轻微晃动（越接近结尾越稳）
    const sway = (1 - Math.max(0, (this.t - this.duration + 4) / 4));
    p.x += Math.sin(this.t * 0.9) * 0.03 * sway;
    p.y += Math.sin(this.t * 1.3 + 1) * 0.025 * sway;
    this.camera.position.copy(p);
    this.camera.lookAt(tg);
    this.camera.rotateZ(Math.sin(this.t * 0.4) * 0.008 * sway);
    for (const n of this.narr) {
      if (!n.shown && this.t >= n.s) { n.shown = true; this.hud.subtitle(n.text, n.speaker, 5.2); }
    }
    if (this.t >= this.duration) {
      this.active = false;
      this.hud.letterbox(false);
      this.onEnd?.();
    }
  }
}
