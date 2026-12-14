// 道具工厂：赌桌、轮盘、老虎机、吊灯、吧台、钱堆、老爷车……
import * as THREE from 'three';
import { mats, emissive } from './materials.js';
import {
  rouletteLayoutTex, rouletteWheelTex, ROULETTE_ORDER, blackjackTex, makeSlotScreen,
  neonTextTex, cardBackTex, billTex, rng,
} from './textures.js';
import { CONFIG } from '../config.js';

const TAU = Math.PI * 2;
const R = rng(42);

function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

// ------------------------------------------------------------ 筹码堆 ----------
const CHIP_COLORS = [0xb3121b, 0x111111, 0x1f4fb0, 0x0f7a3a, 0xe8dcc0, 0x6a1a8a];
const chipMats = CHIP_COLORS.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.1 }));
export function chipStack(parent, x, y, z, n = 8, color = null) {
  const h = n * 0.0065;
  const mat = chipMats[color ?? Math.floor(R() * chipMats.length)];
  const m = mesh(new THREE.CylinderGeometry(0.022, 0.022, h, 14), mat, x, y + h / 2, z, parent);
  return m;
}
export function chipPile(parent, cx, y, cz, spread = 0.25, stacks = 6) {
  for (let i = 0; i < stacks; i++) {
    chipStack(parent, cx + (R() - 0.5) * spread, y, cz + (R() - 0.5) * spread, 3 + Math.floor(R() * 14));
  }
}

// ------------------------------------------------------------ 扑克牌 ----------
const cardGeo = new THREE.BoxGeometry(0.063, 0.002, 0.088);
const cardFront = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.6 });
const cardBack = new THREE.MeshStandardMaterial({ map: cardBackTex(), roughness: 0.6 });
export function card(parent, x, y, z, ry = 0, faceUp = true) {
  const m = mesh(cardGeo, faceUp ? cardFront : cardBack, x, y + 0.001, z, parent);
  m.rotation.y = ry; m.castShadow = false;
  return m;
}

// ------------------------------------------------------------ 凳子 / 椅子 -----
export function stool(parent, x, z, ry = 0, h = 0.72) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(g);
  mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.09, 18), M.leatherRed, 0, h, 0, g);
  mesh(new THREE.CylinderGeometry(0.03, 0.03, h, 8), M.gold, 0, h / 2, 0, g);
  mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 18), M.gold, 0, 0.015, 0, g);
  mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 20), M.gold, 0, h * 0.4, 0, g).rotation.x = Math.PI / 2;
  return g;
}

export function armchair(parent, x, z, ry = 0, mat = null) {
  const M = mats();
  const m = mat || M.leatherRed;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(g);
  mesh(new THREE.BoxGeometry(0.8, 0.42, 0.75), m, 0, 0.21, 0, g);
  mesh(new THREE.BoxGeometry(0.8, 0.75, 0.16), m, 0, 0.62, -0.32, g);
  mesh(new THREE.BoxGeometry(0.14, 0.3, 0.75), m, -0.38, 0.55, 0, g);
  mesh(new THREE.BoxGeometry(0.14, 0.3, 0.75), m, 0.38, 0.55, 0, g);
  return g;
}

// ------------------------------------------------------------ 轮盘赌桌 --------
export function rouletteTable(world, x, z, ry = 0, sfx) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);

  // 桌体
  const top = mesh(new THREE.BoxGeometry(4.4, 0.12, 2.1), M.wood, 0, 0.86, 0, g);
  top.castShadow = true;
  mesh(new THREE.BoxGeometry(4.0, 0.8, 1.7), M.woodDark, 0, 0.4, 0, g);
  mesh(new THREE.BoxGeometry(4.5, 0.06, 2.2), M.gold, 0, 0.93, 0, g);
  const felt = mesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshStandardMaterial({ map: rouletteLayoutTex(), roughness: 0.92 }), 0.6, 0.962, 0, g);
  felt.rotation.x = -Math.PI / 2; felt.castShadow = false;

  // 转盘
  const wheelBase = new THREE.Group(); wheelBase.position.set(-1.45, 0.96, 0); g.add(wheelBase);
  mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.16, 48, 1, true), M.wood, 0, 0.05, 0, wheelBase);
  mesh(new THREE.TorusGeometry(0.62, 0.025, 8, 48), M.gold, 0, 0.13, 0, wheelBase).rotation.x = Math.PI / 2;
  const bowl = mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.05, 48), M.woodDark, 0, 0.0, 0, wheelBase);
  bowl.castShadow = false;
  const wheel = new THREE.Group(); wheel.position.y = 0.04; wheel.userData.dynamic = true; wheelBase.add(wheel);
  const disc = mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshStandardMaterial({ map: rouletteWheelTex(), roughness: 0.35, metalness: 0.2 }), 0, 0, 0, wheel);
  disc.rotation.x = -Math.PI / 2;
  const turret = mesh(new THREE.ConeGeometry(0.07, 0.16, 16), M.goldBright, 0, 0.08, 0, wheel);
  for (let i = 0; i < 4; i++) {
    const arm = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), M.goldBright, 0, 0.11, 0, wheel);
    arm.rotation.z = Math.PI / 2; arm.rotation.y = i * Math.PI / 4;
  }
  turret.castShadow = false;
  const ballPivot = new THREE.Group(); ballPivot.position.y = 0.06; ballPivot.userData.dynamic = true; wheelBase.add(ballPivot);
  const ball = mesh(new THREE.SphereGeometry(0.018, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.3 }), 0, 0, -0.56, ballPivot);

  // 桌面筹码
  chipPile(g, 0.4, 0.962, 0.2, 0.9, 10);
  chipPile(g, 1.6, 0.962, -0.3, 0.4, 5);

  world.addBox(x - (ry ? 1.1 : 2.25), x + (ry ? 1.1 : 2.25), z - (ry ? 2.25 : 1.1), z + (ry ? 2.25 : 1.1));

  // 状态机
  const step = TAU / ROULETTE_ORDER.length;
  const st = { W: 0, B: 0, wVel: 0.6, bVel: 0, ballR: 0.56, spinning: false, locked: -1, t: 0, onDone: null, tickAcc: 0 };
  const api = {
    group: g,
    get spinning() { return st.spinning; },
    spin(onDone) {
      if (st.spinning) return false;
      st.spinning = true; st.locked = -1; st.t = 0;
      st.wVel = 2.4; st.bVel = 11 + R() * 3; st.ballR = 0.56; st.onDone = onDone;
      sfx?.('rouletteStart');
      return true;
    },
  };
  world.onUpdate((dt) => {
    st.W += st.wVel * dt;
    if (st.spinning) {
      st.t += dt;
      st.wVel = Math.max(0.6, st.wVel - 0.18 * dt);
      if (st.locked < 0) {
        st.bVel *= Math.exp(-0.42 * dt);
        st.B -= st.bVel * dt;
        // 球速降低后掉入内圈
        if (st.bVel < 4) st.ballR = THREE.MathUtils.lerp(st.ballR, 0.4, dt * 2.2);
        st.tickAcc += st.bVel * dt;
        if (st.bVel < 5 && st.tickAcc > step * 2) { st.tickAcc = 0; sfx?.('rouletteTick'); }
        if (st.bVel < 1.3) {
          let rel = ((st.W - st.B) % TAU + TAU) % TAU;
          st.locked = Math.round(rel / step) % ROULETTE_ORDER.length;
          sfx?.('rouletteDrop');
        }
      } else {
        st.ballR = THREE.MathUtils.lerp(st.ballR, 0.38, dt * 4);
        st.B = st.W - st.locked * step;
        if (st.t > 0) {
          st.spinning = false;
          const num = ROULETTE_ORDER[st.locked];
          setTimeout(() => st.onDone?.(num), 600);
        }
      }
    } else if (st.locked >= 0) {
      st.B = st.W - st.locked * step;
    } else {
      st.B = st.W; // 待机时球静止在 0 号格
      st.ballR = 0.38;
    }
    wheel.rotation.y = st.W;
    ballPivot.rotation.y = st.B;
    ball.position.z = -st.ballR;
    ball.position.y = st.locked >= 0 || !st.spinning ? 0.0 : 0.02 + (st.ballR - 0.4) * 0.3;
  });
  return api;
}

// ------------------------------------------------------------ 21 点桌 ---------
// 半圆桌：弧形边（-z 侧）坐玩家，平直边（+z 侧）站荷官
export function blackjackTable(world, x, z, ry = 0) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  const r = 1.35;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0); shape.absarc(0, 0, r, Math.PI, TAU, false); shape.lineTo(-r, 0);
  const topGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 32 });
  topGeo.rotateX(Math.PI / 2);
  mesh(topGeo, M.leatherBlack, 0, 0.91, 0, g);
  const feltGeo = new THREE.CircleGeometry(r - 0.1, 40, Math.PI, Math.PI);
  const bjMat = new THREE.MeshStandardMaterial({ map: blackjackTex(), roughness: 0.9 });
  const fm = mesh(feltGeo, bjMat, 0, 0.953, 0, g); fm.rotation.x = -Math.PI / 2; fm.rotation.z = Math.PI; fm.castShadow = false;
  mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.86, 20, 1, false, Math.PI / 2, Math.PI), M.woodDark, 0, 0.43, -0.02, g);
  const Y = 0.955;
  // 发牌器 & 筹码架（靠近荷官的平直边）
  mesh(new THREE.BoxGeometry(0.16, 0.1, 0.25), M.black, 0.8, Y, -0.22, g);
  mesh(new THREE.BoxGeometry(0.7, 0.04, 0.18), M.black, 0, Y, -0.14, g);
  for (let i = 0; i < 6; i++) chipStack(g, -0.28 + i * 0.11, Y + 0.02, -0.14, 14, i);
  card(g, -0.05, Y, -0.45, 0, true); card(g, 0.03, Y + 0.002, -0.43, 0.2, false);
  const seats = [];
  for (let s = 0; s < 5; s++) {
    const a = Math.PI + 0.45 + s * 0.55;
    const cx = Math.cos(a) * 0.95, cz = Math.sin(a) * 0.95;
    card(g, cx, Y, cz, -a + Math.PI / 2 + 0.1);
    card(g, cx + 0.03, Y + 0.002, cz + 0.02, -a + Math.PI / 2 - 0.15);
    chipStack(g, cx * 1.13, Y, cz * 1.13, 4 + s);
    const sx = Math.cos(a) * 1.78, sz = Math.sin(a) * 1.78;
    const yaw = Math.atan2(-sx, -sz);
    stool(g, sx, sz, yaw);
    seats.push({ local: new THREE.Vector3(sx, 0, sz), ry: yaw });
  }
  const c = new THREE.Vector3(0, 0, -0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  world.addCircle(x + c.x, z + c.z, 1.15);
  return { group: g, seats, dealer: { local: new THREE.Vector3(0, 0, 0.5), ry: Math.PI } };
}

// ------------------------------------------------------------ 德州扑克桌 ------
export function pokerTable(world, x, z, ry = 0, { vip = false } = {}) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  const rim = mesh(new THREE.CylinderGeometry(1, 1, 0.12, 40), vip ? M.leatherRed : M.leatherBlack, 0, 0.88, 0, g);
  rim.scale.set(1.7, 1, 1);
  const f = mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.02, 40), vip ? new THREE.MeshStandardMaterial({ color: 0x3a0610, roughness: 0.95 }) : M.felt, 0, 0.95, 0, g);
  f.scale.set(1.7, 1, 1); f.castShadow = false;
  const ring = mesh(new THREE.TorusGeometry(0.93, 0.02, 6, 48), M.gold, 0, 0.95, 0, g);
  ring.rotation.x = Math.PI / 2; ring.scale.set(1.7, 1, 1);
  mesh(new THREE.CylinderGeometry(0.35, 0.6, 0.85, 20), M.woodDark, 0, 0.42, 0, g);
  // 公共牌
  for (let i = 0; i < 5; i++) card(g, -0.3 + i * 0.15, 0.96, 0, 0);
  chipPile(g, 0, 0.96, 0.25, 0.3, 8);
  const seats = [];
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * TAU + Math.PI / 6;
    const sx = Math.cos(a) * 1.95, sz = Math.sin(a) * 1.15;
    const cx = Math.cos(a) * 1.25, cz = Math.sin(a) * 0.68;
    card(g, cx, 0.96, cz, -a, false); card(g, cx + 0.04, 0.962, cz + 0.02, -a + 0.2, false);
    chipPile(g, cx * 0.85, 0.96, cz * 0.85, 0.12, 3);
    const yaw = Math.atan2(-sx, -sz);
    if (vip) armchair(g, sx * 1.05, sz * 1.08, yaw, M.leatherBlack); else stool(g, sx, sz, yaw);
    seats.push({ local: new THREE.Vector3(sx, 0, sz), ry: yaw });
  }
  // 烟灰缸 + 雪茄
  mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.04, 16), M.glass, 0.5, 0.96, -0.3, g);
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), new THREE.MeshStandardMaterial({ color: 0x4a2a14 }), 0.5, 0.99, -0.3, g).rotation.z = Math.PI / 2;
  world.addCircle(x, z, 1.55);
  return { group: g, seats };
}

// ------------------------------------------------------------ 老虎机 ----------
const SYMBOLS = ['7', '♦', 'BAR', '♠', '♥', '$'];
const SLOT_BODY = [0x5a0a10, 0x0d0c10, 0x1a1030].map(c => new THREE.MeshStandardMaterial({ color: c, metalness: 0.7, roughness: 0.3 }));
const BULB_GEO = new THREE.SphereGeometry(0.022, 6, 6);
const SLOT_BULBS = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0xffd27a }));
const SLOT_SIGN_GEO = new THREE.PlaneGeometry(0.76, 0.3);
const SLOT_SIGNS = [['LUCKY 7', '#ff2a6d'], ['JACKPOT', '#ffb547'], ['$ $ $', '#29e3ff'], ['DIAMOND', '#ff2a6d'], ['RED 777', '#ffb547']].map(([txt, col]) => {
  const m = new THREE.MeshBasicMaterial({ map: neonTextTex(txt, { color: col, font: '900 190px Georgia, serif', w: 1024, h: 400 }), transparent: true });
  m.color.setScalar(1.4);
  return m;
});
let slotBulbFast = 0;
const SYMBOL_COLORS = { '7': '#ff2a3a', '♦': '#ffb547', 'BAR': '#e8dcc0', '♠': '#29e3ff', '♥': '#ff2a6d', '$': '#7dff8a' };
export function slotMachine(world, x, z, ry = 0, seed = 0) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  const body = SLOT_BODY[seed % 3];
  mesh(new THREE.BoxGeometry(0.8, 1.0, 0.7), body, 0, 0.5, 0, g);
  mesh(new THREE.BoxGeometry(0.78, 0.9, 0.5), body, 0, 1.45, -0.08, g);
  mesh(new THREE.BoxGeometry(0.84, 0.05, 0.74), M.gold, 0, 1.0, 0, g);
  // 屏幕
  const scr = makeSlotScreen();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.4), new THREE.MeshBasicMaterial({ map: scr.tex, color: 0x9a9a9a }));
  screen.position.set(0, 1.42, 0.175); g.add(screen);
  // 顶部灯牌
  mesh(new THREE.BoxGeometry(0.8, 0.34, 0.36), body, 0, 2.07, -0.1, g);
  mesh(new THREE.BoxGeometry(0.84, 0.04, 0.4), M.gold, 0, 2.25, -0.1, g);
  const topMat = SLOT_SIGNS[seed % SLOT_SIGNS.length];
  const topSign = new THREE.Mesh(SLOT_SIGN_GEO, topMat);
  topSign.position.set(0, 2.07, 0.085); g.add(topSign);
  // 跑马灯
  // 跑马灯：全场共享 3 组材质轮流亮（省 draw call）
  const bulbs = SLOT_BULBS;
  for (let i = 0; i < 10; i++) {
    const b = mesh(BULB_GEO, bulbs[i % 3], -0.36 + (i % 5) * 0.18, i < 5 ? 1.68 : 1.14, 0.18, g);
    b.castShadow = false;
  }
  // 拉杆
  const lever = new THREE.Group(); lever.position.set(0.44, 1.2, 0); lever.userData.dynamic = true; g.add(lever);
  mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 8), M.chrome, 0, 0.22, 0, lever);
  mesh(new THREE.SphereGeometry(0.045, 12, 10), M.redLamp, 0, 0.46, 0, lever);
  // 按钮面板
  mesh(new THREE.BoxGeometry(0.7, 0.05, 0.22), M.black, 0, 1.02, 0.25, g);
  for (let i = 0; i < 4; i++) mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 10), emissive([0xff2a3a, 0xffb547, 0x7dff8a, 0x29e3ff][i], 2), -0.22 + i * 0.15, 1.05, 0.25, g);

  const rr = rng(seed + 100);
  const st = { reels: [0, 1, 2].map(() => Math.floor(rr() * SYMBOLS.length)), offs: [0, 0, 0], spinning: false, t: 0, stopAt: [0, 0, 0], final: null, cb: null, lever: 0, win: 0 };
  function draw() {
    const c = scr.ctx, w = 256, h = 160;
    const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#120408'); bg.addColorStop(0.5, '#2a0a12'); bg.addColorStop(1, '#120408');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const cx = 44 + i * 84;
      c.fillStyle = '#f4ead2'; c.fillRect(cx - 36, 18, 72, 124);
      for (let k = -1; k <= 1; k++) {
        const idx = ((st.reels[i] + k) % SYMBOLS.length + SYMBOLS.length) % SYMBOLS.length;
        const y = 80 + k * 46 + st.offs[i] * 46;
        const s = SYMBOLS[idx];
        c.font = s === 'BAR' ? 'bold 22px Georgia' : 'bold 40px Georgia';
        c.fillStyle = SYMBOL_COLORS[s] === '#e8dcc0' ? '#222' : SYMBOL_COLORS[s];
        c.fillText(s, cx, y);
      }
      const grad = c.createLinearGradient(0, 18, 0, 142);
      grad.addColorStop(0, 'rgba(0,0,0,0.6)'); grad.addColorStop(0.3, 'rgba(0,0,0,0)'); grad.addColorStop(0.7, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.6)');
      c.fillStyle = grad; c.fillRect(cx - 36, 18, 72, 124);
    }
    c.strokeStyle = st.win ? '#ffd27a' : 'rgba(255,42,58,0.8)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(4, 80); c.lineTo(w - 4, 80); c.stroke();
    scr.tex.needsUpdate = true;
  }
  draw();

  let blinkT = rr() * 10;
  world.onUpdate((dt, t) => {
    blinkT += dt;
    const fast = st.spinning || st.win > 0;
    if (fast) slotBulbFast = 0.3;
    if (seed === 0) {
      slotBulbFast -= dt;
      const k = Math.floor(t * (slotBulbFast > 0 ? 12 : 3));
      bulbs.forEach((m, i) => m.color.setHex(((i + k) % 3 === 0) ? 0xffe6b0 : (slotBulbFast > 0 ? 0xb01020 : 0x4a3010)));
    }
    if (st.win > 0) st.win -= dt;
    st.lever = Math.max(0, st.lever - dt * 3);
    lever.rotation.x = Math.sin(Math.min(1, st.lever) * Math.PI) * 0.9;
    if (st.spinning) {
      st.t += dt;
      let allStopped = true;
      for (let i = 0; i < 3; i++) {
        if (st.t < st.stopAt[i]) {
          allStopped = false;
          st.offs[i] += dt * 14;
          while (st.offs[i] >= 1) { st.offs[i] -= 1; st.reels[i] = (st.reels[i] - 1 + SYMBOLS.length) % SYMBOLS.length; }
        } else if (st.offs[i] !== 0 || st.reels[i] !== st.final[i]) {
          if (st.reels[i] !== st.final[i]) { st.reels[i] = st.final[i]; }
          st.offs[i] = 0; world._sfx?.('slotStop');
        }
      }
      draw();
      if (allStopped) {
        st.spinning = false;
        const [a, b, c] = st.final;
        const mult = (a === b && b === c) ? (SYMBOLS[a] === '7' ? 25 : 10) : (a === b || b === c) ? 2 : 0;
        if (mult) st.win = 3;
        draw();
        st.cb?.(mult, st.final.map(i => SYMBOLS[i]).join(' '));
      }
    }
  });

  world.addBox(x - 0.45, x + 0.45, z - 0.45, z + 0.45);
  return {
    group: g,
    get spinning() { return st.spinning; },
    spin(cb) {
      if (st.spinning) return false;
      st.spinning = true; st.t = 0; st.cb = cb; st.lever = 1; st.win = 0;
      const r = Math.random();
      // 作弊的庄家：大约 1/9 中奖率
      if (r < 0.04) { const s = Math.random() < 0.3 ? 0 : Math.floor(Math.random() * SYMBOLS.length); st.final = [s, s, s]; }
      else if (r < 0.16) { const s = Math.floor(Math.random() * SYMBOLS.length); st.final = [s, s, (s + 2) % SYMBOLS.length]; }
      else { st.final = [0, 1, 2].map(() => Math.floor(Math.random() * SYMBOLS.length)); if (st.final[0] === st.final[1]) st.final[1] = (st.final[1] + 1) % SYMBOLS.length; if (st.final[1] === st.final[2]) st.final[2] = (st.final[2] + 3) % SYMBOLS.length; }
      st.stopAt = [1.1, 1.6, 2.2];
      return true;
    },
  };
}

// ------------------------------------------------------------ 水晶吊灯 --------
export function chandelier(world, x, y, z, scale = 1, light = true) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(scale); g.userData.dynamic = true; world.scene.add(g);
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), M.gold, 0, 0.7, 0, g);
  const tiers = [[1.3, 0], [0.95, -0.45], [0.55, -0.85]];
  const crystalGeo = new THREE.OctahedronGeometry(0.06, 0);
  let count = 0; tiers.forEach(([r]) => count += Math.floor(r * 34));
  const inst = new THREE.InstancedMesh(crystalGeo, M.crystal, count + 30);
  const d = new THREE.Object3D(); let k = 0;
  tiers.forEach(([r, ty]) => {
    const ring = mesh(new THREE.TorusGeometry(r, 0.035, 8, 48), M.goldBright, 0, ty, 0, g);
    ring.rotation.x = Math.PI / 2; ring.castShadow = false;
    const n = Math.floor(r * 34);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      for (let j = 0; j < 1; j++) {
        d.position.set(Math.cos(a) * r, ty - 0.12 - (i % 2) * 0.1, Math.sin(a) * r);
        d.scale.set(1, 1.8, 1); d.rotation.y = a; d.updateMatrix(); inst.setMatrixAt(k++, d.matrix);
      }
    }
    for (let i = 0; i < 8; i++) {
      const arm = mesh(new THREE.CylinderGeometry(0.015, 0.015, r, 6), M.gold, Math.cos(i / 8 * TAU) * r / 2, ty + 0.05, Math.sin(i / 8 * TAU) * r / 2, g);
      arm.rotation.z = Math.PI / 2; arm.rotation.y = -i / 8 * TAU; arm.castShadow = false;
    }
  });
  for (let i = 0; i < 30; i++) {
    d.position.set(0, -1.0 - i * 0.04, 0); d.scale.set(1.2, 2, 1.2); d.updateMatrix(); inst.setMatrixAt(k++, d.matrix);
  }
  inst.count = k;
  g.add(inst);
  const core = mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xc8a070 }), 0, -0.4, 0, g);
  core.castShadow = false;
  if (light) {
    const L = CONFIG.lights.chandelier;
    const pl = new THREE.PointLight(L.color, L.intensity * scale, L.distance, 1.6);
    pl.position.set(0, -0.9, 0); g.add(pl);
  }
  const base = y;
  world.onUpdate((dt, t) => { g.rotation.y = Math.sin(t * 0.15 + x) * 0.05; g.position.y = base + Math.sin(t * 0.7 + z) * 0.01; });
  return g;
}

// ------------------------------------------------------------ 罗马柱 ----------
export function column(world, x, z, h = 9, r = 0.45) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  mesh(new THREE.BoxGeometry(r * 2.6, 0.5, r * 2.6), M.obsidian, 0, 0.25, 0, g);
  mesh(new THREE.CylinderGeometry(r * 1.1, r * 1.2, 0.2, 24), M.gold, 0, 0.6, 0, g);
  const shaft = mesh(new THREE.CylinderGeometry(r, r, h - 1.8, 24), M.obsidian, 0, h / 2, 0, g);
  // 金色凹槽
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    mesh(new THREE.BoxGeometry(0.03, h - 2, 0.03), M.gold, Math.cos(a) * r, h / 2, Math.sin(a) * r, g).castShadow = false;
  }
  mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.1, 0.5, 24), M.gold, 0, h - 0.65, 0, g);
  mesh(new THREE.BoxGeometry(r * 3.2, 0.3, r * 3.2), M.obsidian, 0, h - 0.25, 0, g);
  // 壁灯
  const sconce = emissive(0xffb560, 3);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    mesh(new THREE.ConeGeometry(0.14, 0.3, 12, 1, true), M.gold, s * (r + 0.12), 3.0, 0, g);
    mesh(new THREE.SphereGeometry(0.08, 10, 8), sconce, s * (r + 0.12), 3.12, 0, g).castShadow = false;
  }
  world.addCircle(x, z, r * 1.35);
  shaft.userData.blocker = true; world.camBlockers.push(shaft);
  return g;
}

// ------------------------------------------------------------ 吧台 ------------
export function bar(world, x, z0, z1) {
  const M = mats();
  const len = z1 - z0, zc = (z0 + z1) / 2;
  const g = new THREE.Group(); world.scene.add(g);
  // 吧台主体
  mesh(new THREE.BoxGeometry(0.9, 1.05, len), M.woodDark, x, 0.525, zc, g);
  mesh(new THREE.BoxGeometry(1.15, 0.07, len + 0.2), M.lacquer, x, 1.09, zc, g);
  mesh(new THREE.BoxGeometry(0.05, 0.05, len), M.gold, x - 0.5, 0.2, zc, g);
  // 吧台前的红色灯带
  const strip = mesh(new THREE.BoxGeometry(0.02, 0.04, len), emissive(0xff2a3a, 3), x - 0.46, 1.0, zc, g); strip.castShadow = false;
  // 酒架
  const sx = x + 4.2;
  mesh(new THREE.BoxGeometry(0.5, 3.6, len), M.wood, sx + 0.3, 0, zc, g).position.y = 1.8;
  const mirror = mesh(new THREE.PlaneGeometry(len, 2.2), new THREE.MeshStandardMaterial({ color: 0x221a18, metalness: 1, roughness: 0.08 }), sx + 0.04, 2.1, zc, g);
  mirror.rotation.y = -Math.PI / 2;
  const bottleGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.3, 8);
  const neckGeo = new THREE.CylinderGeometry(0.015, 0.03, 0.1, 6);
  const bmats = [M.bottleGreen, M.bottleAmber, M.bottleClear, M.bottleAmber];
  const perShelf = Math.floor(len / 0.16);
  const shelves = [1.15, 1.75, 2.35, 2.95];
  const insts = bmats.map(m => new THREE.InstancedMesh(bottleGeo, m, perShelf * shelves.length));
  const necks = new THREE.InstancedMesh(neckGeo, M.bottleAmber, perShelf * shelves.length * 1);
  const counts = [0, 0, 0, 0]; let nk = 0;
  const d = new THREE.Object3D();
  shelves.forEach((y, si) => {
    const shelf = mesh(new THREE.BoxGeometry(0.4, 0.04, len), M.lacquer, sx - 0.12, y - 0.02, zc, g); shelf.castShadow = false;
    const glow = mesh(new THREE.BoxGeometry(0.02, 0.02, len), emissive(0xffb547, 2.5), sx - 0.3, y - 0.03, zc, g); glow.castShadow = false;
    for (let i = 0; i < perShelf; i++) {
      const mi = Math.floor(R() * bmats.length);
      d.position.set(sx - 0.15 + (R() - 0.5) * 0.08, y + 0.15, z0 + 0.1 + i * 0.16);
      d.scale.set(1, 0.8 + R() * 0.5, 1); d.updateMatrix();
      insts[mi].setMatrixAt(counts[mi]++, d.matrix);
      d.position.y += 0.15 * d.scale.y + 0.05; d.scale.set(1, 1, 1); d.updateMatrix();
      necks.setMatrixAt(nk++, d.matrix);
    }
  });
  insts.forEach((im, i) => { im.count = counts[i]; g.add(im); });
  necks.count = nk; g.add(necks);
  // 台面上的酒杯
  for (let i = 0; i < 8; i++) {
    const gz = z0 + 0.6 + R() * (len - 1.2);
    mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.09, 10), M.bottleClear, x - 0.2 + (R() - 0.5) * 0.3, 1.17, gz, g).castShadow = false;
  }
  // 吧凳
  for (let zz = z0 + 0.6; zz < z1 - 0.3; zz += 1.1) stool(g, x - 1.0, zz, Math.PI / 2, 0.78);
  // 霓虹 BAR
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.75), new THREE.MeshBasicMaterial({ map: neonTextTex('BAR · NOCTURNE', { color: '#ff2a3a', font: '900 170px Georgia, serif' }), transparent: true, depthWrite: false }));
  sign.position.set(sx - 0.05, 3.7, zc); sign.rotation.y = -Math.PI / 2; g.add(sign);
  world.addBox(x - 0.55, x + 0.55, z0 - 0.1, z1 + 0.1);
  world.addBox(sx - 0.35, sx + 0.6, z0, z1);
  return g;
}

// ------------------------------------------------------------ 沙发 ------------
export function sofa(world, x, z, ry = 0, w = 2.4, mat = null) {
  const M = mats();
  const m = mat || M.velvet;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  mesh(new THREE.BoxGeometry(w, 0.45, 0.9), m, 0, 0.225, 0, g);
  const back = mesh(new THREE.CylinderGeometry(0.45, 0.45, w, 20, 1, false, 0, Math.PI), m, 0, 0.45, -0.3, g);
  back.rotation.z = Math.PI / 2; back.scale.set(1, 1, 0.45);
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.9, 14), m, s * (w / 2), 0.5, 0, g).rotation.x = Math.PI / 2;
  // 拉扣
  for (let i = 0; i < Math.floor(w * 3); i++) mesh(new THREE.SphereGeometry(0.02, 6, 4), mats().gold, -w / 2 + 0.2 + i * 0.33, 0.68, -0.48, g).castShadow = false;
  const c = Math.cos(ry), s = Math.sin(ry);
  const hw = Math.abs(c) * w / 2 + Math.abs(s) * 0.45, hd = Math.abs(s) * w / 2 + Math.abs(c) * 0.45;
  world.addBox(x - hw, x + hw, z - hd, z + hd);
  return g;
}

export function coffeeTable(world, x, z) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 32), M.glass, 0, 0.45, 0, g);
  mesh(new THREE.TorusGeometry(0.55, 0.02, 6, 32), M.gold, 0, 0.45, 0, g).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.06, 0.2, 0.43, 12), M.gold, 0, 0.21, 0, g);
  // 威士忌 + 两杯
  mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 10), M.bottleAmber, 0.15, 0.59, 0.05, g);
  mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.08, 10), M.bottleAmber, -0.1, 0.52, 0.12, g);
  mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.08, 10), M.bottleAmber, -0.05, 0.52, -0.15, g);
  world.addCircle(x, z, 0.6);
  return g;
}

// ------------------------------------------------------------ 钢琴 ------------
export function grandPiano(world, x, z, ry = 0, y = 0) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; world.scene.add(g);
  const shape = new THREE.Shape();
  shape.moveTo(-0.75, -0.75); shape.lineTo(0.75, -0.75); shape.lineTo(0.75, 0.2);
  shape.quadraticCurveTo(0.7, 1.2, 0.0, 1.0); shape.quadraticCurveTo(-0.5, 0.95, -0.75, 0.3); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false, curveSegments: 20 });
  geo.rotateX(-Math.PI / 2);
  mesh(geo, M.lacquer, 0, 0.7, 0, g);
  const lid = mesh(geo, M.lacquer, 0, 1.0, 0, g); lid.rotation.z = -0.45; lid.position.x = 0.75; lid.position.y = 1.05;
  lid.geometry = geo.clone().translate(-0.75, 0, 0);
  // 琴键
  mesh(new THREE.BoxGeometry(1.4, 0.04, 0.18), new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.3 }), 0, 0.95, 0.82, g);
  for (let i = 0; i < 24; i++) if (i % 7 !== 2 && i % 7 !== 6) mesh(new THREE.BoxGeometry(0.03, 0.04, 0.1), M.lacquer, -0.68 + i * 0.058, 0.975, 0.79, g).castShadow = false;
  for (const [lx, lz] of [[-0.6, 0.6], [0.6, 0.6], [0, -0.5]]) mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.7, 8), M.lacquer, lx, 0.35, lz, g);
  stool(g, 0, 1.3, 0, 0.5);
  world.addCircle(x, z, 1.0);
  return g;
}

export function micStand(world, x, z, y = 0) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, y, z); world.scene.add(g);
  mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 16), M.chrome, 0, 0.015, 0, g);
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.45, 6), M.chrome, 0, 0.73, 0, g);
  mesh(new THREE.SphereGeometry(0.04, 12, 10), M.chrome, 0, 1.5, 0.03, g);
  return g;
}

// ------------------------------------------------------------ 钱 --------------
const bundleGeo = new THREE.BoxGeometry(0.16, 0.025, 0.07);
export function cashPallet(world, x, z, w = 6, d = 4, layers = 5, parent = world.scene, y = 0) {
  const M = mats();
  const inst = new THREE.InstancedMesh(bundleGeo, M.cash, w * d * layers);
  const o = new THREE.Object3D(); let k = 0;
  for (let l = 0; l < layers; l++) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
    o.position.set(x + (i - w / 2) * 0.165, y + 0.013 + l * 0.026, z + (j - d / 2) * 0.072);
    o.rotation.y = (R() - 0.5) * 0.04; o.updateMatrix(); inst.setMatrixAt(k++, o.matrix);
  }
  inst.castShadow = true; inst.receiveShadow = true;
  parent.add(inst);
  return inst;
}

export function moneyCounter(world, x, y, z) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, y, z); world.scene.add(g);
  mesh(new THREE.BoxGeometry(0.32, 0.22, 0.28), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.5 }), 0, 0.11, 0, g);
  const disp = mesh(new THREE.PlaneGeometry(0.14, 0.05), emissive(0x29ff8a, 2.5), 0, 0.16, 0.142, g);
  const spinner = mesh(new THREE.BoxGeometry(0.16, 0.025, 0.07), M.cash, 0, 0.25, -0.05, g); spinner.userData.dynamic = true;
  world.onUpdate((dt, t) => { spinner.position.y = 0.25 + Math.abs(Math.sin(t * 22)) * 0.01; disp.material.emissiveIntensity = 1.8 + Math.sin(t * 40) * 0.6; });
  return g;
}

export function safe(world, x, z, ry = 0) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  mesh(new THREE.BoxGeometry(1.1, 1.5, 0.9), new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.8, roughness: 0.4 }), 0, 0.75, 0, g);
  mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 24), M.chrome, 0, 0.85, 0.47, g).rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 6), M.chrome, 0.3, 0.85, 0.5, g).rotation.z = i * Math.PI / 3;
  world.addBox(x - 0.6, x + 0.6, z - 0.5, z + 0.5);
  return g;
}

// ------------------------------------------------------------ 老爷车 ----------
export function vintageCar(world, x, z, ry = 0, color = 0x050506) {
  const M = mats();
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; world.scene.add(g);
  mesh(new THREE.BoxGeometry(1.9, 0.6, 5.0), paint, 0, 0.65, 0, g);
  // 引擎盖 / 后备箱弧形
  const hood = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.8, 20, 1, false, 0, Math.PI), paint, 0, 0.95, 1.55, g);
  hood.rotation.z = Math.PI / 2; hood.scale.set(1, 1, 0.45); hood.rotation.y = 0;
  const cabin = mesh(new THREE.BoxGeometry(1.7, 0.62, 2.1), paint, 0, 1.25, -0.4, g);
  cabin.scale.set(1, 1, 1);
  const glassM = new THREE.MeshStandardMaterial({ color: 0x0a0f14, metalness: 0.9, roughness: 0.05 });
  mesh(new THREE.BoxGeometry(1.72, 0.42, 2.0), glassM, 0, 1.28, -0.4, g);
  mesh(new THREE.BoxGeometry(1.75, 0.08, 2.15), paint, 0, 1.58, -0.4, g);
  // 挡泥板
  for (const s of [-1, 1]) for (const zz of [1.55, -1.5]) {
    const f = mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 16, 1, false, 0, Math.PI), paint, s * 0.85, 0.5, zz, g);
    f.rotation.z = Math.PI / 2; f.rotation.y = Math.PI / 2;
    const w = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 }), s * 0.85, 0.38, zz, g);
    w.rotation.z = Math.PI / 2;
    const hub = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 14), M.chrome, s * 0.86, 0.38, zz, g); hub.rotation.z = Math.PI / 2;
  }
  // 镀铬格栅 + 保险杠 + 大灯
  mesh(new THREE.BoxGeometry(0.9, 0.5, 0.06), M.chrome, 0, 0.75, 2.52, g);
  mesh(new THREE.BoxGeometry(2.0, 0.12, 0.14), M.chrome, 0, 0.42, 2.55, g);
  mesh(new THREE.BoxGeometry(2.0, 0.12, 0.14), M.chrome, 0, 0.42, -2.55, g);
  const hl = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.14, 12, 10), hl, s * 0.7, 0.95, 2.45, g);
    mesh(new THREE.SphereGeometry(0.07, 8, 6), M.redLamp, s * 0.75, 0.75, -2.53, g);
  }
  mesh(new THREE.BoxGeometry(0.06, 0.06, 4.6), M.chrome, -0.96, 0.7, 0, g);
  mesh(new THREE.BoxGeometry(0.06, 0.06, 4.6), M.chrome, 0.96, 0.7, 0, g);
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  world.addBox(x - (c * 1 + s * 2.6), x + (c * 1 + s * 2.6), z - (s * 1 + c * 2.6), z + (s * 1 + c * 2.6));
  return g;
}

export function streetLamp(world, x, z) {
  const M = mats();
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  mesh(new THREE.CylinderGeometry(0.08, 0.14, 5, 10), M.black, 0, 2.5, 0, g);
  mesh(new THREE.CylinderGeometry(0.25, 0.12, 0.45, 8), M.black, 0, 5.15, 0, g);
  mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc98a }), 0, 4.95, 0, g);
  const L = CONFIG.lights.street;
  const pl = new THREE.PointLight(L.color, L.intensity, 14, 1.7); pl.position.set(0, 4.8, 0); g.add(pl);
  world.addCircle(x, z, 0.2);
  return g;
}

// 漂浮钞票几何体（给粒子用）
export const billMaterial = () => new THREE.MeshStandardMaterial({ map: billTex(), side: THREE.DoubleSide, roughness: 0.8 });
