// 3D 世界：照片模式（两层深度网格 + 外延溶解 + 环境穹顶 + 粒子）/ 全景模式（深度球面）
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { resized } from '../vision/image.js';
import { buildLayers, inpaintBackground, toDepth } from './layers.js';
import { photoVertex, photoFragment, domeVertex, domeFragment } from './shaders.js';
import { Atmosphere } from './atmosphere.js';

const lin = (rgb, k = 1) => new THREE.Color().setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k, THREE.SRGBColorSpace);

function texture(canvas, renderer, { mip = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 很糊的小图：缩到很小再放大（比 ctx.filter 兼容性好），用于外延区和穹顶
function blurCanvas(img, size = 256) {
  const tiny = resized(img, 20), mid = resized(tiny, 64, [64, Math.max(8, Math.round(64 * tiny.height / tiny.width))]);
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.max(8, Math.round(size * tiny.height / tiny.width));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(mid, 0, 0, c.width, c.height);
  return c;
}

function photoMaterial(map, blur, o) {
  return new THREE.ShaderMaterial({
    vertexShader: photoVertex, fragmentShader: photoFragment,
    transparent: true, depthWrite: true, side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map }, uBlur: { value: blur },
      uMargin: { value: new THREE.Vector2(...o.margin) }, uAspect: { value: o.aspect },
      uTime: { value: 0 }, uDissolve: { value: o.dissolve }, uHighlight: { value: o.highlight },
      uOpacity: { value: 1 }, uFogDensity: { value: o.fogDensity }, uFogAmount: { value: o.fogAmount },
      uFogColor: { value: o.fogColor }, uDim: { value: o.dim ?? 1 }, uSat: { value: 1 },
      uReveal: { value: 0 }, uFlatZ: { value: o.flatZ }, uBreath: { value: o.breath ?? 1 },
      uPano: { value: o.pano ? 1 : 0 }, uFeather: { value: o.pano ? 0 : 1 },
      uDepthView: { value: 0 }, uNear: { value: o.near }, uFar: { value: o.far },
    },
  });
}

function geometry({ positions, uvs, index }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

export class World {
  // image: ImageBitmap / canvas；depth: estimateDepth() 的结果；direction: cleanDirection()；stats: imageStats()
  constructor({ renderer, image, depth, direction, stats, pano }) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.pano = !!pano;
    this.direction = direction;
    this.reveal = 0;
    this.time = 0;
    this.materials = [];
    this.textures = [];
    const S = CONFIG.scene;
    const pal = stats.palette.length ? stats.palette : [{ rgb: [0.3, 0.3, 0.35], share: 1 }];
    const dom = pal[0].rgb;
    const accent = pal.slice().sort((a, b) => sat(b.rgb) * (0.3 + b.share) - sat(a.rgb) * (0.3 + a.share))[0].rgb;
    const avg = [0, 1, 2].map(c => pal.reduce((s, p) => s + p.rgb[c] * p.share, 0));
    this.palette = { dominant: lin(dom), accent: lin(accent), average: lin(avg) };
    const fogColor = lin(avg, 0.55 + 0.35 * stats.brightness);
    this.fogColor = fogColor;

    const photoCanvas = resized(image, S.maxTexture);
    const blurC = blurCanvas(image);
    const blurTex = texture(blurC, renderer, { mip: false });
    blurTex.wrapS = blurTex.wrapT = this.pano ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    const photoTex = texture(photoCanvas, renderer);
    if (this.pano) photoTex.wrapS = THREE.RepeatWrapping;
    this.textures.push(blurTex, photoTex);

    const d = direction;
    const near = this.pano ? 2.6 : S.near;
    const farRatio = this.pano ? 7 : S.farRatio;
    const far = near * farRatio;
    const aspect = stats.aspect;
    const common = {
      aspect, near, far, highlight: 0.6 + d.bloom * 1.4, dissolve: S.dissolve,
      fogDensity: 0.9 / far, fogAmount: 0.12 + d.fog * 0.45, fogColor, breath: 1, pano: this.pano,
    };

    if (!this.pano) {
      // 和深度图同分辨率的原图，用来把深度边缘吸附到颜色轮廓上
      const guide = resized(image, 0, [depth.w, depth.h]).getContext('2d', { willReadFrequently: true })
        .getImageData(0, 0, depth.w, depth.h).data;
      const L = buildLayers(depth, {
        fovDeg: S.fovPhoto, aspect, near, farRatio, tear: S.tear, backDilate: S.backDilate, margin: S.margin,
        grid: Math.min(S.grid, Math.max(depth.w, depth.h)), guide,
      });
      this.layers = L;
      const backC = inpaintBackground(resized(image, 1024), L.z, L.zb, L.edges, L.fg, L.w, L.h, S.tear);
      const backTex = texture(backC.canvas, renderer);
      this.textures.push(backTex);
      this.holeRatio = backC.holeRatio;
      const margin = L.stats.margin;
      const flatZ = L.subject.z;
      const mFront = photoMaterial(photoTex, blurTex, { ...common, margin, flatZ });
      const mBack = photoMaterial(backTex, blurTex, { ...common, margin, flatZ, dim: 0.97 });
      mBack.polygonOffset = true; mBack.polygonOffsetFactor = 2; mBack.polygonOffsetUnits = 2;
      const back = new THREE.Mesh(geometry(L.back), mBack); back.renderOrder = 1;
      const front = new THREE.Mesh(geometry(L.front), mFront); front.renderOrder = 2;
      this.group.add(back, front);
      this.materials.push(mBack, mFront);
      this.view = { tanX: L.tanX, tanY: L.tanY, near, far, pano: false, fovPhoto: S.fovPhoto };
      this.subject = new THREE.Vector3(L.subject.x, L.subject.y, -L.subject.z);
      this.stats = { ...L.stats, holeRatio: this.holeRatio };
    } else {
      const P = panoGeometry(depth, near, farRatio, Math.min(S.grid * 2, 1024));
      const m = photoMaterial(photoTex, blurTex, { ...common, margin: [1, 1], flatZ: P.median, dissolve: 0 });
      const mesh = new THREE.Mesh(geometry(P), m); mesh.renderOrder = 2;
      this.group.add(mesh); this.materials.push(m);
      this.view = { tanX: 1, tanY: 0.5, near, far, pano: true, fovPhoto: 90 };
      this.subject = new THREE.Vector3(0, 0, -P.median);
      this.stats = { zMin: P.min, zMed: P.median, zMax: P.max };
    }

    // 环境穹顶
    const domeR = far * 2.4;
    const dm = new THREE.ShaderMaterial({
      vertexShader: domeVertex, fragmentShader: domeFragment, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uBlur: { value: blurTex }, uTanX: { value: this.view.tanX }, uTanY: { value: this.view.tanY },
        uTop: { value: lin(avg, 0.16) }, uMid: { value: fogColor.clone().multiplyScalar(0.8) }, uBottom: { value: lin(dom, 0.08) },
        uAccent: { value: lin(accent, 0.35) }, uTime: { value: 0 }, uGlow: { value: 0.25 + d.bloom * 0.4 }, uPano: { value: this.pano ? 1 : 0 },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(domeR, 64, 32), dm);
    this.dome.renderOrder = 0; this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.materials.push(dm);

    // 粒子
    this.atmosphere = new Atmosphere(this.view);
    this.atmosphere.set(d.particles, d.density, this.palette.accent);
    this.group.add(this.atmosphere.group);
    this.D = this.subject.length();
  }

  // 照片上的位置 (u, v)（0..1，比如后台标好的一张脸）→ 3D 点。取附近一小块前景深度里偏近的值，
  // 点在脸的边缘时也会落在脸上而不是背后的墙上
  pointAt(u, v) {
    if (this.pano || !this.layers) return this.subject.clone();
    const L = this.layers, r = Math.max(2, Math.round(L.w / 120));
    const cx = Math.round(u * (L.w - 1)), cy = Math.round(v * (L.h - 1)), zs = [];
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x >= 0 && y >= 0 && x < L.w && y < L.h) zs.push(L.z[y * L.w + x]);
    }
    zs.sort((a, b) => a - b);
    const z = zs[Math.floor(zs.length * 0.3)] || L.subject.z;
    return new THREE.Vector3((2 * u - 1) * L.tanX * z, (1 - 2 * v) * L.tanY * z, -z);
  }

  setParticles(type, density) { this.atmosphere.set(type, density ?? this.direction.density, this.palette.accent); }
  setDepthView(v) { for (const m of this.materials) if (m.uniforms.uDepthView) m.uniforms.uDepthView.value = v; }

  update(dt, { pixelRatio, level = 0, energy = 0.5 }) {
    this.time += dt;
    // 开场：从平面照片"长"出深度（ease-in-out，约 3.2 秒）
    this.reveal = Math.min(1, this.reveal + dt / 3.2);
    const r = this.reveal * this.reveal * (3 - 2 * this.reveal);
    for (const m of this.materials) {
      const u = m.uniforms;
      if (u.uTime) u.uTime.value = this.time;
      if (u.uReveal) u.uReveal.value = r;
    }
    this.atmosphere.update(dt, this.time, { pixelRatio, level, energy });
  }

  dispose() {
    this.atmosphere.dispose();
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

function sat(rgb) { const mx = Math.max(...rgb), mn = Math.min(...rgb); return mx ? (mx - mn) / mx : 0; }

// 全景：经纬网格，半径 = 深度。经度方向首尾接缝取平均，两极取整圈平均，避免裂缝
function panoGeometry(depth, near, farRatio, grid) {
  const { w, h } = depth;
  const z = toDepth(depth.data, near, farRatio);
  // 接缝：左右两列平均
  for (let y = 0; y < h; y++) { const a = z[y * w], b = z[y * w + w - 1], m = (a + b) / 2; z[y * w] = m; z[y * w + w - 1] = m; }
  const W = grid, H = Math.round(grid / 2);
  const rowAvg = new Float32Array(h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += z[y * w + x]; rowAvg[y] = s / w; }
  const pos = new Float32Array((W + 1) * (H + 1) * 3), uv = new Float32Array((W + 1) * (H + 1) * 2);
  const samp = (u, v) => {
    const x = ((u * w) % w + w) % w, y = Math.min(h - 1, Math.max(0, v * h - 0.5));
    const x0 = Math.floor(x), x1 = (x0 + 1) % w, y0 = Math.floor(y), y1 = Math.min(h - 1, y0 + 1), tx = x - x0, ty = y - y0;
    return (z[y0 * w + x0] * (1 - tx) + z[y0 * w + x1] * tx) * (1 - ty) + (z[y1 * w + x0] * (1 - tx) + z[y1 * w + x1] * tx) * ty;
  };
  const all = [];
  for (let j = 0; j <= H; j++) {
    const v = j / H, lat = (0.5 - v) * Math.PI;
    const pole = Math.pow(Math.abs(v - 0.5) * 2, 6);            // 越靠近两极越取整圈平均
    const ra = rowAvg[Math.min(h - 1, Math.floor(v * (h - 1)))];
    for (let i = 0; i <= W; i++) {
      const u = i / W, lon = (u - 0.5) * Math.PI * 2;
      const r = samp(u, v) * (1 - pole) + ra * pole;
      const k = j * (W + 1) + i;
      pos[k * 3] = Math.sin(lon) * Math.cos(lat) * r; pos[k * 3 + 1] = Math.sin(lat) * r; pos[k * 3 + 2] = -Math.cos(lon) * Math.cos(lat) * r;
      uv[k * 2] = u; uv[k * 2 + 1] = 1 - v;
      if ((i & 7) === 0 && (j & 7) === 0) all.push(r);
    }
  }
  const idx = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  all.sort((a, b) => a - b);
  return { positions: pos, uvs: uv, index: new Uint32Array(idx), median: all[all.length >> 1], min: all[0], max: all[all.length - 1] };
}
