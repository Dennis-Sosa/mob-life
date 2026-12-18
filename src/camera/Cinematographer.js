// 电影运镜：一组参数化镜头（环绕 / 推进 / 眩晕变焦 / 升降 / 平移 / 螺旋 / 漂浮），
// 按配乐的 BPM 决定镜头时长，镜头之间交叉过渡（高能量时偶尔在小节线上硬切），
// 叠加手持感与随音乐能量的微小"呼吸"。用户拖动 / 滚轮 / 双指 / 陀螺仪可以接管，静止几秒后平滑交还。
//
// 照片模式的坐标系：原始相机在原点看向 -Z，主体 T 在 subject。所有镜头都围绕 T、且不远离原点太多
// （离开原始视点越远，单张图补不出来的背面就越容易露馅）。
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const V = () => new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DEG = Math.PI / 180;

// 一半线性 + 一半缓入缓出：镜头之间不会完全停住；t>1 时按末端速度线性外推（过渡期间继续动）
function ease(t) {
  if (t <= 1) return 0.5 * t + 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, t)));
  return 1 + (t - 1) * 0.5;
}

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

// 每种运镜风格之后更适合接哪些镜头
const FOLLOW = {
  orbit: ['push', 'crane', 'drift', 'spiral'],
  push: ['orbit', 'vertigo', 'crane', 'drift'],
  vertigo: ['orbit', 'push', 'float'],
  crane: ['orbit', 'push', 'drift'],
  drift: ['orbit', 'crane', 'push', 'float'],
  spiral: ['orbit', 'push', 'vertigo'],
  float: ['drift', 'orbit', 'crane'],
  closeup: ['orbit', 'drift', 'push'],
};

export class Cinematographer {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.world = null;
    this.auto = true;
    this.time = 0;
    this.shot = null; this.prev = null;
    this.user = { yaw: 0, pitch: 0, dolly: 1, active: 0, last: -1e9, gyroYaw: 0, gyroPitch: 0 };
    this.focus = 5;
    this.baseFov = CONFIG.camera.fov;
    this.onShot = () => {};
    this._pos = V(); this._look = V();
    this._bindInput();
  }

  // 新场景
  //   script（短片用）：{ type, dur, subject, hold }
  //     type    第一个镜头的类型（默认从原始视点慢慢推进）
  //     dur     这个镜头的秒数（默认按 BPM 算）
  //     subject 镜头围绕 / 推近的点（Vector3，比如标好的一张脸；默认是画面主体）
  //     hold    true = 不自动接下一个镜头（由短片在小节线上硬切到下一张图）
  setScene(world, direction, seed = 'x', script = null) {
    this.world = world;
    this.dir = direction;
    this.style = direction.camera;
    this.rand = rng(seed + ':' + direction.camera);
    this.time = 0;
    this.prev = null;
    this.hold = !!script?.hold;
    this.user.yaw = this.user.pitch = 0; this.user.dolly = 1;
    this.C0 = world.subject.clone();                 // 画面主体（特写推近时，视线从这里转向焦点）
    const T = (script?.subject || world.subject).clone();
    this.T = T;
    this.D = T.length();
    this.f = T.clone().normalize();
    this.r = V().crossVectors(this.f, new THREE.Vector3(0, 1, 0)).normalize();
    this.u = V().crossVectors(this.r, this.f).normalize();
    // 第一个镜头：从原始视点出发（开场时照片"长出"深度，镜头正好在原图视角），慢慢推进
    this.shot = this._make(script?.type || (world.pano ? this.style : 'push'), 0, { first: true });
    if (script?.dur) this.shot.dur = script.dur;
    this.onShot(this.shot);
  }

  setStyle(style) {
    if (!this.world) return;
    this.style = style;
    this._next(style, false);
  }

  setAuto(on) { this.auto = on; if (on) this.user.last = -1e9; }

  // ------------------------------------------------------------ 镜头库 --
  _make(type, start, { first = false } = {}) {
    const R = this.rand, C = CONFIG.camera, d = this.dir;
    const bpm = this._bpm || 90;
    const bar = 240 / bpm;
    const paceK = lerp(1.45, 0.65, d.pace);
    let dur = clamp(Math.round(C.barsPerShot * paceK) * bar, C.minShot, C.maxShot);
    if (first) dur = Math.max(dur, 9);
    const sgn = R() < 0.5 ? -1 : 1;
    return {
      type, start, dur, sgn,
      a0: (R() - 0.5) * 0.6, b0: (R() - 0.3) * 0.5, amp: 0.75 + R() * 0.25,
      rev: R() < 0.35 && !first, phase: R() * Math.PI * 2, first,
    };
  }

  _next(forceType, allowCut = true) {
    const R = this.rand;
    let type = forceType;
    if (!type) {
      const pool = R() < 0.45 ? [this.style] : FOLLOW[this.shot?.type || this.style] || ['orbit'];
      type = pool[Math.floor(R() * pool.length)];
      if (type === this.shot?.type && R() < 0.6) type = FOLLOW[type][0];
    }
    const cut = allowCut && this.dir.energy > 0.72 && R() < 0.3;
    this.prev = cut ? null : this.shot;
    this.shot = this._make(type, this.time);
    this.shot.cut = cut;
    this.onShot(this.shot);
  }

  // 照片模式：给定镜头和局部时间 t∈[0,1+] → 相机位置 / 注视点 / 视场角
  _evalPhoto(s, t, pos, look) {
    const C = CONFIG.camera, T = this.T, D = this.D, f = this.f, r = this.r, u = this.u;
    const A = C.orbitDeg * DEG * s.amp, B = C.tiltDeg * DEG * s.amp;
    let e = ease(t); if (s.rev) e = 1 - e;
    let fov = this.baseFov;
    let al = 0, be = 0, sc = 1;
    look.copy(T);
    const orbit = () => {
      const dir = V().copy(f).multiplyScalar(Math.cos(al) * Math.cos(be)).addScaledVector(r, Math.sin(al) * Math.cos(be)).addScaledVector(u, Math.sin(be));
      pos.copy(T).addScaledVector(dir, -D * sc);
    };
    switch (s.type) {
      case 'orbit': al = lerp(-A, A, e) * s.sgn; be = B * (0.25 + s.b0) + Math.sin(t * Math.PI) * B * 0.25; sc = lerp(1.0, 0.9, e); orbit(); break;
      case 'push':
        if (s.first) { al = 0; be = 0; sc = lerp(1.0, 0.72, e); }
        else { al = s.a0 * A; be = B * (0.15 + s.b0 * 0.6) + e * B * 0.3; sc = lerp(1.06, 0.64, e); }
        orbit(); break;
      case 'vertigo': {
        al = s.a0 * A * 0.5; be = B * 0.15;
        sc = lerp(0.64, 1.1, e); orbit();
        // 主体大小不变：距离变大时视场角收窄 → 背景被"压"过来
        fov = clamp(2 * Math.atan(Math.tan(this.baseFov * DEG / 2) * 0.84 / sc) / DEG, 22, 82);
        break;
      }
      case 'crane': al = (s.a0 + lerp(-0.2, 0.2, e) * s.sgn) * A; be = lerp(-B * 0.7, B * 1.15, e); sc = lerp(0.98, 0.86, e); orbit(); break;
      case 'spiral': al = lerp(-A, A, e) * s.sgn; be = lerp(-B * 0.3, B * 0.9, e); sc = lerp(1.04, 0.68, e); orbit(); break;
      case 'drift': {
        const L = C.reach * 0.6 * s.amp * D;
        const x = lerp(-L, L, e) * s.sgn;
        pos.set(0, 0, 0).addScaledVector(r, x).addScaledVector(u, Math.sin(t * Math.PI) * 0.05 * D + s.b0 * 0.08 * D).addScaledVector(f, 0.05 * D * e);
        look.copy(T).addScaledVector(r, x * 0.4);
        break;
      }
      case 'closeup': {
        // 从原始视点朝焦点走过去；视线从画面主体慢慢转到焦点上，同时收一点视场角
        const k = lerp(0, C.closeupReach, e);
        pos.copy(T).multiplyScalar(k).addScaledVector(r, Math.sin(t * Math.PI) * 0.02 * D * s.sgn);
        look.copy(this.C0).lerp(T, lerp(0.45, 1, Math.min(1, e * 1.4)));
        fov = this.baseFov - e * 6;
        break;
      }
      case 'float':
      default: {
        const w = t * Math.PI * 2 + s.phase;
        pos.set(0, 0, 0).addScaledVector(r, Math.sin(w) * 0.13 * D).addScaledVector(u, Math.sin(w * 2 + 1) * 0.05 * D).addScaledVector(f, (0.06 + 0.05 * Math.sin(w * 0.5)) * D);
        look.copy(T).addScaledVector(r, Math.sin(w + 1.3) * 0.04 * D);
      }
    }
    return fov;
  }

  // 全景模式：相机在球心附近，持续缓慢转向 + 小幅位移
  _evalPano(s, t, pos, look) {
    const e = ease(t), D = this.D, pace = this.dir.pace;
    const yaw = this.time * lerp(0.035, 0.12, pace) * (s.sgn || 1) + s.phase;
    let pitch = Math.sin(this.time * 0.07) * 0.08, fov = this.baseFov + 10;
    pos.set(0, 0, 0);
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    switch (s.type) {
      case 'push': case 'closeup': pos.addScaledVector(fwd, lerp(0, 0.18 * D, e)); fov -= e * 8; break;
      case 'vertigo': pos.addScaledVector(fwd, lerp(-0.1 * D, 0.16 * D, e)); fov = clamp(this.baseFov + 18 - e * 26, 30, 90); break;
      case 'crane': pos.y = lerp(-0.08 * D, 0.1 * D, e); pitch += lerp(0.12, -0.15, e); break;
      case 'drift': pos.addScaledVector(right, lerp(-0.12, 0.12, e) * D); break;
      case 'spiral': pos.y = lerp(-0.06, 0.08, e) * D; pos.addScaledVector(fwd, 0.08 * D * e); break;
      default: pos.y = Math.sin(t * Math.PI * 2) * 0.03 * D;
    }
    look.copy(pos).add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(10));
    return fov;
  }

  _eval(s, pos, look) {
    const t = (this.time - s.start) / s.dur;
    return this.world.pano ? this._evalPano(s, t, pos, look) : this._evalPhoto(s, t, pos, look);
  }

  // ------------------------------------------------------------ 每帧 ----
  // clock: { bpm, level }（来自配乐）
  update(dt, clock = {}) {
    if (!this.world) return;
    const C = CONFIG.camera, U = this.user;
    this._bpm = clock.bpm || this._bpm || 90;
    const now = performance.now() / 1000;
    const interacting = now - U.last < C.idleResume;
    const speed = !this.auto ? 0 : interacting ? 0.15 : 1;
    this.time += dt * speed;
    if (this.auto && !interacting) {
      // 交还控制：用户偏移慢慢回零
      const k = Math.exp(-dt / 1.4);
      U.yaw *= k; U.pitch *= k; U.dolly = 1 + (U.dolly - 1) * k;
    }
    if (!this.hold && this.time - this.shot.start >= this.shot.dur) this._next();
    if (this.prev && this.time - this.shot.start > C.blend) this.prev = null;

    const pos = this._pos, look = this._look;
    let fov = this._eval(this.shot, pos, look);
    if (this.prev) {
      const p2 = V(), l2 = V();
      const f2 = this._eval(this.prev, p2, l2);
      let w = clamp((this.time - this.shot.start) / C.blend, 0, 1); w = w * w * (3 - 2 * w);
      pos.lerpVectors(p2, pos, w); look.lerpVectors(l2, look, w); fov = lerp(f2, fov, w);
    }

    // 用户偏移：绕主体旋转 + 推拉
    const T = this.world.pano ? pos : this.T;
    if (!this.world.pano) {
      const off = V().subVectors(pos, T);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), U.yaw + U.gyroYaw);
      off.applyAxisAngle(this.r, U.pitch + U.gyroPitch);
      off.multiplyScalar(U.dolly);
      pos.copy(T).add(off);
      // 安全范围：别离原始视点太远
      const lim = C.reach * this.D * 1.6;
      if (pos.length() > lim) pos.setLength(lim);
    } else {
      const dirv = V().subVectors(look, pos);
      dirv.applyAxisAngle(new THREE.Vector3(0, 1, 0), U.yaw + U.gyroYaw);
      const right = V().crossVectors(dirv, new THREE.Vector3(0, 1, 0)).normalize();
      dirv.applyAxisAngle(right, U.pitch + U.gyroPitch);
      look.copy(pos).add(dirv);
      fov = clamp(fov / U.dolly, 30, 100);
    }

    // 手持感 + 随音乐能量的呼吸
    const e = this.dir.energy, sh = C.shake * (0.4 + e) * 0.0035;
    const tt = this.time;
    look.x += (Math.sin(tt * 1.7) + Math.sin(tt * 2.9 + 1.3) * 0.5) * sh * this.D;
    look.y += (Math.sin(tt * 1.3 + 0.7) + Math.sin(tt * 3.7) * 0.4) * sh * this.D;
    fov -= (clock.level || 0) * (0.4 + e) * 0.9;

    const cam = this.camera;
    cam.position.copy(pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    // 轻微的荷兰角（螺旋 / 漂浮时）
    if (this.shot.type === 'spiral' || this.shot.type === 'float') cam.rotateZ(Math.sin(this.time * 0.3) * 0.012);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.focus = this.world.pano ? this.world.D : cam.position.distanceTo(this.T);
  }

  // ------------------------------------------------------------ 交互 ----
  _bindInput() {
    const el = this.dom, U = this.user, C = CONFIG.camera;
    const pts = new Map();
    let pinch = 0;
    const touch = () => { U.last = performance.now() / 1000; };
    const limit = () => {
      if (this.world?.pano) { U.pitch = clamp(U.pitch, -1.2, 1.2); return; }
      const ly = C.orbitDeg * DEG * 1.6, lp = C.tiltDeg * DEG * 2.2;
      U.yaw = clamp(U.yaw, -ly, ly); U.pitch = clamp(U.pitch, -lp, lp); U.dolly = clamp(U.dolly, 0.55, 1.35);
    };
    el.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture?.(e.pointerId); touch(); });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const [x0, y0] = pts.get(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) U.dolly *= pinch / d;
        pinch = d;
      } else {
        const k = C.dragSensitivity * (this.world?.pano ? 1.4 : 1);
        U.yaw -= (e.clientX - x0) * k;
        U.pitch -= (e.clientY - y0) * k * (this.world?.pano ? -1 : 1);
      }
      limit(); touch();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); U.dolly *= Math.exp(e.deltaY * 0.0012); limit(); touch(); }, { passive: false });
    // 手机陀螺仪：轻微视差
    this._gyro = (e) => {
      if (e.beta == null) return;
      if (this._g0 == null) this._g0 = [e.beta, e.gamma];
      U.gyroYaw += ((-(e.gamma - this._g0[1]) * DEG * 0.35) - U.gyroYaw) * 0.15;
      U.gyroPitch += ((-(e.beta - this._g0[0]) * DEG * 0.25) - U.gyroPitch) * 0.15;
    };
  }

  // 需要在用户手势里调用（iOS 要授权）
  async enableGyro() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
        if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false;
      }
      window.addEventListener('deviceorientation', this._gyro);
      return true;
    } catch (_) { return false; }
  }
}
