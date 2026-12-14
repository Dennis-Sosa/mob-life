// 程序化人物：西装 / 礼帽 / 长裙……带骨骼式关节，用正弦驱动的程序动画
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 所有人物共用一个顶点色材质 + 每人一个 SkinnedMesh => 每个人物只需 1 次 draw call
const SKIN_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide });

const SKIN = [0xe0b08a, 0xc68e64, 0x8d5a3b, 0xf0c9a5, 0x5e3a24];
const _mats = new Map();
function mat(color, rough = 0.6, metal = 0) {
  const k = color + ':' + rough + ':' + metal;
  if (!_mats.has(k)) _mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return _mats.get(k);
}

const geo = {
  head: new THREE.SphereGeometry(0.115, 18, 14),
  neck: new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10),
  torso: new THREE.CapsuleGeometry(0.17, 0.32, 6, 14),
  pelvis: new THREE.CapsuleGeometry(0.15, 0.08, 6, 12),
  upperArm: new THREE.CapsuleGeometry(0.055, 0.22, 4, 8),
  foreArm: new THREE.CapsuleGeometry(0.048, 0.2, 4, 8),
  hand: new THREE.SphereGeometry(0.045, 8, 6),
  thigh: new THREE.CapsuleGeometry(0.075, 0.32, 4, 8),
  shin: new THREE.CapsuleGeometry(0.06, 0.32, 4, 8),
  shoe: new THREE.BoxGeometry(0.1, 0.07, 0.24),
  hatBrim: new THREE.CylinderGeometry(0.2, 0.2, 0.015, 24),
  hatCrown: new THREE.CylinderGeometry(0.115, 0.13, 0.13, 20),
  hatBand: new THREE.CylinderGeometry(0.131, 0.131, 0.03, 20),
  hair: new THREE.SphereGeometry(0.122, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  hairLong: new THREE.CapsuleGeometry(0.12, 0.25, 4, 12),
  lapel: new THREE.BoxGeometry(0.16, 0.3, 0.02),
  tie: new THREE.BoxGeometry(0.04, 0.26, 0.015),
  skirt: new THREE.CylinderGeometry(0.17, 0.34, 0.75, 20, 1, true),
  coat: new THREE.CylinderGeometry(0.21, 0.27, 0.62, 16, 1, true),
  glasses: new THREE.BoxGeometry(0.17, 0.035, 0.02),
  cigar: new THREE.CylinderGeometry(0.009, 0.009, 0.11, 6),
  ember: new THREE.SphereGeometry(0.011, 6, 4),
  tray: new THREE.CylinderGeometry(0.2, 0.2, 0.015, 20),
  eye: new THREE.SphereGeometry(0.012, 6, 4),
};

function part(g, m, parent, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  parent.add(o);
  return o;
}
function joint(parent, x, y, z) { const j = new THREE.Bone(); j.position.set(x, y, z); parent.add(j); return j; }

/**
 * opts:
 *  suit, shirt, tie, pants, skin, hair, hat(bool|color), dress(color), coat(color),
 *  glasses, cigar, tray, height(1=1.8m), build(宽度系数), pinstripe
 */
export class Humanoid {
  constructor(opts = {}) {
    this.opts = opts;
    const o = {
      suit: 0x111114, shirt: 0xf2efe6, tie: 0x8a0d12, pants: null,
      skin: SKIN[Math.floor(Math.random() * SKIN.length)], hair: 0x1a120c,
      height: 1, build: 1, ...opts,
    };
    o.pants = o.pants ?? o.suit;
    this.root = new THREE.Group();
    this.root.userData.humanoid = this;
    const s = o.height;
    this.body = joint(this.root, 0, 0, 0);
    this.body.scale.set(o.build, s, o.build);

    const suitM = mat(o.suit, 0.55);
    const pantsM = mat(o.pants, 0.6);
    const skinM = mat(o.skin, 0.55);
    const shirtM = mat(o.shirt, 0.7);
    const shoeM = mat(0x050505, 0.25, 0.3);

    // 骨盆
    this.hips = joint(this.body, 0, 0.95, 0);
    if (!o.dress) part(geo.pelvis, pantsM, this.hips, 0, 0.02, 0).rotation.z = Math.PI / 2;
    // 躯干
    this.spine = joint(this.hips, 0, 0.08, 0);
    const torso = part(geo.torso, o.dress ? mat(o.dress, 0.45, 0.1) : suitM, this.spine, 0, 0.27, 0);
    torso.scale.set(1.05, 1, 0.72);
    if (!o.dress) {
      // 衬衫 V 区 + 领带 + 翻领
      const v = part(new THREE.BoxGeometry(0.12, 0.2, 0.02), shirtM, this.spine, 0, 0.42, 0.115);
      v.rotation.x = -0.12;
      if (o.tie !== null) part(geo.tie, mat(o.tie, 0.4), this.spine, 0, 0.36, 0.128).rotation.x = -0.1;
      const l1 = part(geo.lapel, suitM, this.spine, -0.07, 0.38, 0.12); l1.rotation.set(-0.1, 0, -0.32);
      const l2 = part(geo.lapel, suitM, this.spine, 0.07, 0.38, 0.12); l2.rotation.set(-0.1, 0, 0.32);
      if (o.pinstripe) {
        for (let i = -3; i <= 3; i++) {
          const st = part(new THREE.BoxGeometry(0.004, 0.42, 0.005), mat(0x6a6a70, 0.5), this.spine, i * 0.045, 0.27, 0.124);
          st.castShadow = false;
        }
      }
    } else {
      // 裙摆
      this.skirt = joint(this.hips, 0, 0, 0);
      part(geo.skirt, mat(o.dress, 0.45, 0.1), this.skirt, 0, -0.36, 0);
      // 项链
      const neck = part(new THREE.TorusGeometry(0.075, 0.008, 6, 20), mat(0xffd27a, 0.2, 1), this.spine, 0, 0.5, 0.02);
      neck.rotation.x = Math.PI / 2 + 0.3;
    }
    if (o.coat) {
      this.coatMesh = joint(this.hips, 0, 0, 0);
      part(geo.coat, mat(o.coat, 0.7), this.coatMesh, 0, -0.18, 0).scale.set(1, 1, 0.8);
      const cu = part(geo.torso, mat(o.coat, 0.7), this.spine, 0, 0.27, -0.005);
      cu.scale.set(1.12, 1.02, 0.8);
    }
    // 头颈
    this.neck = joint(this.spine, 0, 0.53, 0);
    part(geo.neck, skinM, this.neck, 0, 0.04, 0);
    this.head = joint(this.neck, 0, 0.13, 0);
    const h = part(geo.head, skinM, this.head, 0, 0.04, 0);
    h.scale.set(0.92, 1.08, 1);
    const eyeM = mat(0x111111, 0.3);
    part(geo.eye, eyeM, this.head, -0.04, 0.06, 0.1).castShadow = false;
    part(geo.eye, eyeM, this.head, 0.04, 0.06, 0.1).castShadow = false;
    if (o.hairStyle === 'long') {
      part(geo.hair, mat(o.hair, 0.6), this.head, 0, 0.05, -0.005);
      const hl = part(geo.hairLong, mat(o.hair, 0.6), this.head, 0, -0.08, -0.06);
      hl.scale.set(1.1, 1, 0.6);
    } else if (o.hairStyle !== 'bald') {
      part(geo.hair, mat(o.hair, 0.5), this.head, 0, 0.06, -0.012);
    }
    if (o.hat) {
      const hatC = typeof o.hat === 'number' ? o.hat : 0x111111;
      const hg = joint(this.head, 0, 0.15, -0.005); hg.rotation.x = -0.08;
      part(geo.hatBrim, mat(hatC, 0.65), hg, 0, 0, 0);
      part(geo.hatCrown, mat(hatC, 0.65), hg, 0, 0.07, 0);
      part(geo.hatBand, mat(o.hatBand ?? 0x2a0a0a, 0.5), hg, 0, 0.025, 0);
    }
    if (o.glasses) {
      const gl = part(geo.glasses, mat(0x050505, 0.1, 0.8), this.head, 0, 0.06, 0.112);
      gl.castShadow = false;
    }
    if (o.mustache) part(new THREE.BoxGeometry(0.07, 0.015, 0.02), mat(o.hair, 0.6), this.head, 0, -0.005, 0.11);

    // 手臂
    const armM = o.dress ? skinM : (o.coat ? mat(o.coat, 0.7) : suitM);
    this.arms = [-1, 1].map(side => {
      const sh = joint(this.spine, side * 0.215, 0.47, 0);
      part(geo.upperArm, armM, sh, 0, -0.15, 0);
      const el = joint(sh, 0, -0.3, 0);
      part(geo.foreArm, armM, el, 0, -0.13, 0);
      if (!o.dress) part(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), shirtM, el, 0, -0.27, 0);
      const hand = joint(el, 0, -0.3, 0);
      part(geo.hand, skinM, hand, 0, 0, 0).scale.set(0.9, 1.2, 0.7);
      return { sh, el, hand };
    });
    // 腿
    this.legs = [-1, 1].map(side => {
      const hip = joint(this.hips, side * 0.095, -0.02, 0);
      const legM = o.dress ? skinM : pantsM;
      part(geo.thigh, legM, hip, 0, -0.22, 0);
      const kn = joint(hip, 0, -0.44, 0);
      part(geo.shin, legM, kn, 0, -0.22, 0);
      const ft = joint(kn, 0, -0.46, 0);
      part(geo.shoe, o.dress ? mat(0x8a0d12, 0.3, 0.2) : shoeM, ft, 0, -0.015, 0.05);
      return { hip, kn, ft };
    });

    // 道具
    if (o.cigar) {
      const hand = this.arms[1].hand;
      const cg = part(geo.cigar, mat(0x4a2a14, 0.8), hand, 0, -0.03, 0.06);
      cg.rotation.x = Math.PI / 2;
      this.ember = new THREE.Mesh(geo.ember, new THREE.MeshBasicMaterial({ color: 0xff5a1a }));
      this.ember.position.set(0, -0.03, 0.12); this.ember.userData.keep = true; hand.add(this.ember);
    }
    if (o.tray) {
      const hand = this.arms[1].hand;
      const t = part(geo.tray, mat(0xd4a64a, 0.25, 1), hand, 0, 0.02, 0.12);
      for (let i = 0; i < 3; i++) {
        const gl = part(new THREE.CylinderGeometry(0.03, 0.012, 0.12, 8), mat(0xffd27a, 0.1, 0.2), t, -0.08 + i * 0.08, 0.07, (i % 2) * 0.05);
        gl.castShadow = false;
      }
    }
    if (o.gun) {
      const hand = this.arms[1].hand;
      const gun = part(new THREE.BoxGeometry(0.03, 0.05, 0.16), mat(0x1a1a1a, 0.3, 0.8), hand, 0, -0.03, 0.06);
      this.gun = gun;
    }

    this._skin();
    this.state = { anim: 'idle', phase: Math.random() * 10, speed: 0, blend: 0, t: Math.random() * 100 };
    this.anim = 'idle';
    this.walkPhase = 0;
  }

  setAnim(a) { this.anim = a; }

  // 把所有刚体部件烘焙进一个蒙皮网格（每个部件 100% 绑定到所在关节）
  _skin() {
    this.root.updateMatrixWorld(true);
    const bones = [];
    this.root.traverse((o) => { if (o.isBone) bones.push(o); });
    const parts = [];
    this.root.traverse((o) => { if (o.isMesh && !o.userData.keep) parts.push(o); });
    const geos = [];
    for (const p of parts) {
      let b = p.parent; while (b && !b.isBone) b = b.parent;
      const bi = bones.indexOf(b);
      const g = p.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(p.matrixWorld);
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      const c = p.material.color;
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      geos.push(g);
    }
    for (const p of parts) p.parent.remove(p);
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.SkinnedMesh(merged, SKIN_MAT);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.root.add(mesh);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius *= 1.35;
    this.mesh = mesh;
  }

  // 重置关节
  _reset() {
    this.spine.rotation.set(0, 0, 0); this.neck.rotation.set(0, 0, 0); this.head.rotation.set(0, 0, 0);
    this.hips.position.y = 0.95; this.hips.rotation.set(0, 0, 0);
    for (const a of this.arms) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); a.hand.rotation.set(0, 0, 0); }
    for (const l of this.legs) { l.hip.rotation.set(0, 0, 0); l.kn.rotation.set(0, 0, 0); l.ft.rotation.set(0, 0, 0); }
  }

  update(dt, speed = 0) {
    const st = this.state;
    st.t += dt;
    const t = st.t;
    this._reset();
    const [L, Rr] = this.arms;
    const [LL, RL] = this.legs;
    const breath = Math.sin(t * 1.6) * 0.015;
    this.spine.rotation.x = breath;
    // 手臂自然下垂（轻微外展）
    L.sh.rotation.z = -0.08; Rr.sh.rotation.z = 0.08;
    L.el.rotation.x = -0.15; Rr.el.rotation.x = -0.15;

    switch (this.anim) {
      case 'walk': {
        const k = Math.min(1, speed / 3);
        const run = Math.max(0, (speed - 3.5) / 3);
        this.walkPhase += dt * (speed * 2.4 + 1);
        const p = this.walkPhase;
        const amp = 0.55 * k + run * 0.35;
        LL.hip.rotation.x = Math.sin(p) * amp;
        RL.hip.rotation.x = -Math.sin(p) * amp;
        LL.kn.rotation.x = Math.max(0, -Math.sin(p + 1.2)) * (0.9 * k + run * 0.6);
        RL.kn.rotation.x = Math.max(0, Math.sin(p + 1.2)) * (0.9 * k + run * 0.6);
        L.sh.rotation.x = -Math.sin(p) * amp * 0.8;
        Rr.sh.rotation.x = Math.sin(p) * amp * 0.8;
        L.el.rotation.x = -0.3 - run * 0.9; Rr.el.rotation.x = -0.3 - run * 0.9;
        this.hips.position.y = 0.95 - Math.abs(Math.cos(p)) * 0.03 * k - run * 0.04;
        this.hips.rotation.y = Math.sin(p) * 0.08 * k;
        this.spine.rotation.y = -Math.sin(p) * 0.12 * k;
        this.spine.rotation.x = 0.04 + run * 0.18;
        if (this.opts.tray) { Rr.sh.rotation.x = -0.9; Rr.el.rotation.x = -0.9; Rr.sh.rotation.z = 0.15; }
        if (this.opts.gun) { Rr.sh.rotation.x = -0.25; }
        break;
      }
      case 'sit': {
        this.hips.position.y = this.sitH ?? 0.86;
        LL.hip.rotation.x = -1.5; RL.hip.rotation.x = -1.45;
        LL.kn.rotation.x = 1.5; RL.kn.rotation.x = 1.4;
        L.sh.rotation.x = -0.7; Rr.sh.rotation.x = -0.75;
        L.el.rotation.x = -0.7; Rr.el.rotation.x = -0.6;
        this.spine.rotation.x = 0.12 + breath;
        this.head.rotation.y = Math.sin(t * 0.4 + st.phase) * 0.3;
        // 偶尔丢筹码
        const k = Math.max(0, Math.sin(t * 0.9 + st.phase * 3));
        Rr.sh.rotation.x -= k * k * 0.3;
        break;
      }
      case 'sitBoss': {
        this.hips.position.y = 0.72;
        LL.hip.rotation.x = -1.45; RL.hip.rotation.x = -1.55;
        LL.hip.rotation.z = 0.15; RL.hip.rotation.z = -0.1;
        LL.kn.rotation.x = 1.45; RL.kn.rotation.x = 1.5;
        this.spine.rotation.x = -0.12;
        L.sh.rotation.set(-0.5, 0, -0.35); L.el.rotation.x = -0.6;
        // 抽雪茄
        const c = (Math.sin(t * 0.45) + 1) / 2;
        const puff = c > 0.85 ? (c - 0.85) / 0.15 : 0;
        Rr.sh.rotation.set(-0.5 - puff * 0.7, 0, 0.3 + puff * 0.1);
        Rr.el.rotation.x = -1.2 - puff * 0.9;
        this.head.rotation.x = -puff * 0.1;
        this.head.rotation.y = Math.sin(t * 0.25) * 0.2;
        if (this.ember) this.ember.material.color.setHSL(0.04, 1, 0.45 + puff * 0.3);
        break;
      }
      case 'deal': {
        const c = t * 2.2 + st.phase;
        L.sh.rotation.x = -0.9 + Math.sin(c) * 0.25; L.el.rotation.x = -0.5;
        Rr.sh.rotation.x = -0.8 + Math.sin(c + 2) * 0.35; Rr.el.rotation.x = -0.6 + Math.cos(c) * 0.25;
        Rr.sh.rotation.z = 0.2 + Math.sin(c * 0.5) * 0.25;
        this.spine.rotation.x = 0.18;
        this.head.rotation.x = 0.25;
        this.head.rotation.y = Math.sin(t * 0.6) * 0.35;
        break;
      }
      case 'guard': {
        // 双手交叠于身前
        L.sh.rotation.set(-0.35, 0, 0.25); L.el.rotation.x = -1.0;
        Rr.sh.rotation.set(-0.35, 0, -0.25); Rr.el.rotation.x = -1.0;
        L.hand.rotation.z = 0.5; Rr.hand.rotation.z = -0.5;
        LL.hip.rotation.z = -0.06; RL.hip.rotation.z = 0.06;
        this.head.rotation.y = Math.sin(t * 0.3 + st.phase) * 0.5;
        break;
      }
      case 'smoke': {
        const c = (Math.sin(t * 0.6 + st.phase) + 1) / 2;
        const puff = c > 0.7 ? (c - 0.7) / 0.3 : 0;
        Rr.sh.rotation.set(-0.3 - puff * 0.9, 0, 0.1 + puff * 0.2);
        Rr.el.rotation.x = -1.3 - puff * 0.8;
        L.sh.rotation.z = -0.15; L.el.rotation.x = -0.25;
        this.hips.rotation.z = 0.04;
        LL.hip.rotation.z = -0.1;
        this.head.rotation.y = Math.sin(t * 0.2 + st.phase) * 0.4;
        if (this.ember) this.ember.material.color.setHSL(0.04, 1, 0.4 + puff * 0.35);
        break;
      }
      case 'lean': {
        this.spine.rotation.x = 0.35;
        L.sh.rotation.x = -1.0; Rr.sh.rotation.x = -1.1;
        L.el.rotation.x = -0.6; Rr.el.rotation.x = -0.5;
        RL.hip.rotation.x = 0.15; RL.kn.rotation.x = 0.2;
        this.head.rotation.y = Math.sin(t * 0.5 + st.phase) * 0.3;
        break;
      }
      case 'cheer': {
        const c = t * 5 + st.phase;
        L.sh.rotation.set(-2.6 + Math.sin(c) * 0.3, 0, -0.3); Rr.sh.rotation.set(-2.6 + Math.cos(c) * 0.3, 0, 0.3);
        L.el.rotation.x = -0.4; Rr.el.rotation.x = -0.4;
        this.hips.position.y = 0.95 + Math.abs(Math.sin(c)) * 0.06;
        this.head.rotation.x = -0.2;
        break;
      }
      case 'sing': {
        const c = t * 2.1;
        this.hips.rotation.z = Math.sin(c) * 0.07;
        this.hips.position.x = Math.sin(c) * 0.03;
        this.spine.rotation.z = -Math.sin(c) * 0.06;
        Rr.sh.rotation.set(-1.15, 0, 0.1); Rr.el.rotation.x = -1.45;
        L.sh.rotation.set(-0.4 + Math.sin(c * 0.5) * 0.4, 0, -0.5 - Math.sin(c * 0.5) * 0.3); L.el.rotation.x = -0.5;
        this.head.rotation.x = -0.1 + Math.sin(c * 0.5) * 0.08;
        this.head.rotation.z = Math.sin(c) * 0.08;
        LL.hip.rotation.x = Math.sin(c) * 0.08; LL.kn.rotation.x = 0.15;
        break;
      }
      case 'dance': {
        const c = t * 4.13;
        this.hips.position.y = 0.92 + Math.abs(Math.sin(c)) * 0.04;
        this.hips.rotation.y = Math.sin(c * 0.5) * 0.3;
        this.spine.rotation.z = Math.sin(c) * 0.1;
        L.sh.rotation.set(-1.2 + Math.sin(c) * 0.5, 0, -0.4); Rr.sh.rotation.set(-1.2 - Math.sin(c) * 0.5, 0, 0.4);
        L.el.rotation.x = -1.2; Rr.el.rotation.x = -1.2;
        LL.kn.rotation.x = Math.max(0, Math.sin(c)) * 0.4; RL.kn.rotation.x = Math.max(0, -Math.sin(c)) * 0.4;
        break;
      }
      case 'count': {
        // 站着点钞
        this.spine.rotation.x = 0.32;
        this.hips.rotation.x = 0.08;
        this.head.rotation.x = 0.45;
        const c = t * 9;
        L.sh.rotation.set(-0.9, 0, 0.25); L.el.rotation.x = -0.9;
        Rr.sh.rotation.set(-0.9 + Math.sin(c) * 0.08, 0, -0.2); Rr.el.rotation.x = -1.0 + Math.cos(c) * 0.1;
        break;
      }
      case 'tray': {
        Rr.sh.rotation.set(-0.9, 0, 0.15); Rr.el.rotation.x = -0.9;
        this.head.rotation.y = Math.sin(t * 0.4 + st.phase) * 0.3;
        break;
      }
      default: { // idle
        this.head.rotation.y = Math.sin(t * 0.35 + st.phase) * 0.35;
        this.hips.rotation.z = Math.sin(t * 0.5 + st.phase) * 0.02;
        if (this.opts.tray) { Rr.sh.rotation.set(-0.9, 0, 0.15); Rr.el.rotation.x = -0.9; }
        if (this.opts.cigar) {
          const c = (Math.sin(t * 0.6 + st.phase) + 1) / 2;
          const puff = c > 0.75 ? (c - 0.75) / 0.25 : 0;
          Rr.sh.rotation.set(-0.25 - puff * 0.9, 0, 0.1 + puff * 0.2);
          Rr.el.rotation.x = -1.2 - puff * 0.8;
        }
      }
    }
    if (this.skirt) this.skirt.rotation.y = this.hips.rotation.y * -0.5;
    if (this.coatMesh) this.coatMesh.rotation.x = Math.min(0.3, speed * 0.04);
  }
}
