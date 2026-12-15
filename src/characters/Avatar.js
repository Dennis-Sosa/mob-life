// 写实人物实例：动捕动画（AnimationMixer）+ 程序化姿势层（坐 / 发牌 / 抱臂 / 抽烟 / 点钞……）
// 对外接口与旧的 Humanoid 一致：root / setAnim(name) / update(dt, speed) / sitH
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { kitMaterial } from './rpmKit.js';

// 每个动作用哪条动捕片段做底
const CLIP_FOR = {
  idle: 'idle', walk: 'walk', run: 'run', talk: 'talk', dance: 'dance', cheer: 'cheer', sing: 'talk',
  sit: 'idle', sitBoss: 'idle', deal: 'idle', guard: 'idle', smoke: 'idle', lean: 'idle', count: 'idle', tray: 'idle',
};
export const SKIN_TONES = [
  [1.0, 0.97, 0.95], [0.93, 0.8, 0.7], [0.78, 0.6, 0.48], [0.56, 0.4, 0.3], [0.38, 0.26, 0.2],
];

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _qr = new THREE.Quaternion();
const _s = new THREE.Vector3(), _p = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const X_AXIS = V(1, 0, 0), Y_AXIS = V(0, 1, 0);

// 全局：相机位置（用于远处人物降频更新）
export const AvatarLOD = { cam: new THREE.Vector3(), frame: 0 };

export class Avatar {
  constructor(kit, look = {}) {
    const sex = look.sex === 'f' ? 'f' : 'm';
    const base = kit.bases[sex];
    this.kit = kit; this.base = base; this.look = look; this.opts = look; this.sex = sex;
    this.root = new THREE.Group();
    this.root.userData.humanoid = this;
    const body = SkeletonUtils.clone(base.template);
    this.body = body;
    this.root.add(body);
    // 体型：身高 + 壮硕
    const h = look.height ?? 1, w = look.build ?? 1;
    body.scale.set(w, h, Math.sqrt(w));

    let mesh = null;
    body.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
    this.mesh = mesh;
    mesh.geometry = this._geometry(look);
    mesh.material = kitMaterial(base, look.material || {});
    mesh.boundingSphere = base.sphere;
    mesh.castShadow = true;
    mesh.receiveShadow = false;

    this.bones = {};
    body.traverse(o => { if (o.isBone) this.bones[o.name] = o; });

    this.clips = kit.clips[sex];
    this.mixer = new THREE.AnimationMixer(body);
    this.actions = {};
    this.cur = null;
    this.anim = 'idle';
    this.t = Math.random() * 100;
    this.phase = Math.random() * 10;
    this.ow = 0;            // 程序化姿势层权重
    this.acc = 0;           // 降频更新累计时间
    this.idleClip = sex === 'm' && Math.random() < 0.4 && this.clips.idle2 ? 'idle2' : 'idle';
    this.sitH = 0.86;
    if (look.tray) this._addTray();
    this._play(this._clipName('idle'), 0);
  }

  // ---------------------------------------------------------------- 外观 --
  _geometry(L) {
    const b = this.base;
    const keys = ['head', 'eyes', 'teeth', 'body', 'top', 'bottom', 'shoes'];
    const hat = L.hat || null;
    if (this.sex === 'm') {
      if (L.beard) keys.push('beard');
      if (hat === 'cowboy') keys.push('headwear');
    } else {
      if (L.hair !== 'none' && L.mask !== 'ski') keys.push('hair');
      if (L.glasses) keys.push('glasses');
    }
    if (hat === 'fedora') keys.push('fedora', 'fedoraBand');
    if (hat === 'flatcap') keys.push('flatcap');
    if (hat === 'beanie') keys.push('beanie');
    if (hat === 'cloche' && b.hasPart('cloche')) keys.push('cloche');
    if (L.shades) keys.push('shades');
    if (L.chain) keys.push('chain');
    if (L.cigar) keys.push('cigar', 'cigarTip');
    if (L.hood) keys.push('hood');

    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(b.attrs)) g.setAttribute(k, a);
    g.setIndex(b.indexFor(keys));
    g.setAttribute('color', this._colors(L));
    g.boundingSphere = b.sphere;
    return g;
  }

  _colors(L) {
    const b = this.base, n = b.nv;
    const col = new Uint8Array(n * 3);
    const c = new THREE.Color();
    const setRange = (key, hex, lin = false) => {
      for (const r of b.ranges[key] || []) {
        if (hex == null) c.copy(r.color); else if (lin) c.setRGB(...hex); else c.set(hex);
        const R = Math.min(255, c.r * 255), G = Math.min(255, c.g * 255), B = Math.min(255, c.b * 255);
        for (let i = r.v0; i < r.v0 + r.nv; i++) { col[i * 3] = R; col[i * 3 + 1] = G; col[i * 3 + 2] = B; }
      }
    };
    for (const k of Object.keys(b.ranges)) setRange(k, null);
    const tone = SKIN_TONES[L.skin ?? 1] || SKIN_TONES[1];
    setRange('head', tone, true); setRange('body', tone, true);
    setRange('top', L.top ?? 0x16161a);
    setRange('bottom', L.bottom ?? L.top ?? 0x16161a);
    setRange('shoes', L.shoes ?? 0x0c0b0b);
    setRange('beard', L.beardColor ?? L.hairColor ?? 0x2a1d14);
    setRange('hair', L.hairColor ?? 0x241812);
    setRange('headwear', L.hatColor ?? 0x2a2018);
    setRange('fedora', L.hatColor ?? 0x111114);
    setRange('fedoraBand', L.band ?? 0x5a0a10);
    setRange('flatcap', L.hatColor ?? 0x3a332c);
    setRange('beanie', L.hatColor ?? 0x111111);
    setRange('cloche', L.hatColor ?? 0x111111);
    setRange('shades', 0x050505);
    setRange('chain', L.chain === 'silver' ? 0xd8dce2 : 0xffc23a);
    setRange('cigar', 0x4a2c18);
    setRange('cigarTip', 0xff6a20);
    setRange('hood', L.hoodColor ?? L.top ?? 0x222222);
    setRange('glasses', 0x111111);

    // 头部逐顶点绘制：寸头发型 / 滑雪头套 / 下半脸方巾
    const hr = b.ranges.head?.[0];
    if (hr && (L.hair === 'buzz' || L.mask)) {
      const P = b.pos, eye = b.ref.eye, hc = new THREE.Vector3(); b.ref.headBox.getCenter(hc);
      const hair = new THREE.Color(L.hairColor ?? 0x1a120c), mask = new THREE.Color(L.maskColor ?? 0x0d0d0f);
      for (let i = hr.v0; i < hr.v0 + hr.nv; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const th = Math.abs(Math.atan2(x - hc.x, z - hc.z)) / Math.PI; // 0=正前 1=正后
        let paint = null;
        if (L.mask === 'ski') {
          const eyeBand = Math.abs(y - eye.y - 0.004) < 0.021 && th < 0.22;
          if (!eyeBand && y > eye.y - 0.2) paint = mask;
        } else if (L.mask === 'bandana') {
          if (y < eye.y - 0.032 && y > eye.y - 0.2 && th < 0.62) paint = mask;
        }
        if (!paint && L.hair === 'buzz') {
          const line = eye.y + 0.062 - Math.pow(th, 1.3) * 0.12 + (th > 0.35 && th < 0.6 ? 0.03 : 0);
          if (y > line) paint = hair;
        }
        if (paint) {
          // 头套加一点织物明暗
          const k = paint === mask ? 0.85 + ((i * 7) % 5) * 0.04 : 1;
          col[i * 3] = Math.min(255, paint.r * 255 * k * 1.6); col[i * 3 + 1] = Math.min(255, paint.g * 255 * k * 1.6); col[i * 3 + 2] = Math.min(255, paint.b * 255 * k * 1.6);
        }
      }
    }
    return new THREE.BufferAttribute(col, 3, true);
  }

  _addTray() {
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 1, roughness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xffe7a0, metalness: 0.2, roughness: 0.1, emissive: 0x3a2a08 });
    const tray = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.015, 20), gold); tray.add(disc);
    for (const [x, z] of [[0.06, 0.03], [-0.05, 0.06], [0, -0.07]]) {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.012, 0.16, 8), glass); fl.position.set(x, 0.09, z); tray.add(fl);
    }
    this.tray = tray;
    this.root.add(tray);
  }

  // ---------------------------------------------------------------- 动画 --
  setAnim(a) { this.anim = a; }

  _clipName(a) {
    let c = CLIP_FOR[a] || 'idle';
    if (c === 'idle') c = this.idleClip;
    return this.clips[c] ? c : 'idle';
  }

  _play(name, fade = 0.35) {
    if (this.cur === name) return;
    let act = this.actions[name];
    if (!act) {
      act = this.mixer.clipAction(this.clips[name]);
      this.actions[name] = act;
    }
    act.reset();
    act.time = (this.phase * 3.7) % this.clips[name].duration;
    act.play();
    if (this.cur && this.actions[this.cur]) { act.crossFadeFrom(this.actions[this.cur], fade, false); }
    this.cur = name;
  }

  update(dt, speed = 0) {
    // 远处人物降频（动作仍连续，只是少算几帧）
    this.acc += dt;
    const d2 = this.root.position.distanceToSquared(AvatarLOD.cam);
    const every = d2 > 900 ? 4 : d2 > 256 ? 2 : 1;
    if (every > 1 && (AvatarLOD.frame + (this.phase * 10 | 0)) % every !== 0) return;
    dt = this.acc; this.acc = 0;
    this.t += dt;

    let a = this.anim;
    if (a === 'walk' && speed > 3.6 && this.clips.run) a = 'run';
    const clip = this._clipName(a);
    if (clip !== this.cur) { this._play(clip); this.ow = 0; this._lastPose = a; }
    if (this._lastPose !== a) { this._lastPose = a; this.ow = 0; }
    const act = this.actions[this.cur];
    if (clip === 'walk' || clip === 'run') {
      const nat = this.clips[clip].userData.speed || (clip === 'run' ? 4 : 1.4);
      act.timeScale = THREE.MathUtils.clamp(speed / nat, 0.35, 1.8);
    } else act.timeScale = 1;
    this.mixer.update(dt);
    this.ow = Math.min(1, this.ow + dt * 3);
    this._pose(a, this.t, this.ow);
  }

  // ------------------------------------------------------ 程序化姿势层 --
  _pose(a, t, w) {
    const B = this.bones;
    const needs = a === 'sit' || a === 'sitBoss' || a === 'deal' || a === 'guard' || a === 'smoke' || a === 'lean' || a === 'count' || a === 'tray' || a === 'sing' || (this.tray && a === 'walk');
    if (!needs) { if (this.tray) this.tray.visible = false; return; }
    this.root.updateMatrixWorld(true);
    this.root.getWorldQuaternion(_qr);
    const p = this.phase;
    const L = 'Left', R = 'Right';
    const arm = (side, upper, fore, ww = w) => {
      this._aim(B[side + 'Arm'], B[side + 'ForeArm'], upper, ww);
      this._aim(B[side + 'ForeArm'], B[side + 'Hand'], fore, ww);
    };
    const mir = (v) => V(-v.x, v.y, v.z);
    const toMouth = (side, ww) => {
      // 前臂指向嘴边
      B.Head.getWorldPosition(_b);
      _c.set(side === R ? -0.03 : 0.03, -0.09, 0.12).applyQuaternion(_qr);
      _b.add(_c);
      B[side + 'ForeArm'].getWorldPosition(_a);
      this._aimWorld(B[side + 'ForeArm'], B[side + 'Hand'], _d.subVectors(_b, _a), ww);
    };

    if (a === 'sit' || a === 'sitBoss') {
      // 下坐：髋部降到座面高度，大腿水平向前，小腿垂直
      const hips = B.Hips;
      hips.getWorldPosition(_a);
      _b.set(0, 0, -0.06).applyQuaternion(_qr);
      _a.x += _b.x * w; _a.z += _b.z * w;
      _a.y = THREE.MathUtils.lerp(_a.y, this.root.position.y + this.sitH * (this.look.height ?? 1) - 0.04, w);
      hips.parent.worldToLocal(_a);
      hips.position.copy(_a);
      hips.updateMatrixWorld(true);
      const spread = a === 'sitBoss' ? 0.28 : 0.12;
      this._aim(B.LeftUpLeg, B.LeftLeg, V(spread, -0.08, 1), w);
      this._aim(B.RightUpLeg, B.RightLeg, V(-spread * 0.8, -0.08, 1), w);
      this._aim(B.LeftLeg, B.LeftFoot, V(0.02, -1, a === 'sitBoss' ? 0.25 : 0.12), w);
      this._aim(B.RightLeg, B.RightFoot, V(-0.02, -1, 0.1), w);
      if (a === 'sit') {
        // 手放在桌面上，偶尔推筹码
        const k = Math.max(0, Math.sin(t * 0.9 + p * 3)) ** 2;
        arm(L, V(0.25, -0.75, 0.6), V(-0.2, -0.15, 1), w);
        arm(R, V(-0.25, -0.75 + k * 0.25, 0.6 + k * 0.2), V(0.2, -0.15 + k * 0.1, 1), w);
      } else {
        // 老板：左臂搭扶手，右手夹雪茄，周期性抽一口
        arm(L, V(0.45, -0.85, 0.1), V(0.1, -0.1, 1), w);
        const c = (Math.sin(t * 0.45) + 1) / 2;
        const puff = c > 0.8 ? (c - 0.8) / 0.2 : 0;
        this._aim(B.RightArm, B.RightForeArm, V(-0.35, -0.85 + puff * 0.35, 0.3 + puff * 0.35), w);
        if (puff > 0) toMouth(R, w * puff); else this._aim(B.RightForeArm, B.RightHand, V(0.05, 0.25, 1), w);
        this._rot(B.Spine, X_AXIS, -0.1, w);
      }
    } else if (a === 'deal') {
      const c = t * 2.2 + p;
      arm(L, V(0.3, -0.62, 0.72), V(-0.3 + Math.sin(c) * 0.1, -0.35, 0.9), w);
      arm(R, V(-0.3 - Math.sin(c * 0.5) * 0.15, -0.6 + Math.sin(c + 2) * 0.12, 0.72), V(0.25 + Math.sin(c) * 0.25, -0.3 + Math.cos(c) * 0.15, 0.9), w);
      this._rot(B.Spine1, X_AXIS, 0.12, w);
    } else if (a === 'guard') {
      // 双手交叠在身前（保镖站姿）
      arm(L, V(0.12, -1, 0.25), V(-0.75, -0.4, 0.55), w);
      arm(R, V(-0.12, -1, 0.25), V(0.75, -0.4, 0.55), w);
      this._rot(B.Neck, Y_AXIS, Math.sin(t * 0.3 + p) * 0.45, w);
    } else if (a === 'smoke') {
      const c = (Math.sin(t * 0.6 + p) + 1) / 2;
      const puff = c > 0.7 ? (c - 0.7) / 0.3 : 0;
      this._aim(B.RightArm, B.RightForeArm, V(-0.2, -0.95 + puff * 0.4, 0.15 + puff * 0.4), w);
      if (puff > 0.05) toMouth(R, w * Math.min(1, puff * 1.5)); else this._aim(B.RightForeArm, B.RightHand, V(0.25, 0.1, 1), w);
    } else if (a === 'lean') {
      this._rot(B.Spine, X_AXIS, 0.22, w);
      this._rot(B.Spine1, X_AXIS, 0.12, w);
      arm(L, V(0.2, -0.55, 0.8), V(-0.1, -0.7, 0.65), w);
      arm(R, V(-0.2, -0.55, 0.8), V(0.1, -0.7, 0.65), w);
      this._rot(B.Neck, Y_AXIS, Math.sin(t * 0.5 + p) * 0.3, w);
    } else if (a === 'count') {
      this._rot(B.Spine1, X_AXIS, 0.3, w);
      this._rot(B.Neck, X_AXIS, 0.35, w);
      const c = t * 9 + p;
      arm(L, V(0.25, -0.75, 0.6), V(-0.5, -0.35, 0.8), w);
      arm(R, V(-0.25, -0.75, 0.6), V(0.45 + Math.sin(c) * 0.1, -0.35 + Math.cos(c) * 0.08, 0.8), w);
    } else if (a === 'sing') {
      // 握麦（手到嘴边），左手随旋律摆动
      this._aim(B.RightArm, B.RightForeArm, V(-0.2, -0.72, 0.6), w);
      toMouth(R, w);
    }
    if (this.tray) {
      const on = a === 'tray' || a === 'walk' || a === 'idle';
      this.tray.visible = on;
      if (on) {
        this._aim(B.RightArm, B.RightForeArm, V(-0.45, -0.85, 0.05), w);
        this._aim(B.RightForeArm, B.RightHand, V(0.05, 0.12, 1), w);
        B.RightHand.getWorldPosition(_a);
        _a.y += 0.05;
        this.root.worldToLocal(_a);
        this.tray.position.copy(_a);
      }
    }
  }

  // 让骨骼 bone 指向（角色空间方向）dir —— 与骨骼本地轴约定无关的“瞄准约束”
  _aim(bone, child, dir, w) {
    if (!bone || !child) return;
    _d.copy(dir).normalize().applyQuaternion(_qr);
    this._aimWorld(bone, child, _d, w);
  }
  _aimWorld(bone, child, dirW, w) {
    if (w <= 0) return;
    _a.setFromMatrixPosition(bone.matrixWorld);
    _b.setFromMatrixPosition(child.matrixWorld);
    _c.subVectors(_b, _a).normalize();
    _p.copy(dirW).normalize();
    _q.setFromUnitVectors(_c, _p);
    bone.matrixWorld.decompose(_b, _wq, _s);
    _q.multiply(_wq);
    bone.parent.matrixWorld.decompose(_b, _pq, _s);
    _pq.invert().multiply(_q);
    bone.quaternion.slerp(_pq, w);
    bone.updateMatrixWorld(true);
  }
  // 绕角色空间轴旋转骨骼
  _rot(bone, axis, ang, w) {
    if (!bone) return;
    _d.copy(axis).applyQuaternion(_qr);
    _q.setFromAxisAngle(_d, ang * w);
    bone.matrixWorld.decompose(_b, _wq, _s);
    _q.multiply(_wq);
    bone.parent.matrixWorld.decompose(_b, _pq, _s);
    bone.quaternion.copy(_pq.invert().multiply(_q));
    bone.updateMatrixWorld(true);
  }
}
