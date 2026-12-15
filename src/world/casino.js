// 黑曜皇庭：建筑 + 布景 + 人物 + 交互点
// 坐标约定：x 东西（+x 东），z 南北（+z 南/街道），y 向上。单位：米
// 大厅  x∈[-24,24] z∈[-30,18]  ·  VIP 平台 x∈[-14,14] z∈[-30,-19] 高 1.2m
// 点钞房 x∈[24,34] z∈[-17,-5]  ·  街道 z∈[18,42]
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { mats, emissive } from './materials.js';
import { marbleTex, carpetTex, neonTextTex, portraitTex, rng } from './textures.js';
import * as P from './props.js';
import { NPC } from '../characters/NPC.js';
import { FACTIONS, rand } from '../characters/factions.js';
import { makeLightShaft } from '../fx/shafts.js';

const H = 9;              // 大厅层高
const BOOK_MATS = [0x3a0a0a, 0x0a1a3a, 0x1a2a0a, 0x2a1a0a, 0x111111].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
// 霓虹招牌材质：颜色超过 1.0 进入 HDR，让 Bloom 真正"烧"起来
function neonMat(tex, boost = 2.2) {
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: true });
  m.color.setScalar(boost);
  return m;
}
const VIP_H = 1.2;
const R = rng(1931);

export function buildCasino(world, game) {
  const M = mats();
  const scene = world.scene;
  const C = CONFIG;

  // =============================================================== 地面 =====
  const marble = new THREE.MeshStandardMaterial({ map: marbleTex([12, 12]), roughness: 0.16, metalness: 0.25 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), marble);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -6); floor.receiveShadow = true;
  scene.add(floor);
  world.anchors.floor = floor;

  // 红毯：入口 → 中央轮盘
  const carpetM = new THREE.MeshStandardMaterial({ map: carpetTex([1, 6]), roughness: 0.95 });
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(4, 16), carpetM);
  runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.012, 10); runner.receiveShadow = true; scene.add(runner);
  const roundC = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), new THREE.MeshStandardMaterial({ map: carpetTex([3, 3]), roughness: 0.95 }));
  roundC.rotation.x = -Math.PI / 2; roundC.position.set(0, 0.014, -3); roundC.receiveShadow = true; scene.add(roundC);
  const ringG = new THREE.Mesh(new THREE.RingGeometry(5.2, 5.4, 64), M.gold);
  ringG.rotation.x = -Math.PI / 2; ringG.position.set(0, 0.016, -3); scene.add(ringG);
  for (const sx of [-2.05, 2.05]) world.box(0.1, 0.02, 16, M.gold, sx, 0.0, 10);

  // =============================================================== 墙体 =====
  const wallT = 0.4;
  // 北墙
  world.box(48, H, wallT, M.wall, 0, 0, -30 - wallT / 2, { collide: true, block: true });
  // 西墙
  world.box(wallT, H, 48, M.wall, -24 - wallT / 2, 0, -6, { collide: true, block: true });
  // 东墙（点钞房门洞 z∈[-12,-10]）
  world.box(wallT, H, 18, M.wall, 24 + wallT / 2, 0, -21, { collide: true, block: true });
  world.box(wallT, H, 28, M.wall, 24 + wallT / 2, 0, 4, { collide: true, block: true });
  world.box(wallT, H - 2.6, 2, M.wall, 24 + wallT / 2, 2.6, -11, { block: true });
  // 南墙（大门 x∈[-3,3]）
  world.box(21, H, wallT, M.wall, -13.5, 0, 18 + wallT / 2, { collide: true, block: true });
  world.box(21, H, wallT, M.wall, 13.5, 0, 18 + wallT / 2, { collide: true, block: true });
  world.box(6, H - 4.2, wallT, M.wall, 0, 4.2, 18 + wallT / 2, { block: true });

  // 护墙板 + 金色腰线
  const wains = [
    [48, -0, -29.8, 0], [48, 0, 17.8, 0],
  ];
  for (const [w, x, z] of wains) {
    world.box(w, 1.3, 0.06, M.woodDark, x, 0, z);
    world.box(w, 0.06, 0.1, M.gold, x, 1.3, z);
  }
  for (const [x, z, len] of [[-23.85, -6, 48], [23.85, 4, 28], [23.85, -21, 18]]) {
    world.box(0.06, 1.3, len, M.woodDark, x, 0, z);
    world.box(0.1, 0.06, len, M.gold, x, 1.3, z);
  }
  // 顶部金色檐口
  for (const [w, d, x, z] of [[48, 0.3, 0, -29.85], [48, 0.3, 0, 17.85], [0.3, 48, -23.85, -6], [0.3, 48, 23.85, -6]]) {
    world.box(w, 0.35, d, M.gold, x, H - 0.6, z);
  }

  // =============================================================== 天花 =====
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), new THREE.MeshStandardMaterial({ color: 0x0c0606, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -6); scene.add(ceil);
  // 藻井横梁
  for (let x = -24; x <= 24; x += 6) world.box(0.35, 0.45, 48, M.obsidian, x, H - 0.45, -6);
  for (let z = -30; z <= 18; z += 6) world.box(48, 0.45, 0.35, M.obsidian, 0, H - 0.45, z);
  for (let x = -24; x <= 24; x += 6) world.box(0.06, 0.04, 48, M.gold, x, H - 0.47, -6);
  for (let z = -30; z <= 18; z += 6) world.box(48, 0.04, 0.06, M.gold, 0, H - 0.47, z);
  // 中央穹顶金环
  const dome = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.12, 10, 64), M.goldBright);
  dome.rotation.x = Math.PI / 2; dome.position.set(0, H - 0.6, -3); scene.add(dome);
  const domeGlow = new THREE.Mesh(new THREE.RingGeometry(3.3, 4.1, 64), emissive(0xffb560, 0.9));
  domeGlow.rotation.x = Math.PI / 2; domeGlow.position.set(0, H - 0.05, -3); scene.add(domeGlow);

  // =============================================================== 柱子 =====
  for (const x of [-12.5, 12.5]) for (const z of [-15, -5, 5, 14]) P.column(world, x, z, H);

  // =============================================================== 大门 =====
  const frameM = M.goldBright;
  world.box(0.35, 4.4, 0.6, frameM, -3.15, 0, 18.2, { collide: true });
  world.box(0.35, 4.4, 0.6, frameM, 3.15, 0, 18.2, { collide: true });
  world.box(6.6, 0.35, 0.6, frameM, 0, 4.2, 18.2);
  // 敞开的两扇门
  const doorM = new THREE.MeshStandardMaterial({ color: 0x120706, roughness: 0.3, metalness: 0.4 });
  for (const s of [-1, 1]) {
    const d = new THREE.Group(); d.position.set(s * 2.95, 0, 18.4); scene.add(d);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.1, 0.1), doorM); leaf.position.set(-s * 1.4, 2.05, 0); d.add(leaf);
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), emissive(0xffb560, 0.25)); glassPane.position.set(-s * 1.4, 2.3, 0.06); d.add(glassPane);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), M.goldBright); handle.position.set(-s * 2.5, 1.5, 0.1); d.add(handle);
    d.rotation.y = s * 1.25;
  }

  // =============================================================== VIP 平台 ==
  const vipFloor = new THREE.Mesh(new THREE.BoxGeometry(28, VIP_H, 11), new THREE.MeshStandardMaterial({ map: marbleTex([6, 3]).clone(), roughness: 0.2, metalness: 0.2 }));
  vipFloor.material.map.repeat.set(6, 2.4); vipFloor.material.map.needsUpdate = true;
  vipFloor.position.set(0, VIP_H / 2, -24.5); vipFloor.receiveShadow = true; scene.add(vipFloor);
  const vipCarpet = new THREE.Mesh(new THREE.PlaneGeometry(26, 9.5), carpetM.clone());
  vipCarpet.material.map = carpetTex([5, 2]);
  vipCarpet.rotation.x = -Math.PI / 2; vipCarpet.position.set(0, VIP_H + 0.01, -24.8); scene.add(vipCarpet);
  world.addPlatform({ minX: -14, maxX: 14, minZ: -30, maxZ: -19, h: VIP_H });
  // 楼梯 x∈[-4,4] z∈[-19,-15.4]
  world.addPlatform({ minX: -4, maxX: 4, minZ: -19, maxZ: -15.4, ramp: { axis: 'z', from: -19, to: -15.4, h0: VIP_H, h1: 0 } });
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const h = VIP_H * (steps - i) / steps;
    const zz = -19 + (i + 0.5) * (3.6 / steps);
    world.box(8, h, 3.6 / steps, M.obsidian, 0, 0, zz);
    const carpetStep = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.6 / steps), carpetM);
    carpetStep.rotation.x = -Math.PI / 2; carpetStep.position.set(0, h + 0.005, zz); scene.add(carpetStep);
    world.box(8, 0.03, 0.04, M.gold, 0, h, zz + 1.8 / steps);
  }
  // 平台前沿金色灯带
  const edge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.05, 0.05), emissive(0xffb547, 3));
  edge.position.set(0, VIP_H - 0.08, -18.98); scene.add(edge);
  // 栏杆
  const railM = M.goldBright;
  function railing(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len), railM);
    top.position.set(cx, VIP_H + 1.0, cz); top.rotation.y = ang; scene.add(top);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.85), M.glass);
    glass.position.set(cx, VIP_H + 0.52, cz); glass.rotation.y = ang + Math.PI / 2; scene.add(glass);
    const n = Math.max(2, Math.round(len / 1.4));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), railM);
      post.position.set(x0 + (x1 - x0) * k, VIP_H + 0.5, z0 + (z1 - z0) * k); scene.add(post);
    }
    world.addBox(Math.min(x0, x1) - 0.08, Math.max(x0, x1) + 0.08, Math.min(z0, z1) - 0.08, Math.max(z0, z1) + 0.08);
  }
  railing(-14, -19.05, -4.1, -19.05);
  railing(4.1, -19.05, 14, -19.05);
  railing(-14, -19.05, -14, -29.8);
  railing(14, -19.05, 14, -29.8);
  // 楼梯扶手
  for (const sx of [-4.05, 4.05]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 4.0), railM);
    rail.position.set(sx, VIP_H / 2 + 1.0, -17.2); rail.rotation.x = -Math.atan(VIP_H / 3.6); scene.add(rail);
    world.addBox(sx - 0.06, sx + 0.06, -19, -15.4);
    for (const zz of [-19, -15.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 10), railM);
      post.position.set(sx, (zz === -19 ? VIP_H : 0) + 0.55, zz); scene.add(post);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), emissive(0xffd27a, 2.5));
      orb.position.set(sx, (zz === -19 ? VIP_H : 0) + 1.18, zz); scene.add(orb);
    }
  }
  // 平台底下的侧壁（挡住平台内部）
  world.box(0.1, VIP_H, 11, M.obsidian, -14, 0, -24.5);
  world.box(0.1, VIP_H, 11, M.obsidian, 14, 0, -24.5);

  // =============================================================== 教父办公室 =
  const OF = { x0: -7, x1: 7, z0: -30, z1: -24.6 };
  // 玻璃隔断 + 金框，门 x∈[-1,1]
  const glassW = new THREE.MeshPhysicalMaterial({ color: 0x302018, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });
  for (const [a, b] of [[OF.x0, -1], [1, OF.x1]]) {
    const w = b - a, cx = (a + b) / 2;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.6), glassW);
    g.position.set(cx, VIP_H + 1.8, OF.z1); scene.add(g);
    world.addBox(a, b, OF.z1 - 0.06, OF.z1 + 0.06);
    for (let x = a; x <= b + 0.01; x += w / 3) world.box(0.06, 3.6, 0.08, M.gold, x, VIP_H, OF.z1);
  }
  world.box(14, 0.12, 0.12, M.gold, 0, VIP_H + 3.6, OF.z1);
  world.box(14, H - VIP_H - 3.7, 0.2, M.wallPlain, 0, VIP_H + 3.7, OF.z1, { block: true });
  for (const sx of [OF.x0, OF.x1]) world.box(0.2, H - VIP_H, 5.4, M.wall, sx, VIP_H, -27.3, { collide: true, block: true });
  // 办公桌
  const desk = new THREE.Group(); desk.position.set(0, VIP_H, -27.6); scene.add(desk);
  const dTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.2), M.wood); dTop.position.y = 0.8; dTop.castShadow = dTop.receiveShadow = true; desk.add(dTop);
  const dBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.76, 1.0), M.woodDark); dBody.position.y = 0.38; dBody.castShadow = true; desk.add(dBody);
  const dTrim = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.03, 1.22), M.gold); dTrim.position.y = 0.76; desk.add(dTrim);
  // 绿色银行家台灯
  const lamp = new THREE.Group(); lamp.position.set(-0.9, 0.84, -0.2); desk.add(lamp);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 0.12, 16, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0a5a2a, emissive: 0x053a18, emissiveIntensity: 1.5, side: THREE.DoubleSide }));
  lampShade.rotation.z = Math.PI / 2; lampShade.position.y = 0.38; lamp.add(lampShade);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 8), M.brass); lampStem.position.y = 0.18; lamp.add(lampStem);
  const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.bulb); lampGlow.position.y = 0.34; lamp.add(lampGlow);
  const deskLight = new THREE.PointLight(0xffd69a, 10, 7, 1.6); deskLight.position.set(-0.9, 1.15, -0.2); desk.add(deskLight);
  // 桌上：钱、文件、威士忌、左轮
  P.cashPallet(world, 0.5, -27.5, 3, 2, 3, scene, VIP_H + 0.84);
  P.cashPallet(world, 0.95, -27.55, 2, 2, 5, scene, VIP_H + 0.84);
  const folder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.42), new THREE.MeshStandardMaterial({ color: 0x5a3a1a })); folder.position.set(-0.2, 0.85, 0.05); folder.rotation.y = 0.2; desk.add(folder);
  const photo = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.003, 0.15), M.paper); photo.position.set(-0.18, 0.865, 0.06); photo.rotation.y = 0.35; desk.add(photo);
  const revolver = new THREE.Group(); revolver.position.set(0.3, 0.85, 0.25); revolver.rotation.y = -0.6; desk.add(revolver);
  const gunM = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.9, roughness: 0.3 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), gunM); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, 0.1); revolver.add(barrel);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 10), gunM); cyl.rotation.x = Math.PI / 2; cyl.position.set(0, 0.03, 0); revolver.add(cyl);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.04), new THREE.MeshStandardMaterial({ color: 0x3a1a0a })); grip.position.set(0, -0.0, -0.05); grip.rotation.x = 0.5; grip.position.y = 0.0; revolver.add(grip);
  const glass1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 12), M.bottleAmber); glass1.position.set(1.05, 0.89, 0.25); desk.add(glass1);
  world.addBox(-1.45, 1.45, -28.25, -26.95);
  // 老板椅
  const bossChair = P.armchair(world.scene, 0, -28.75, 0, M.leatherRed);
  bossChair.position.y = VIP_H; bossChair.scale.set(1.15, 1.25, 1.1);
  // 书柜 + 肖像
  for (const sx of [-4.8, 4.8]) {
    world.box(3.2, 4.2, 0.5, M.wood, sx, VIP_H, -29.7);
    for (let s = 0; s < 5; s++) {
      world.box(3.0, 0.04, 0.44, M.woodDark, sx, VIP_H + 0.5 + s * 0.8, -29.68);
      for (let b = 0; b < 14; b++) {
        const bh = 0.45 + R() * 0.25;
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.15, bh, 0.32), BOOK_MATS[Math.floor(R() * 5)]);
        book.position.set(sx - 1.4 + b * 0.2, VIP_H + 0.54 + s * 0.8 + bh / 2, -29.66); scene.add(book);
      }
    }
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.1, 0.08), M.goldBright); frame.position.set(0, VIP_H + 2.9, -29.75); scene.add(frame);
  const portrait = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.85), new THREE.MeshStandardMaterial({ map: portraitTex(), roughness: 0.7 }));
  portrait.position.set(0, VIP_H + 2.9, -29.7); scene.add(portrait);
  const pLight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.12), emissive(0xffd27a, 2)); pLight.position.set(0, VIP_H + 4.05, -29.6); scene.add(pLight);
  // 地球仪酒柜
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 16), new THREE.MeshStandardMaterial({ color: 0x6a4a1a, roughness: 0.5, metalness: 0.3 }));
  globe.position.set(-3.2, VIP_H + 1.0, -27.0); globe.userData.dynamic = true; scene.add(globe);
  const gStand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.25, 0.65, 10), M.wood); gStand.position.set(-3.2, VIP_H + 0.32, -27.0); scene.add(gStand);
  world.addCircle(-3.2, -27, 0.4);
  world.onUpdate((dt, t) => { globe.rotation.y = t * 0.1; });
  // 待客沙发
  P.armchair(scene, -0.9, -25.8, Math.PI).position.y = VIP_H;
  P.armchair(scene, 0.9, -25.8, Math.PI).position.y = VIP_H;
  world.addBox(-1.4, 1.4, -26.2, -25.4);

  // VIP 吊灯 & 招牌
  P.chandelier(world, 0, 7.6, -22, 0.9, false);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.56), neonMat(neonTextTex('OBSIDIAN ROYALE', { color: '#ffb547', sub: '黑 曜 皇 庭  ·  EST. 1931', subColor: '#ff2a6d' }), 1.8));
  sign.position.set(0, VIP_H + 4.9, OF.z1 + 0.12); scene.add(sign);
  world.anchors.vipSign = sign;

  // VIP 区：高额德州 + 沙发卡座
  const vipPoker = P.pokerTable(world, -8.8, -22.4, 0, { vip: true });
  vipPoker.group.position.y = VIP_H;
  P.sofa(world, 9.5, -27.5, 0, 3.2).position.y = VIP_H;
  P.sofa(world, 12.6, -23.5, -Math.PI / 2, 2.6).position.y = VIP_H;
  P.coffeeTable(world, 9.6, -25.6).position.y = VIP_H;

  // =============================================================== 赌场大厅 ==
  const sfx = (n) => game.sfx(n);
  world._sfx = sfx;
  const roulette = P.rouletteTable(world, 0, -3, 0, sfx);
  world.anchors.roulette = roulette;
  const bj1 = P.blackjackTable(world, -7.5, -10.5, 0);
  const bj2 = P.blackjackTable(world, 7.5, -10.5, 0);
  const pk1 = P.pokerTable(world, -7.5, 6.5, 0);
  const pk2 = P.pokerTable(world, 7.5, 6.5, 0);

  // 吊灯
  P.chandelier(world, 0, 7.4, -3, 1.45);
  P.chandelier(world, 0, 7.6, 9, 1.0);
  P.chandelier(world, -7.5, 7.6, -10.5, 0.85);
  P.chandelier(world, 7.5, 7.6, -10.5, 0.85);
  P.chandelier(world, -7.5, 7.6, 6.5, 0.85, false);
  P.chandelier(world, 7.5, 7.6, 6.5, 0.85, false);

  // 赌桌聚光（带一盏投射阴影的主光）
  const L = C.lights.tableSpot;
  const spot = new THREE.SpotLight(L.color, L.intensity, 18, L.angle, 0.6, 1.4);
  spot.position.set(0, 8.6, -3); spot.target.position.set(0, 0, -3);
  spot.castShadow = C.graphics.quality === 'high';
  spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.camera.near = 2; spot.shadow.camera.far = 12;
  scene.add(spot, spot.target);
  for (const [x, z] of [[-7.5, 6.5], [7.5, 6.5]]) {
    const s = new THREE.SpotLight(L.color, L.intensity * 0.6, 14, 0.42, 0.7, 1.5);
    s.position.set(x, 8.4, z); s.target.position.set(x, 0, z); scene.add(s, s.target);
  }
  // 体积光束
  for (const [x, z, r] of [[0, -3, 3.6], [-7.5, 6.5, 2.4], [7.5, 6.5, 2.4], [-7.5, -10.5, 2.2], [7.5, -10.5, 2.2]]) {
    scene.add(makeLightShaft(x, H - 0.5, z, r, H - 0.6, 0xffd9a0, 0.05));
  }

  // 老虎机长廊（西侧）
  const slots = [];
  let si = 0;
  for (const row of [{ x: -22.6, ry: Math.PI / 2 }, { x: -17.6, ry: -Math.PI / 2 }, { x: -16.4, ry: Math.PI / 2 }]) {
    for (let z = -5; z <= 12.5; z += 1.05) {
      if (row.x === -22.6 || Math.abs(z - 3.5) > 1.2) slots.push(P.slotMachine(world, row.x, z, row.ry, si++));
    }
  }
  // 长廊地毯 + 霓虹
  const slotCarpet = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 18.6), new THREE.MeshStandardMaterial({ map: carpetTex([1, 4]), roughness: 0.95 }));
  slotCarpet.rotation.x = -Math.PI / 2; slotCarpet.position.set(-20.1, 0.012, 3.75); scene.add(slotCarpet);
  const slotSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.1), neonMat(neonTextTex('JACKPOT ALLEY', { color: '#ff2a6d' }), 1.6));
  slotSign.position.set(-23.75, 5.2, 3.8); slotSign.rotation.y = Math.PI / 2; scene.add(slotSign);
  const slotLight = new THREE.PointLight(0xff2a6d, 7, 14, 1.6); slotLight.position.set(-20, 4.5, 3.5); scene.add(slotLight);
  world.onUpdate((dt, t) => { slotLight.intensity = 6 + Math.sin(t * 2.2) * 2; });

  // 驻唱舞台（西北角）
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.7, 0.45, 40), M.lacquer);
  stage.position.set(-18.5, 0.225, -13); stage.receiveShadow = true; scene.add(stage);
  const stageRim = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.035, 8, 48), emissive(0xffb547, 3));
  stageRim.rotation.x = Math.PI / 2; stageRim.position.set(-18.5, 0.44, -13); scene.add(stageRim);
  world.addPlatform({ minX: -21.2, maxX: -15.8, minZ: -15.7, maxZ: -10.3, h: 0.45, circle: { x: -18.5, z: -13, r: 2.6 } });
  P.grandPiano(world, -19.6, -14.2, 0.6, 0.45);
  P.micStand(world, -17.6, -12.3, 0.45);
  // 红色天鹅绒幕布
  const curtainM = new THREE.MeshStandardMaterial({ color: 0x5a0710, roughness: 0.85, side: THREE.DoubleSide });
  const curtainGeo = new THREE.PlaneGeometry(9, 7, 60, 1);
  const cp = curtainGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 4.2) * 0.18);
  curtainGeo.computeVertexNormals();
  const curtain = new THREE.Mesh(curtainGeo, curtainM);
  curtain.position.set(-21.5, 3.5, -14.8); curtain.rotation.y = Math.PI / 4; scene.add(curtain);
  const stageSpot = new THREE.SpotLight(0xff4a6a, 70, 14, 0.35, 0.5, 1.4);
  stageSpot.position.set(-15, 8, -10); stageSpot.target.position.set(-17.8, 0.5, -12.6); scene.add(stageSpot, stageSpot.target);
  scene.add(makeLightShaft(-17.8, 0.5, -12.6, 1.4, 0, 0xff6a8a, 0.12, new THREE.Vector3(-15, 8, -10)));

  // 吧台（东侧）
  P.bar(world, 18, -7, 8);
  const barLight = new THREE.PointLight(C.lights.bar.color, C.lights.bar.intensity, 14, 1.6);
  barLight.position.set(20, 3.5, 0.5); scene.add(barLight);
  // 吧台旁卡座
  P.sofa(world, 15.2, 13.5, Math.PI, 3);
  P.coffeeTable(world, 15.2, 12.1);
  P.sofa(world, 20.5, 13.5, Math.PI, 3);
  P.coffeeTable(world, 20.5, 12.1);

  // 平台东北角：私人钱箱 + 打手
  P.safe(world, 20, -27, 0);
  P.cashPallet(world, 18.2, -27.6, 6, 5, 6);

  // =============================================================== 点钞房 ====
  const CR = { x0: 24.4, x1: 34, z0: -17, z1: -5 };
  const crFloor = new THREE.Mesh(new THREE.PlaneGeometry(CR.x1 - CR.x0, CR.z1 - CR.z0), M.concrete);
  crFloor.rotation.x = -Math.PI / 2; crFloor.position.set((CR.x0 + CR.x1) / 2, 0.005, (CR.z0 + CR.z1) / 2); crFloor.receiveShadow = true; scene.add(crFloor);
  const crCeil = new THREE.Mesh(new THREE.PlaneGeometry(CR.x1 - CR.x0, CR.z1 - CR.z0), M.concrete);
  crCeil.rotation.x = Math.PI / 2; crCeil.position.set((CR.x0 + CR.x1) / 2, 3.6, (CR.z0 + CR.z1) / 2); scene.add(crCeil);
  const crWall = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.95 });
  world.box(CR.x1 - CR.x0, 3.6, 0.3, crWall, (CR.x0 + CR.x1) / 2, 0, CR.z0 - 0.15, { collide: true, block: true });
  world.box(CR.x1 - CR.x0, 3.6, 0.3, crWall, (CR.x0 + CR.x1) / 2, 0, CR.z1 + 0.15, { collide: true, block: true });
  world.box(0.3, 3.6, CR.z1 - CR.z0, crWall, CR.x1 + 0.15, 0, (CR.z0 + CR.z1) / 2, { collide: true, block: true });
  // 门框（红色警示灯）
  world.box(0.5, 0.12, 2.2, M.black, 24.2, 2.6, -11);
  const warn = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2a3a })); warn.position.set(23.7, 2.85, -11); warn.userData.dynamic = true; scene.add(warn);
  world.onUpdate((dt, t) => { warn.visible = Math.sin(t * 5) > 0; });
  // 点钞桌
  for (const [tx, tz] of [[29, -9], [29, -13.2]]) {
    world.box(3.6, 0.06, 1.3, M.woodDark, tx, 0.82, tz, { collide: true });
    for (const lx of [-1.6, 1.6]) for (const lz of [-0.55, 0.55]) world.box(0.06, 0.82, 0.06, M.black, tx + lx, 0, tz + lz);
    P.cashPallet(world, tx - 0.7, tz, 5, 4, 3, scene, 0.88);
    P.cashPallet(world, tx + 0.8, tz + 0.1, 4, 3, 7, scene, 0.88);
    P.moneyCounter(world, tx + 0.0, 0.88, tz - 0.25);
  }
  // 成堆的钱袋 + 现金托盘
  P.cashPallet(world, 32.6, -15.6, 8, 6, 12);
  P.cashPallet(world, 32.6, -6.6, 8, 6, 9);
  world.addBox(31.8, 33.4, -16.3, -14.9); world.addBox(31.8, 33.4, -7.3, -5.9);
  const bagM = new THREE.MeshStandardMaterial({ color: 0x3a3022, roughness: 0.95 });
  for (let i = 0; i < 7; i++) {
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), bagM);
    bag.scale.set(1, 0.8, 0.9); bag.position.set(25.6 + (i % 3) * 0.55, 0.26 + Math.floor(i / 3) * 0.42, -15.9 + (i % 2) * 0.3); bag.castShadow = true; scene.add(bag);
  }
  world.addBox(25.1, 27.1, -16.6, -15.3);
  P.safe(world, 33.3, -11, -Math.PI / 2);
  // 单个吊灯泡
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 4), M.black); cord.position.set(29, 2.95, -11); scene.add(cord);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), M.bulb); bulb.position.set(29, 2.25, -11); bulb.userData.dynamic = true; scene.add(bulb);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.22, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x1a3a1a, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }));
  shade.position.set(29, 2.4, -11); shade.userData.dynamic = true; scene.add(shade);
  const CL = C.lights.countingRoomBulb;
  const bulbLight = new THREE.PointLight(CL.color, CL.intensity, 11, 1.5); bulbLight.position.set(29, 2.15, -11);
    scene.add(bulbLight);
  scene.add(makeLightShaft(29, 2.2, -11, 2.6, 2.2, 0xffc890, 0.05));
  world.onUpdate((dt, t) => {
    const sw = Math.sin(t * 0.9) * 0.05;
    bulb.position.x = 29 + sw; shade.position.x = 29 + sw; bulbLight.position.x = 29 + sw;
    bulbLight.intensity = CL.intensity * (0.92 + Math.random() * 0.08 * (Math.sin(t * 13) > 0.95 ? 6 : 1));
  });

  // =============================================================== 街道外景 ==
  buildExterior(world);

  // =============================================================== 人物 =====
  buildPeople(world, { bj1, bj2, pk1, pk2, vipPoker });

  // =============================================================== 交互 =====
  setupInteractions(world, game, { roulette, slots });

  return { roulette, slots };
}

// ============================================================================
function buildExterior(world) {
  const M = mats();
  const scene = world.scene;
  // 湿漉漉的柏油路
  const road = new THREE.Mesh(new THREE.PlaneGeometry(80, 26), new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.12, metalness: 0.6 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, -0.02, 33); road.receiveShadow = true; scene.add(road);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(80, 5), new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.3, metalness: 0.3 }));
  walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0.0, 20.6); scene.add(walk);
  world.box(80, 0.15, 0.3, M.concrete, 0, -0.1, 23.1);
  // 门口红毯 + 遮雨棚
  const rc = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.2), new THREE.MeshStandardMaterial({ map: carpetTex([1, 2]), roughness: 0.9 }));
  rc.rotation.x = -Math.PI / 2; rc.position.set(0, 0.015, 20.8); scene.add(rc);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.25, 5.4), new THREE.MeshStandardMaterial({ color: 0x5a0710, roughness: 0.7 }));
  awning.position.set(0, 4.6, 20.9); scene.add(awning);
  const awTrim = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.08, 5.5), M.goldBright); awTrim.position.set(0, 4.45, 20.9); scene.add(awTrim);
  for (const sx of [-3.6, 3.6]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.5, 10), M.goldBright); pole.position.set(sx, 2.25, 23.4); scene.add(pole);
    world.addCircle(sx, 23.4, 0.1);
  }
  // 遮雨棚下的灯泡
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.bulb);
    b.position.set(-3.4 + i * 0.75, 4.4, 23.55); scene.add(b);
  }
  const awLight = new THREE.PointLight(0xffb070, 22, 12, 1.6); awLight.position.set(0, 4.0, 21.5); scene.add(awLight);
  // 天鹅绒排队栏
  for (const sx of [-1.7, 1.7]) for (let k = 0; k < 3; k++) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.95, 10), M.goldBright);
    post.position.set(sx, 0.48, 19.4 + k * 1.4); scene.add(post);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.goldBright); top.position.set(sx, 0.98, 19.4 + k * 1.4); scene.add(top);
    if (k < 2) {
      const rope = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.025, 6, 16, Math.PI), M.velvet);
      rope.position.set(sx, 0.9, 20.1 + k * 1.4); rope.rotation.set(0, Math.PI / 2, Math.PI); scene.add(rope);
    }
    world.addCircle(sx, 19.4 + k * 1.4, 0.12);
  }
  // 环境半球光（整个场景的底光）
  const hemi = new THREE.HemisphereLight(CONFIG.lights.hemiSky, CONFIG.lights.hemiGround, 0.3);
  scene.add(hemi);
  // 外立面
  const facadeM = new THREE.MeshStandardMaterial({ color: 0x121014, roughness: 0.6, metalness: 0.2 });
  world.box(60, 16, 0.6, facadeM, -33, 0, 18.7);
  world.box(60, 16, 0.6, facadeM, 33, 0, 18.7);
  world.box(6.0, 16 - 4.6, 0.6, facadeM, 0, 4.6, 18.7);
  // 装饰艺术竖向灯条
  for (const x of [-22, -16, -10, -6, 6, 10, 16, 22]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 10, 0.1), emissive(x % 4 === 0 ? 0xffb547 : 0xff2a6d, 2.6));
    strip.position.set(x, 9, 19.05); scene.add(strip);
  }
  // 二层的拱形窗：暗金色窗格，偶尔有一扇亮着
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.45, 0); winShape.lineTo(0.45, 0); winShape.lineTo(0.45, 1.3); winShape.absarc(0, 1.3, 0.45, 0, Math.PI, false); winShape.lineTo(-0.45, 0);
  const winGeo = new THREE.ShapeGeometry(winShape, 12);
  for (let x = -27; x <= 27; x += 2.4) {
    if (Math.abs(x) < 4.6) continue;
    const lit = R() < 0.3;
    const win = new THREE.Mesh(winGeo, emissive(lit ? 0xffa850 : 0x3a1a0a, lit ? 0.7 : 0.35));
    win.position.set(x, 10.6, 19.02); scene.add(win);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.12), M.gold); fr.position.set(x, 10.58, 19.05); scene.add(fr);
  }
  // 楼层分隔金线
  world.box(60, 0.12, 0.14, M.gold, 0, 9.6, 19.05);
  world.box(60, 0.12, 0.14, M.gold, 0, 13.4, 19.05);
  // 竖排大招牌 + 横招牌
  const mainSign = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.03), neonMat(neonTextTex('OBSIDIAN ROYALE', { color: '#ff2a6d', sub: 'CASINO  ·  CLUB  ·  1931', subColor: '#ffb547' }), 2.4));
  mainSign.position.set(0, 6.6, 19.1); scene.add(mainSign);
  const vSign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.4), neonMat(neonTextTex('黑 曜 皇 庭', { color: '#ffb547', font: '900 230px "Noto Serif SC", "Songti SC", serif' }), 2.0));
  vSign.position.set(0, 12.0, 19.1); scene.add(vSign);
  // 湿地面上的霓虹倒影（便宜的假反射：加法混合的光斑）
  const puddle = (x, z, w, d, color, op) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); m.userData.noReflect = true; scene.add(m);
    return m;
  };
  puddle(0, 22, 11, 5, 0xff2a6d, 0.35);
  puddle(0, 27, 7, 6, 0xff2a6d, 0.12);
  puddle(-12, 24.5, 5, 5, 0xffa860, 0.3);
  puddle(12, 24.5, 5, 5, 0xffa860, 0.3);
  for (const x of [-22, -16, -10, -6, 6, 10, 16, 22]) puddle(x, 21.5, 0.8, 5, x % 4 === 0 ? 0xffb547 : 0xff2a6d, 0.4);
  const signLight = new THREE.PointLight(0xff2a6d, 30, 22, 1.5); signLight.position.set(0, 6.5, 21); scene.add(signLight);
  world.onUpdate((dt, t) => {
    // 霓虹接触不良的闪烁
    const flick = Math.sin(t * 37) > 0.97 || (t % 7 > 6.7 && Math.sin(t * 60) > 0);
    mainSign.material.opacity = flick ? 0.35 : 1;
    signLight.intensity = flick ? 10 : 30;
  });
  // 对面街区剪影
  for (let i = 0; i < 12; i++) {
    const w = 6 + R() * 6, h = 10 + R() * 22, x = -50 + i * 9 + R() * 3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), new THREE.MeshStandardMaterial({ color: 0x0b0a0d, roughness: 0.9 }));
    b.position.set(x, h / 2, 50 + R() * 4); scene.add(b);
    for (let k = 0; k < 10; k++) {
      if (R() < 0.45) continue;
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), emissive(R() < 0.8 ? 0xffb070 : 0x29e3ff, 0.6 + R() * 1.2));
      wm.position.set(x + (R() - 0.5) * (w - 1), 2 + R() * (h - 4), b.position.z - 3.02); wm.rotation.y = Math.PI; scene.add(wm);
    }
  }
  // 老爷车 + 路灯
  P.vintageCar(world, -7, 27.2, Math.PI / 2, 0x050506);
  P.vintageCar(world, 6.5, 27.6, Math.PI / 2 + 0.05, 0x2a0408);
  P.vintageCar(world, 18, 33, -Math.PI / 2, 0x0a0a0c);
  P.streetLamp(world, -12, 23.6);
  P.streetLamp(world, 12, 23.6);
  // 月光
  const moon = new THREE.DirectionalLight(0x4a6aa0, 0.35); moon.position.set(-20, 40, 60); scene.add(moon);
  // 外景边界
  world.addBox(-30, -29, 18, 44); world.addBox(29, 30, 18, 44); world.addBox(-30, 30, 42, 43);
}

// ============================================================================
// 人物：六个虚构帮派 + 赌场员工 + 客人。造型见 characters/factions.js
function buildPeople(world, t) {
  const F = FACTIONS;
  const vec = (g, local) => g.localToWorld(local.clone());
  const people = [];
  const add = (cfg) => { const n = new NPC(world, cfg); people.push(n); return n; };
  const tag = (f, role) => `${F[f].name} · ${role}`;

  const L = {
    gambler: ['再来一把……就一把。', '我老婆以为我在加班。', '今晚我感觉手气来了。', '别看我，看牌。', '这张桌子欠我一栋房子。', '我押上了下个月的房租。'],
    dealer: ['先生，请下注。', '庄家通吃。', '买定离手。', '祝您好运——您会需要的。'],
    varga: ['往后站。', '老板今天心情不好。', '你最好有预约。', '别让我说第二遍。', '家族的生意，你最好别问。', '在这里，规矩比命值钱。'],
    southside: ['别盯着我看，兄弟。', '南区来的，记住这个名字。', '我们从来不空手回去。', '这台机器的钱，迟早是我们的。', '你在跟谁说话？'],
    cartel: ['钱从南边来，干干净净地走。', '我的朋友，你喜欢金子吗？', '我们只和老板谈。', '太阳落下的地方，就是我们的地盘。'],
    bratva: ['伏特加在哪？', '我们不笑。笑是给赢家的。', '你的手，放在我看得见的地方。', '兄弟会从不欠债。'],
    yakuza: ['……', '运气是借来的，总要还。', '安静。我在看牌。', '樱花开一夜，就够了。'],
    soot: ['以剃刀之名。', '这把，我全押。', '别碰我的帽子。', '雨天适合讨债。'],
    lady: ['他答应过今晚带我去海边。', '香槟不够冰。', '你看起来不像这里的人。', '今晚谁赢，我就跟谁走。'],
  };

  [t.bj1, t.bj2, t.pk1, t.pk2, t.vipPoker].forEach(x => x.group.updateMatrixWorld(true));

  // ---- 21 点：豪客 / 名媛 / 卡特尔
  for (const bj of [t.bj1, t.bj2]) {
    const d = vec(bj.group, bj.dealer.local);
    add({ name: '荷官', pos: [d.x, d.z], yaw: Math.PI, anim: 'deal', look: F.staff.look(), lines: L.dealer });
    bj.seats.forEach((s) => {
      if (rand() < 0.2) return;
      const p = vec(bj.group, s.local);
      const f = bj === t.bj2 && rand() < 0.6 ? 'cartel' : rand() < 0.35 ? 'lady' : 'highroller';
      add({ name: f === 'cartel' ? tag('cartel', '金主') : f === 'lady' ? '名媛' : '豪客', pos: [p.x, p.z], yaw: s.ry, anim: 'sit',
        lines: f === 'cartel' ? L.cartel : f === 'lady' ? L.lady : L.gambler, look: F[f].look() });
    });
  }
  // ---- 德州：左桌兄弟会，右桌剃刀帮
  for (const [pk, f] of [[t.pk1, 'bratva'], [t.pk2, 'soot']]) {
    pk.seats.forEach((s, i) => {
      const p = vec(pk.group, s.local);
      if (i === 0) { add({ name: '荷官', pos: [p.x, p.z], yaw: s.ry, anim: 'deal', look: F.staff.look(), lines: L.dealer }); return; }
      if (rand() < 0.15) return;
      const ff = rand() < 0.75 ? f : 'highroller';
      add({ name: ff === f ? tag(f, '牌手') : '牌手', pos: [p.x, p.z], yaw: s.ry, anim: 'sit', lines: L[ff] || L.gambler, look: F[ff].look() });
    });
  }
  // ---- VIP 德州：夜樱会 + “鲨鱼”维托 + 卡特尔大佬
  t.vipPoker.seats.forEach((s, i) => {
    if (i === 3) return;
    const p = vec(t.vipPoker.group, s.local);
    const f = i === 0 ? 'varga' : i === 2 ? 'cartel' : 'yakuza';
    add({ name: i === 0 ? '“鲨鱼” 维托' : tag(f, i === 2 ? '大佬' : '若头'), pos: [p.x, p.z], y: 1.2, sitH: 0.62, yaw: s.ry, anim: 'sit',
      lines: i === 0 ? ['这张桌子的最低注，够买下你的命。', '小子，你在看什么？', '我从不虚张声势。从不。'] : L[f],
      look: F[f].look(i === 0 ? { cigar: true, hat: 'fedora', top: 0xe8e4da } : f === 'yakuza' ? { shades: true } : { hat: 'cowboy' }) });
  });
  for (const [x, z, ry] of [[-11.6, -20.6, 0.5], [-6.0, -20.6, -0.5]]) {
    add({ name: tag('yakuza', '护卫'), pos: [x, z], y: 1.2, yaw: ry, anim: 'guard', look: F.yakuza.look({ top: 0x0c0c0e, shades: true, build: 1.12 }), lines: L.yakuza });
  }

  // ---- 中央轮盘：豪客、名媛、卡特尔一伙
  add({ name: '轮盘荷官', pos: [-1.2, -4.45], yaw: 0, anim: 'deal', look: F.staff.look({ top: 0x3a0610, bottom: 0x0c0c0e }), lines: ['红还是黑？', '小球不认识任何人。', '请远离转盘，先生。'] });
  const rouletteCrowd = [];
  for (const [x, z, anim, f] of [[-0.8, -1.4, 'lean', 'highroller'], [0.6, -1.35, 'idle', 'lady'], [1.6, -1.4, 'lean', 'cartel'], [2.4, -1.5, 'smoke', 'cartel'],
    [-2.4, -1.6, 'idle', 'lady'], [3.0, -4.5, 'smoke', 'highroller'], [-3.0, -4.6, 'lean', 'highroller'], [2.7, -0.6, 'idle', 'cartel']]) {
    rouletteCrowd.push(add({ name: f === 'cartel' ? tag('cartel', '枪手') : f === 'lady' ? '名媛' : '赌徒', pos: [x, z], yaw: z > -3 ? Math.PI : 0, anim, lines: L[f] || L.gambler,
      look: F[f].look(anim === 'smoke' ? { cigar: true } : {}) }));
  }
  world.anchors.rouletteCrowd = rouletteCrowd;
  // 卡特尔老大：在轮盘边上看热闹
  add({ name: tag('cartel', '“金牙” 埃内斯托'), pos: [4.4, -2.2], yaw: -1.9, anim: 'smoke', lines: ['老板欠我们一个解释。', '赢了算你的，输了……也算你的。'],
    look: F.cartel.look({ top: 0xf0ead8, bottom: 0xf0ead8, hat: 'cowboy', hatColor: 0xf0ead8, cigar: true, shades: true, build: 1.18 }) });
  add({ name: tag('cartel', '保镖'), pos: [5.2, -1.2], yaw: -2.2, anim: 'guard', lines: L.cartel, look: F.cartel.look({ top: 0x3a2a1a, bottom: 0x2a2018, build: 1.2 }) });

  // ---- 头奖长廊：南区黑钻帮占了一排老虎机
  for (const [x, z, ry] of [[-21.9, -2.9, -Math.PI / 2], [-21.9, 1.3, -Math.PI / 2], [-18.3, -0.8, Math.PI / 2], [-21.9, 7.6, -Math.PI / 2], [-15.7, 9.7, -Math.PI / 2], [-18.3, 10.75, Math.PI / 2], [-15.7, 0.2, -Math.PI / 2], [-18.3, 5.4, Math.PI / 2]]) {
    const f = rand() < 0.6 ? 'southside' : 'lady';
    add({ name: f === 'lady' ? '赌客' : tag('southside', '小弟'), pos: [x, z], yaw: ry, anim: 'idle', lines: f === 'lady' ? ['来吧来吧来吧……', '这台机器今晚会吐钱的，我能感觉到。', '别站我后面，晦气。'] : L.southside, look: F[f].look() });
  }
  // 南区头目 + 手下：堵在长廊口
  add({ name: tag('southside', '“幽灵” 德瑞'), pos: [-13.6, 9.6], yaw: 2.3, anim: 'talk', lines: ['这城里每台机器都欠我一点。', '我数到三，你就当没见过我。', '南区不需要邀请函。'],
    look: F.southside.look({ hat: 'beanie', hood: true, chain: 'gold', shades: true, top: 0x111111, build: 1.05 }) });
  add({ name: tag('southside', '打手'), pos: [-14.6, 10.5], yaw: 2.0, anim: 'guard', lines: L.southside, look: F.southside.look({ mask: 'ski', hood: true, build: 1.14 }) });
  add({ name: tag('southside', '小弟'), pos: [-12.6, 10.6], yaw: 2.8, anim: 'smoke', lines: L.southside, look: F.southside.look({ cigar: true }) });

  // ---- 驻唱 / 舞台
  add({ name: '驻唱 · 莉莉安', pos: [-17.75, -12.05], y: 0.45, yaw: 0.9, anim: 'sing', look: F.lady.look({ top: 0x8a0d12, bottom: 0x8a0d12, hairColor: 0x0a0806, skin: 0 }),
    lines: ['这首歌，献给今晚输光的人。', '亲爱的，别在这儿爱上任何人。', '雨不停，我就不停。'] });
  add({ name: '钢琴师', pos: [-19.25, -13.25], y: 0.45, sitH: 0.68, yaw: 0.6 + Math.PI, anim: 'sit', look: F.staff.look({ shades: true }), lines: ['……'] });
  for (const [x, z, ry, anim] of [[-14.6, -9.6, -2.3, 'idle'], [-15.6, -8.8, -2.5, 'talk'], [-13.4, -11.6, -1.9, 'dance'], [-14.2, -13.2, -1.5, 'idle']]) {
    const f = anim === 'dance' ? 'lady' : rand() < 0.5 ? 'lady' : 'highroller';
    add({ name: f === 'lady' ? '听众' : '酒客', pos: [x, z], yaw: ry, anim, look: F[f].look(), lines: f === 'lady' ? L.lady : L.gambler });
  }

  // ---- 吧台：兄弟会的地盘
  add({ name: '酒保 · 萨尔', pos: [20, 0.5], yaw: -Math.PI / 2, anim: 'idle', look: F.staff.look({ beard: true, hair: 'bald' }),
    lines: ['想喝点什么？', '我只倒酒，不听故事。', '上次有人在这问太多问题，后来就没人见过他了。'] });
  for (const [z, f] of [[-3.4, 'lady'], [-1.2, 'bratva'], [2.2, 'bratva'], [5.5, 'lady'], [0.4, 'bratva']]) {
    add({ name: f === 'lady' ? '女客' : tag('bratva', '兄弟'), pos: [16.85, z], yaw: Math.PI / 2, anim: f === 'lady' ? 'idle' : 'lean', lines: f === 'lady' ? ['敬家族。', '你也是来找老板的？', '这里的威士忌比警察局长还贵。'] : L.bratva,
      look: F[f].look() });
  }
  add({ name: tag('bratva', '“熊” 伊万'), pos: [14.3, -1.6], yaw: 1.2, anim: 'talk', lines: ['你的老板，欠我们一船货。', '我喜欢这里。安静。适合谈判。', '再看我一眼，我就请你喝酒。或者别的。'],
    look: F.bratva.look({ hair: 'bald', beard: true, beardColor: 0x8a7050, chain: 'silver', build: 1.3, height: 1.08 }) });
  add({ name: tag('bratva', '保镖'), pos: [13.4, -0.6], yaw: 1.8, anim: 'guard', lines: L.bratva, look: F.bratva.look({ build: 1.25 }) });
  add({ name: tag('bratva', '保镖'), pos: [13.6, -2.8], yaw: 1.0, anim: 'smoke', lines: L.bratva, look: F.bratva.look({ cigar: true }) });

  // ---- 卡座
  add({ name: '会计', pos: [15.6, 13.7], sitH: 0.6, yaw: Math.PI, anim: 'sit', look: F.staff.look({ top: 0x3a3a40, bottom: 0x3a3a40, hair: 'bald' }), lines: ['账面上，我们是一家慈善机构。'] });
  add({ name: '女伴', pos: [14.6, 13.7], sitH: 0.6, yaw: Math.PI, anim: 'sit', look: F.lady.look({ top: 0xd4a64a, bottom: 0xd4a64a, hairColor: 0xb08850 }), lines: ['他答应过今晚带我去海边。'] });
  add({ name: '议员', pos: [20.5, 13.7], sitH: 0.6, yaw: Math.PI, anim: 'sit', look: F.highroller.look({ top: 0x2a2a3a, beard: true, hairColor: 0x9a9a9a, hat: null }), lines: ['我不在这里。你也没见过我。'] });
  add({ name: tag('soot', '跑腿'), pos: [19.4, 13.7], sitH: 0.6, yaw: Math.PI, anim: 'sit', look: F.soot.look(), lines: L.soot });
  add({ name: tag('soot', '“剃刀” 托马斯'), pos: [10.6, 9.6], yaw: -2.5, anim: 'smoke', lines: ['以剃刀之名。', '我不赌运气，我赌人。', '告诉你们老板，煤烟巷也想分一杯。'],
    look: F.soot.look({ top: 0x2a2622, hatColor: 0x1e1c1a, cigar: true, build: 1.02 }) });
  add({ name: tag('soot', '兄弟'), pos: [11.4, 10.4], yaw: -2.8, anim: 'guard', lines: L.soot, look: F.soot.look() });

  // ---- VIP 卡座：二当家
  add({ name: tag('varga', '二当家 · 卢卡'), pos: [9.2, -27.7], y: 1.2, sitH: 0.6, yaw: 0, anim: 'sit', look: F.varga.look({ top: 0xf2efe6, hat: 'fedora', hatColor: 0xf2efe6, band: 0x0a0a0a, cigar: true }), lines: ['老头子在等你。', '今晚有人要还债。', '别碰我的酒。'] });
  add({ name: '舞女', pos: [10.3, -27.7], y: 1.2, sitH: 0.6, yaw: -0.2, anim: 'sit', look: F.lady.look({ top: 0x0a0a0a, bottom: 0x0a0a0a }), lines: ['你看起来不像这里的人。'] });
  add({ name: '舞女', pos: [12.1, -25.0], y: 1.2, yaw: 0.4, anim: 'dance', look: F.lady.look({ top: 0xc0141c, bottom: 0xc0141c, hairColor: 0xb08850 }), lines: ['音乐别停~'] });

  // ---- 教父
  const boss = add({ name: '老板 · Don Varga', pos: [0, -28.55], y: 1.2, sitH: 0.62, yaw: 0, anim: 'sitBoss', lookAtPlayer: false,
    look: F.varga.look({ top: 0x0a0a0c, hair: 'buzz', hairColor: 0xb0b0b0, beard: true, beardColor: 0xb8b8b8, cigar: true, hat: null, shades: false, build: 1.15, skin: 1 }),
    lines: [
      '你迟到了。在这个家族里，时间也是要还的。',
      '这座城市里，每个人都欠我点什么。',
      '我给你的不是工作，是一个家族。',
      '钱是干净的。干净的是我们怎么讲这个故事。',
      '永远别让外人知道你在想什么。',
      '去楼下转转。替我看着他们。南区、兄弟会、卡特尔……今晚都来了。',
    ] });
  world.anchors.boss = boss;
  for (const [x, ry] of [[-1.7, 0.2], [1.7, -0.2]]) {
    add({ name: tag('varga', '保镖'), pos: [x, -23.9], y: 1.2, yaw: ry, anim: 'guard', look: F.varga.look({ shades: true, hat: null, hair: 'bald', build: 1.22, height: 1.05, cigar: false }), lines: L.varga });
  }
  add({ name: tag('varga', '顾问'), pos: [3.0, -26.4], y: 1.2, yaw: -1.2, anim: 'talk', look: F.varga.look({ hat: null, hairColor: 0x8a8a8a, top: 0x24201c }), lines: ['老板的话，我只说一遍。', '律师费比子弹贵。'] });

  // ---- 点钞房
  add({ name: '点钞员', pos: [29, -9.95], yaw: 0, anim: 'count', look: F.staff.look({ top: 0x5a544c, bottom: 0x3a3630, hair: 'bald' }), lines: ['……四万三，四万四，别打扰我。', '数错一张，少一根手指。'] });
  add({ name: '点钞员', pos: [29, -12.25], yaw: Math.PI, anim: 'count', look: F.staff.look({ top: 0x4a4038, bottom: 0x3a3630 }), lines: ['这些钱今晚就要洗干净。'] });
  add({ name: tag('varga', '打手'), pos: [25.2, -9.4], yaw: -Math.PI / 2, anim: 'guard', look: F.varga.look({ hat: 'fedora', build: 1.25, height: 1.06 }), lines: ['你迷路了？', '数清楚了再拿。'] });
  add({ name: tag('varga', '打手'), pos: [25.2, -12.6], yaw: -Math.PI / 2, anim: 'smoke', look: F.varga.look({ cigar: true, build: 1.2 }), lines: L.varga });
  add({ name: '看门人', pos: [23.0, -9.4], yaw: -Math.PI / 2, anim: 'guard', look: F.varga.look({ shades: true, hat: null, build: 1.2 }), lines: ['后面是员工区。', '老板的人？那进吧。'] });

  // ---- 大门 / 街道
  add({ name: '门童', pos: [-3.9, 19.7], yaw: 0.25, anim: 'guard', look: F.staff.look({ top: 0x5a0710, bottom: 0x1a0a0a, hat: 'fedora', hatColor: 0x5a0710, band: 0xd4a64a }), lines: ['晚上好，先生。', '雨很大，快请进。'] });
  add({ name: tag('varga', '门卫'), pos: [3.9, 19.7], yaw: -0.25, anim: 'guard', look: F.varga.look({ hat: 'fedora', build: 1.25, height: 1.05 }), lines: L.varga });
  add({ name: '司机', pos: [-4.0, 25.9], yaw: Math.PI, anim: 'smoke', look: F.varga.look({ hat: 'fedora', cigar: true }), lines: ['车随时待命，老板。'] });
  // 门外雨里：南区的人在抽烟，卡特尔的车刚到
  add({ name: tag('southside', '把风'), pos: [-8.6, 21.4], yaw: 0.6, anim: 'smoke', lines: L.southside, look: F.southside.look({ hood: true, cigar: true }) });
  add({ name: tag('southside', '把风'), pos: [-9.6, 22.2], yaw: 1.4, anim: 'idle', lines: L.southside, look: F.southside.look({ mask: 'ski' }) });
  add({ name: tag('cartel', '司机'), pos: [8.0, 25.8], yaw: -2.6, anim: 'guard', lines: L.cartel, look: F.cartel.look({ shades: true }) });

  // ---- 走动的人
  add({ name: '女侍', pos: [3, 2], anim: 'walk', speed: 1.1, look: F.lady.look({ top: 0x0a0a0a, bottom: 0x0a0a0a, tray: true }), pauseAnim: 'tray',
    patrol: [[3.5, 2.5], [10.5, 1], [15.8, -2], [10, -6], [3.8, -7.5], [-4, -7], [-10.5, -3], [-12, 2.5], [-4, 2.5]], lines: ['香槟，先生？', '老板请的。'] });
  add({ name: '女侍', pos: [-3, 12], anim: 'walk', speed: 1.0, look: F.lady.look({ top: 0x8a0d12, bottom: 0x8a0d12, tray: true }), pauseAnim: 'tray',
    patrol: [[-3.5, 12], [-10.5, 11], [-14.2, 3], [-10.5, 1.5], [-3.5, 3.5], [3.5, 3.5], [10.5, 2.5], [11, 11], [3.5, 12.5]], lines: ['小心脚下。', '今晚的赢家都喝这个。'] });
  add({ name: tag('varga', '巡场'), pos: [10, -15], anim: 'walk', speed: 1.4, look: F.varga.look({ hat: 'fedora', build: 1.2 }), pauseAnim: 'guard',
    patrol: [[10, -15.5], [-10, -15.5], [-11, -6], [-11, 3], [-10, 14], [10, 14], [11, 3], [11, -6]], pause: 2.5, lines: ['眼睛放亮点。', '有人在出千，我闻得到。'] });
  add({ name: tag('varga', '巡场'), pos: [-6, 15], anim: 'walk', speed: 1.3, look: F.varga.look({ cigar: true, build: 1.15 }), pauseAnim: 'smoke',
    patrol: [[-6, 15.5], [6, 15.5], [6, 11], [-6, 11]], pause: 4, lines: L.varga });
  add({ name: tag('southside', '小弟'), pos: [-11, -6], anim: 'walk', speed: 1.25, look: F.southside.look(), pauseAnim: 'idle',
    patrol: [[-11.5, -6.5], [-12.5, 4.5], [-13.5, 9], [-12, -2]], pause: 3, lines: L.southside });
  add({ name: '醉汉', pos: [12, 10], anim: 'walk', speed: 0.6, look: F.highroller.look({ top: 0x3a2a1a, hat: null, hair: 'bald' }), pauseAnim: 'cheer',
    patrol: [[10.6, 12.8], [13.2, 9.6], [11.2, 9.2], [13.5, 12.4]], lines: ['我……我今晚赢了……然后又输了……', '嘿！你！借我点钱！'] });

  world.people = people;
}

// ============================================================================
function setupInteractions(world, game, { roulette, slots }) {
  const G = CONFIG.game;
  world.addInteractable({
    pos: new THREE.Vector3(0, 0, -1.3), radius: 2.4,
    label: () => roulette.spinning ? '轮盘转动中……' : `[E] 押红 $${G.rouletteBet.toLocaleString()} · 转动轮盘`,
    action: () => {
      if (roulette.spinning) return;
      if (!game.spend(G.rouletteBet)) return;
      game.music.boost(1);
      game.say('轮盘荷官', '买定离手——');
      roulette.spin((num) => {
        const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
        const color = num === 0 ? '绿' : reds.has(num) ? '红' : '黑';
        if (color === '红') {
          game.earn(G.rouletteBet * 2); game.toast(`${num} ${color} —— 你赢了！`, 'win'); game.sfx('win');
          for (const c of world.anchors.rouletteCrowd || []) { c.h.setAnim('cheer'); setTimeout(() => c.h.setAnim(c.anim), 2600); }
        } else {
          game.toast(`${num} ${color} —— 庄家通吃。`, 'lose'); game.sfx('lose');
        }
      });
    },
  });
  slots.forEach((s) => {
    const p = new THREE.Vector3(); s.group.getWorldPosition(p);
    const f = new THREE.Vector3(0, 0, 0.85).applyQuaternion(s.group.quaternion);
    world.addInteractable({
      pos: p.add(f), radius: 0.9,
      label: () => s.spinning ? '转动中……' : `[E] 拉下拉杆 · $${G.slotBet}`,
      action: () => {
        if (s.spinning || !game.spend(G.slotBet)) return;
        game.sfx('slotPull');
        s.spin((mult, combo) => {
          if (mult) { game.earn(G.slotBet * mult); game.toast(`${combo}  ×${mult}！`, 'win'); game.sfx(mult >= 10 ? 'jackpot' : 'win'); if (mult >= 10) game.moneyRain(); }
          else game.toast(`${combo} · 再试一次？`, 'lose');
        });
      },
    });
  });
  world.addInteractable({
    pos: new THREE.Vector3(16.8, 0, 0.5), radius: 1.6,
    label: () => '[E] 来一杯威士忌 · $300',
    action: () => { if (!game.spend(300)) return; game.sfx('drink'); game.drink(); game.say('酒保 · 萨尔', ['纯的，不加冰。', '慢点喝，夜还长。', '这杯算你的。下杯算你的命。'][Math.floor(Math.random() * 3)]); },
  });
  world.addInteractable({
    pos: new THREE.Vector3(27.5, 0, -11), radius: 1.8,
    label: () => game.flags.skimmed ? '已经拿过了……别贪。' : `[E] 从桌上"顺"一沓钱`,
    action: () => {
      if (game.flags.skimmed) { game.say('打手', '我说了，数清楚了再拿。'); return; }
      game.flags.skimmed = true; game.earn(CONFIG.game.countingRoomSkim); game.sfx('cash');
      game.toast(`+$${CONFIG.game.countingRoomSkim.toLocaleString()} —— 没人看见。大概。`, 'win');
      setTimeout(() => game.say('打手', '……我看见了。这次算了。'), 1800);
    },
  });
  world.addInteractable({
    pos: new THREE.Vector3(0, 1.2, -25.4), radius: 1.6,
    label: () => '[E] 与老板交谈',
    action: () => { const b = world.anchors.boss; game.say(b.name, b.nextLine()); game.music.boost(0.5); },
  });
  world.addInteractable({
    pos: new THREE.Vector3(-16.4, 0, -11.2), radius: 1.6,
    label: () => '[E] 给歌手小费 · $1,000',
    action: () => { if (!game.spend(1000)) return; game.sfx('chips'); game.say('驻唱 · 莉莉安', ['谢谢你，亲爱的。下一首给你。', '你的钱和你的眼神一样温柔。'][Math.floor(Math.random() * 2)]); game.music.boost(1); },
  });
}
