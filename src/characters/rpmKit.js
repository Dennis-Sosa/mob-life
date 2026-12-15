// 写实人物套件：把 Ready Player Me 头像“烘焙”成可批量实例化的模板
//
// 思路（性能关键）：
//   · 每个底模的 10 个子网格（头/身体/上衣/裤子/鞋/帽/胡子……）+ 程序化配饰（礼帽/鸭舌帽/墨镜/金链/雪茄……）
//     合并成【一个】SkinnedMesh，贴图打包成【一张】图集 => 每个人物只要 1 次 draw call。
//   · 所有人共享 position/normal/uv/skin 顶点缓冲；每个人只有自己的一份顶点色（3 字节/顶点）
//     和按“显示哪些部件”缓存的索引缓冲。帮派造型 = 顶点色 + 部件开关 + 体型缩放。
//   · 衣服类贴图在图集里转成“亮度图”，着色器里按顶点色重新上色，衬衫等高亮区域保持偏白。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BASES, CLIPS } from './assets.js';

// ------------------------------------------------------------ 部件识别 ----
function partKey(name) {
  if (/Eye/.test(name)) return 'eyes';
  if (/Teeth/.test(name)) return 'teeth';
  if (/Head(?!wear)/.test(name)) return 'head';
  if (/Beard/.test(name)) return 'beard';
  if (/Headwear/.test(name)) return 'headwear';
  if (/Hair/.test(name)) return 'hair';
  if (/Glasses/.test(name)) return 'glasses';
  if (/Top/.test(name)) return 'top';
  if (/Bottom/.test(name)) return 'bottom';
  if (/Footwear/.test(name)) return 'shoes';
  if (/Body/.test(name)) return 'body';
  return 'misc';
}
// 图集中每个部件的格子大小
const TILE = { head: 1024, top: 512, bottom: 512, hair: 256, headwear: 512, shoes: 256, body: 64, beard: 64, glasses: 32, eyes: 128, teeth: 64, misc: 64, white: 64, knit: 128 };
// 这些部件的贴图转成亮度，由顶点色重新上色
const RECOLOR = new Set(['top', 'bottom', 'shoes', 'hair', 'headwear', 'beard', 'glasses', 'knit']);

// --------------------------------------------------------- 加载（本地→远程）
export async function loadKit(onProgress = () => {}, timeoutMs = 45000) {
  const loader = new GLTFLoader();
  let local = false;
  if (location.protocol !== 'file:') try {
    const r = await fetch('models/manifest.json', { cache: 'no-cache' });
    if (r.ok) { await r.json(); local = true; }
  } catch (_) { /* 无本地资源 */ }
  const entries = [...Object.entries(BASES).map(([k, v]) => ['base.' + k, v]), ...Object.entries(CLIPS)];
  let done = 0;
  const load = async ([key, it]) => {
    let g;
    try { g = await loader.loadAsync(local ? 'models/' + it.file : it.url); }
    catch (e) { if (!local) throw e; g = await loader.loadAsync(it.url); }
    onProgress(++done / entries.length);
    return [key, g];
  };
  const all = Promise.all(entries.map(load));
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('人物资源加载超时')), timeoutMs));
  const got = Object.fromEntries(await Promise.race([all, timeout]));

  const kit = { source: local ? 'local' : 'remote', bases: {}, clips: { m: {}, f: {} } };
  kit.bases.m = buildBase(got['base.m'], 'm');
  kit.bases.f = buildBase(got['base.f'], 'f');
  for (const [key] of Object.entries(CLIPS)) {
    const [sex, name] = key.split('.');
    kit.clips[sex][name] = cleanClip(got[key].animations[0], name, kit.bases[sex]);
  }
  return kit;
}

// 去掉根运动（原地播放），记录自然步速，删缩放轨道
function cleanClip(clip, name, base) {
  clip = clip.clone();
  clip.name = name;
  clip.tracks = clip.tracks.filter(t => !t.name.endsWith('.scale') && base.boneNames.has(t.name.split('.')[0]));
  const hp = clip.tracks.find(t => t.name === 'Hips.position');
  clip.userData = { speed: 0 };
  if (hp) {
    const v = hp.values, n = v.length / 3;
    const dx = v[(n - 1) * 3] - v[0], dz = v[(n - 1) * 3 + 2] - v[2];
    clip.userData.speed = Math.hypot(dx, dz) * base.posScale / Math.max(0.01, clip.duration);
    const x0 = v[0], z0 = v[2];
    // 只保留上下起伏，水平位移归零
    for (let i = 0; i < n; i++) { v[i * 3] = x0; v[i * 3 + 2] = z0; }
  }
  return clip;
}

// ------------------------------------------------------------ 构建模板 ----
function buildBase(gltf, sex) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const skeleton = meshes[0].skeleton;
  const bones = skeleton.bones;
  const boneIdx = new Map(bones.map((b, i) => [b.name, i]));
  const bindPos = (name) => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[boneIdx.get(name)].clone().invert());

  // ---- 收集网格（转到绑定空间）
  const parts = [];
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const key = partKey(m.name + ' ' + (m.material.name || ''));
    const g = m.geometry, n = g.attributes.position.count;
    const M = m.bindMatrix, N = new THREE.Matrix3().getNormalMatrix(M);
    const remap = m.skeleton.bones.map(b => boneIdx.get(b.name) ?? 0);
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    const ga = g.attributes;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(ga.position, i).applyMatrix4(M); P.set([v.x, v.y, v.z], i * 3);
      v.fromBufferAttribute(ga.normal, i).applyMatrix3(N).normalize(); Nn.set([v.x, v.y, v.z], i * 3);
      U[i * 2] = THREE.MathUtils.clamp(ga.uv.getX(i), 0, 1); U[i * 2 + 1] = THREE.MathUtils.clamp(ga.uv.getY(i), 0, 1);
      for (let k = 0; k < 4; k++) { SI[i * 4 + k] = remap[ga.skinIndex.getComponent(i, k)]; SW[i * 4 + k] = ga.skinWeight.getComponent(i, k); }
    }
    const idx = g.index ? Array.from(g.index.array) : [...Array(n).keys()];
    parts.push({ key, P, N: Nn, U, SI, SW, idx, img: m.material.map?.image || null, color: m.material.color.clone(), flag: RECOLOR.has(key) ? 1 : 0 });
  }
  // 两只眼睛合并为一个部件
  const head = parts.find(p => p.key === 'head');
  const hb = new THREE.Box3();
  for (let i = 0; i < head.P.length; i += 3) hb.expandByPoint(v.set(head.P[i], head.P[i + 1], head.P[i + 2]));
  const ref = {
    headBox: hb,
    head: bindPos('Head'), neck: bindPos('Neck'), spine2: bindPos('Spine2'),
    eye: bindPos('LeftEye').add(bindPos('RightEye')).multiplyScalar(0.5),
    top: bindPos('HeadTop_End'),
    rHand: bindPos('RightHand'),
  };
  // 绑定空间单位：Hips 骨骼父级缩放（RPM 一般为 1）
  const hipsBone = bones[boneIdx.get('Hips')];
  const ps = new THREE.Vector3(); hipsBone.parent.getWorldScale(ps);

  // ---- 程序化配饰（刚性绑定到某根骨骼）
  for (const a of makeAccessories(ref, sex)) {
    const g = a.geo.index ? a.geo : a.geo;
    const n = g.attributes.position.count;
    const bi = boneIdx.get(a.bone);
    const P = new Float32Array(g.attributes.position.array), Nn = new Float32Array(g.attributes.normal.array);
    const U = new Float32Array(n * 2), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { SI[i * 4] = bi; SW[i * 4] = 1; }
    const idx = g.index ? Array.from(g.index.array) : [...Array(n).keys()];
    parts.push({ key: a.key, P, N: Nn, U, SI, SW, idx, img: null, tile: a.tile || 'white', color: new THREE.Color(1, 1, 1), flag: a.tile === 'knit' ? 1 : 0, emis: a.emis || 0, accessory: true });
  }

  // ---- 图集
  const atlas = buildAtlas(parts);

  // ---- 合并
  let nv = 0, ni = 0;
  for (const p of parts) { p.v0 = nv; p.i0 = ni; nv += p.P.length / 3; ni += p.idx.length; }
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), U = new Float32Array(nv * 2), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4), F = new Float32Array(nv * 2);
  const I = new Uint32Array(ni);
  const ranges = {};
  for (const p of parts) {
    const n = p.P.length / 3, r = atlas.rects[p.tile || p.key];
    P.set(p.P, p.v0 * 3); Nn.set(p.N, p.v0 * 3); SI.set(p.SI, p.v0 * 4); SW.set(p.SW, p.v0 * 4);
    for (let i = 0; i < n; i++) {
      // 留 2% 边距防止 mipmap 串色
      U[(p.v0 + i) * 2] = r.u + (0.02 + 0.96 * p.U[i * 2]) * r.s;
      U[(p.v0 + i) * 2 + 1] = r.v + (0.02 + 0.96 * p.U[i * 2 + 1]) * r.t;
      F[(p.v0 + i) * 2] = p.flag; F[(p.v0 + i) * 2 + 1] = p.emis || 0;
    }
    for (let k = 0; k < p.idx.length; k++) I[p.i0 + k] = p.idx[k] + p.v0;
    (ranges[p.key] ||= []).push({ v0: p.v0, nv: n, i0: p.i0, ni: p.idx.length, color: p.color });
  }
  const attrs = {
    position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(Nn, 3), uv: new THREE.BufferAttribute(U, 2),
    skinIndex: new THREE.Uint16BufferAttribute(SI, 4), skinWeight: new THREE.BufferAttribute(SW, 4), flags: new THREE.BufferAttribute(F, 2),
  };

  // ---- 模板：原骨架 + 一个合并后的 SkinnedMesh
  const parent = meshes[0].parent;
  for (const m of meshes) m.parent.remove(m);
  const proto = new THREE.SkinnedMesh(new THREE.BufferGeometry(), null);
  proto.name = 'Body';
  parent.add(proto);
  scene.updateMatrixWorld(true);
  proto.bind(skeleton, new THREE.Matrix4());
  // 视锥剔除用的包围球（网格局部空间）
  const inv = proto.matrixWorld.clone().invert();
  const sphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0).applyMatrix4(inv), 1.25 / Math.max(1e-6, proto.matrixWorld.getMaxScaleOnAxis()));

  const base = {
    sex, template: scene, attrs, ranges, atlas: atlas.texture, ref, sphere, posScale: ps.x, nv,
    boneNames: new Set(bones.map(b => b.name)), _idx: new Map(), _mats: new Map(), hasPart: (k) => !!ranges[k],
    pos: P, // 绑定空间坐标（顶点色绘制用）
  };
  base.indexFor = (keys) => {
    const id = keys.join(',');
    if (!base._idx.has(id)) {
      let n = 0; for (const k of keys) for (const r of ranges[k] || []) n += r.ni;
      const arr = new Uint32Array(n); let o = 0;
      for (const k of keys) for (const r of ranges[k] || []) { arr.set(I.subarray(r.i0, r.i0 + r.ni), o); o += r.ni; }
      base._idx.set(id, new THREE.BufferAttribute(arr, 1));
    }
    return base._idx.get(id);
  };
  return base;
}

// ------------------------------------------------------------ 贴图图集 ----
function buildAtlas(parts) {
  const want = new Map();
  for (const p of parts) {
    const k = p.tile || p.key;
    if (!want.has(k)) want.set(k, { key: k, s: TILE[k] || 64, img: p.img, color: p.color, flag: p.flag });
  }
  want.set('white', { key: 'white', s: TILE.white, img: null, color: new THREE.Color(1, 1, 1), flag: 0 });
  want.set('knit', { key: 'knit', s: TILE.knit, img: 'knit', color: new THREE.Color(1, 1, 1), flag: 1 });
  // 伙伴式分配：大格子先放
  const items = [...want.values()].sort((a, b) => b.s - a.s);
  const W = 2048;
  let free = [{ x: 0, y: 0, s: W }];
  for (const it of items) {
    free.sort((a, b) => a.s - b.s || a.y - b.y || a.x - b.x);
    let fi = free.findIndex(f => f.s >= it.s);
    let f = free.splice(fi, 1)[0];
    while (f.s > it.s) {
      const h = f.s / 2;
      free.push({ x: f.x + h, y: f.y, s: h }, { x: f.x, y: f.y + h, s: h }, { x: f.x + h, y: f.y + h, s: h });
      f = { x: f.x, y: f.y, s: h };
    }
    it.x = f.x; it.y = f.y;
  }
  const H = Math.max(...items.map(i => i.y + i.s));
  const Hp = Math.pow(2, Math.ceil(Math.log2(H)));
  const c = document.createElement('canvas'); c.width = W; c.height = Hp;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rects = {};
  for (const it of items) {
    const { x, y, s } = it;
    if (it.img === 'knit') {
      // 针织纹理：用于毛线帽 / 头套
      g.fillStyle = '#999'; g.fillRect(x, y, s, s);
      for (let yy = 0; yy < s; yy += 4) for (let xx = 0; xx < s; xx += 4) {
        const l = 120 + ((xx / 4 + yy / 4) % 2) * 40 + Math.random() * 30;
        g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(x + xx, y + yy, 4, 3);
      }
    } else if (it.img) {
      g.drawImage(it.img, x, y, s, s);
    } else {
      g.fillStyle = '#' + it.color.getHexString(); g.fillRect(x, y, s, s);
    }
    if (it.flag && it.img !== 'knit') toLuma(g, x, y, s);
    rects[it.key] = { u: x / W, v: y / Hp, s: s / W, t: s / Hp };
  }
  const texture = new THREE.CanvasTexture(c);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, rects };
}

// 把衣物贴图转成“归一化亮度”：平均亮度拉到 ~0.6，保留褶皱/缝线明暗
function toLuma(g, x, y, s) {
  const d = g.getImageData(x, y, s, s), a = d.data;
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
  const mean = Math.max(8, sum / (a.length / 4));
  const k = 150 / mean;
  for (let i = 0; i < a.length; i += 4) {
    const l = Math.min(255, (a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) * k);
    a[i] = a[i + 1] = a[i + 2] = l;
  }
  g.putImageData(d, x, y);
}

// ------------------------------------------------------------ 程序化配饰 --
// 全部在“绑定空间”（≈ 角色站立时的模型空间，Y 向上、面朝 +Z、单位米）里构造
function makeAccessories(ref, sex) {
  const out = [];
  const hb = ref.headBox;
  const hc = new THREE.Vector3(); hb.getCenter(hc);
  const hs = new THREE.Vector3(); hb.getSize(hs);
  const r = Math.max(hs.x, hs.z) * 0.5;
  const crownY = ref.eye.y + 0.045;
  const add = (key, bone, geo, m, extra = {}) => { geo = geo.toNonIndexed ? geo : geo; if (m) geo.applyMatrix4(m); out.push({ key, bone, geo, ...extra }); };
  const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const cz = hc.z - 0.008;
  // 软呢礼帽（Fedora）：帽冠 + 帽檐 + 帽带
  add('fedora', 'Head', new THREE.CylinderGeometry(r * 0.86, r * 1.02, 0.13, 22, 1), T(hc.x, crownY + 0.065, cz, -0.05, 0, 0, 1, 1, 1.12));
  add('fedora', 'Head', new THREE.CylinderGeometry(r * 1.85, r * 1.85, 0.012, 28), T(hc.x, crownY + 0.005, cz + 0.005, -0.06, 0, 0, 1, 1, 1.0));
  add('fedoraBand', 'Head', new THREE.CylinderGeometry(r * 1.025, r * 1.03, 0.028, 22, 1, true), T(hc.x, crownY + 0.022, cz, -0.05, 0, 0, 1, 1, 1.12));
  // 报童帽（Peaky 风）
  const cap = new THREE.SphereGeometry(r * 1.1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42);
  add('flatcap', 'Head', cap, T(hc.x, crownY - 0.012, cz + 0.012, -0.12, 0, 0, 1.03, 0.62, 1.12));
  add('flatcap', 'Head', new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.01, 20, 1, false, -Math.PI * 0.42, Math.PI * 0.84), T(hc.x, crownY + 0.003, cz + r * 0.62, -0.14, 0, 0, 1, 1, 0.55));
  // 毛线帽（芝加哥街头）
  const beanie = new THREE.SphereGeometry(r * 1.08, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  add('beanie', 'Head', beanie, T(hc.x, crownY - 0.03, cz, -0.18, 0, 0, 1.02, 1.08, 1.08), { tile: 'knit' });
  // 墨镜
  const lens = new THREE.CapsuleGeometry(0.019, 0.016, 4, 10); lens.rotateZ(Math.PI / 2);
  const ez = hb.max.z - 0.012;
  add('shades', 'Head', lens.clone(), T(ref.eye.x + 0.033, ref.eye.y + 0.002, ez, 0, 0, 0, 1, 1, 0.35));
  add('shades', 'Head', lens.clone(), T(ref.eye.x - 0.033, ref.eye.y + 0.002, ez, 0, 0, 0, 1, 1, 0.35));
  add('shades', 'Head', new THREE.BoxGeometry(0.15, 0.006, 0.006), T(ref.eye.x, ref.eye.y + 0.02, ez - 0.002));
  // 金链子：两圈环绕颈根
  const nk = ref.neck.clone().lerp(ref.spine2, 0.35);
  add('chain', 'Spine2', new THREE.TorusGeometry(0.085, 0.0065, 6, 36), T(nk.x, nk.y - 0.01, nk.z + 0.035, Math.PI / 2 + 0.55, 0, 0, 1.05, 1.0, 1));
  add('chain', 'Spine2', new THREE.TorusGeometry(0.1, 0.0055, 6, 36), T(nk.x, nk.y - 0.04, nk.z + 0.045, Math.PI / 2 + 0.75, 0, 0, 1.05, 1.0, 1));
  // 雪茄（含发光烟头）
  const mouth = new THREE.Vector3(ref.eye.x - 0.02, ref.eye.y - 0.075, hb.max.z - 0.01);
  add('cigar', 'Head', new THREE.CylinderGeometry(0.0075, 0.0075, 0.1, 8), T(mouth.x - 0.03, mouth.y - 0.012, mouth.z + 0.04, Math.PI / 2 - 0.25, 0.5, 0));
  add('cigarTip', 'Head', new THREE.CylinderGeometry(0.0078, 0.0078, 0.012, 8), T(mouth.x - 0.052, mouth.y - 0.024, mouth.z + 0.083, Math.PI / 2 - 0.25, 0.5, 0), { emis: 1 });
  // 兜帽（帽衫）：挂在脖子后面
  const hood = new THREE.TorusGeometry(0.105, 0.045, 8, 20, Math.PI * 1.15);
  add('hood', 'Spine2', hood, T(ref.neck.x, ref.neck.y + 0.005, ref.neck.z - 0.035, Math.PI / 2 + 0.25, 0, -Math.PI * 0.075 + Math.PI, 1.2, 1, 1), { tile: 'knit' });
  // 卷发帽（宽檐女士帽）
  if (sex === 'f') add('cloche', 'Head', new THREE.CylinderGeometry(r * 2.2, r * 2.2, 0.01, 28), T(hc.x, crownY + 0.04, cz, -0.12, 0, 0, 1, 1, 1));
  return out;
}

// ------------------------------------------------------------ 着色材质 ----
// 顶点色 color = 主色；flags.x=1 的部件按亮度重新上色（高亮处保持偏白，像衬衫/缝线）；flags.y=1 自发光
export function kitMaterial(base, { roughness = 0.72, metalness = 0.0 } = {}) {
  const key = roughness + ':' + metalness;
  if (base._mats.has(key)) return base._mats.get(key);
  const m = new THREE.MeshStandardMaterial({ map: base.atlas, vertexColors: true, roughness, metalness });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 flags;\nvarying vec2 vFlags;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlags = flags;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlags;')
      .replace('#include <map_fragment>', `
        vec4 texel = texture2D( map, vMapUv );
        if ( vFlags.x > 0.5 ) {
          float L = texel.r;                         // 归一化亮度
          float hi = smoothstep( 0.55, 0.95, L );    // 高亮区（衬衫/缝线）
          diffuseColor.rgb *= mix( vColor.rgb * L * 1.6, vec3( 0.85 ) * L, hi * 0.6 );
        } else {
          diffuseColor.rgb *= texel.rgb * vColor.rgb;
        }`)
      .replace('#include <color_fragment>', '')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vFlags.y * vec3( 4.0, 1.1, 0.25 );');
  };
  m.customProgramCacheKey = () => 'rpmkit';
  base._mats.set(key, m);
  return m;
}
