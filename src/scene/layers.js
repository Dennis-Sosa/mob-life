// 从「照片 + 视差图」构建两层深度网格（CPU 部分）
//   前景层：每个深度像素一个顶点，按原始相机反投影；相邻深度跳变太大的三角形被"撕开"
//   背景层：把远处的深度向前景"膨胀"，在前景的轮廓后面补出一圈背景面；颜色用 push-pull 从背景像素里补
// 相机在原点，看向 -Z；像素 (u,v) 的射线 = ((2u-1)·tanX, (1-2v)·tanY, -1)，点 = 射线 × 平面深度 z
import { blur } from '../vision/depth.js';

// 视差(0..1, 1=近) → 平面深度（米）。Depth Anything 的输出近似"仿射不变的逆深度"，所以在 1/z 空间线性插值
export function toDepth(disp, near, farRatio) {
  const inN = 1 / near, inF = 1 / (near * farRatio);
  const z = new Float32Array(disp.length);
  for (let i = 0; i < disp.length; i++) z[i] = 1 / (inF + disp[i] * (inN - inF));
  return z;
}

// 3×3 中值，去掉深度图上零星的噪点
function median3(src, w, h) {
  const out = new Float32Array(src.length), a = new Float32Array(9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx));
      a[k++] = src[yy * w + xx];
    }
    a.sort(); out[y * w + x] = a[4];
  }
  return out;
}

// 可分离最大值滤波（远 = 大）
function maxFilter(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = -Infinity; const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
    for (let xx = x0; xx <= x1; xx++) { const v = src[y * w + xx]; if (v > m) m = v; }
    tmp[y * w + x] = m;
  }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    let m = -Infinity; const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let yy = y0; yy <= y1; yy++) { const v = tmp[yy * w + x]; if (v > m) m = v; }
    out[y * w + x] = m;
  }
  return out;
}

// 可分离最小值滤波（近 = 小）
function minFilter(src, w, h, r) {
  const neg = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) neg[i] = -src[i];
  const m = maxFilter(neg, w, h, r);
  for (let i = 0; i < m.length; i++) m[i] = -m[i];
  return m;
}

// 深度断层两侧的像素：5×5 窗口里深度跨度超过 th 倍的地方，按自己在窗口的近半边 / 远半边分成 near / far。
// 用窗口而不是相邻像素判断：模型把断层抹平在几个像素上时也能抓到，水面 / 草地的细碎噪声不会被当成断层
function edgeMasks(z, w, h, th) {
  const lo = minFilter(z, w, h, 2), hi = maxFilter(z, w, h, 2);
  const near = new Float32Array(z.length), far = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) {
    if (hi[i] < lo[i] * th) continue;
    if (z[i] * z[i] < lo[i] * hi[i]) near[i] = 1; else far[i] = 1;
  }
  return { near, far };
}

// 用颜色把深度边缘"吸附"到物体真实轮廓上：
// 模型输出的深度边缘是软的（还被放大过），轮廓外一圈天空会被当成前景、轮廓内一圈又被当成背景 → 光晕。
// 对断层附近的像素，比较它的颜色更像窗口里"近的一侧"还是"远的一侧"，把深度改成那一侧的深度。
function snapEdges(z, w, h, rgba, th, r) {
  const lo = minFilter(z, w, h, r), hi = maxFilter(z, w, h, r);
  const out = Float32Array.from(z);
  let snapped = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, ratio = hi[i] / lo[i];
    if (ratio < th) continue;
    // 两侧只取"确定"的像素：离各自极值足够近
    const q = Math.pow(ratio, 0.3), nT = lo[i] * q, fT = hi[i] / q;
    let nr = 0, ng = 0, nb = 0, nz = 0, nn = 0, fr = 0, fg = 0, fb = 0, fz = 0, fn = 0;
    const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r), y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const j = yy * w + xx, zj = z[j];
      if (zj <= nT) { nr += rgba[j * 4]; ng += rgba[j * 4 + 1]; nb += rgba[j * 4 + 2]; nz += 1 / zj; nn++; }
      else if (zj >= fT) { fr += rgba[j * 4]; fg += rgba[j * 4 + 1]; fb += rgba[j * 4 + 2]; fz += 1 / zj; fn++; }
    }
    if (!nn || !fn) continue;
    nr /= nn; ng /= nn; nb /= nn; fr /= fn; fg /= fn; fb /= fn;
    const sep = (nr - fr) ** 2 + (ng - fg) ** 2 + (nb - fb) ** 2;
    if (sep < 300) continue;                     // 两侧颜色差不多：没法判断，保持原样
    const r0 = rgba[i * 4], g0 = rgba[i * 4 + 1], b0 = rgba[i * 4 + 2];
    const dN = (r0 - nr) ** 2 + (g0 - ng) ** 2 + (b0 - nb) ** 2;
    const dF = (r0 - fr) ** 2 + (g0 - fg) ** 2 + (b0 - fb) ** 2;
    const zt = dN < dF ? nn / nz : fn / fz;
    if (Math.abs(zt - z[i]) / z[i] > 0.01) snapped++;
    out[i] = zt;
  }
  return { z: out, snapped };
}

// 二值掩码膨胀 + 羽化成 0..1 权重
function band(mask, w, h, r, soft) {
  let b = maxFilter(mask, w, h, r);
  if (soft > 0) { b = blur(b, w, h, soft); for (let i = 0; i < b.length; i++) b[i] = Math.min(1, b[i] * 2); }
  return b;
}

// push-pull 补色：mask=1 的像素视为缺失，用周围有效像素逐级平滑填充
export function pushPull(rgba, w, h, valid) {
  const levels = [];
  let cw = w, ch = h;
  let col = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const v = valid[i];
    wt[i] = v; col[i * 3] = rgba[i * 4] * v; col[i * 3 + 1] = rgba[i * 4 + 1] * v; col[i * 3 + 2] = rgba[i * 4 + 2] * v;
  }
  levels.push({ col, wt, w: cw, h: ch });
  while (cw > 2 && ch > 2) {
    const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2);
    const nc = new Float32Array(nw * nh * 3), nwt = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, s = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const xx = Math.min(cw - 1, x * 2 + dx), yy = Math.min(ch - 1, y * 2 + dy), j = yy * cw + xx;
        r += col[j * 3]; g += col[j * 3 + 1]; b += col[j * 3 + 2]; s += wt[j];
      }
      const o = y * nw + x;
      // 预乘颜色：权重归一后再存回，权重上限 1
      const k = s > 0 ? Math.min(1, s) / s : 0;
      nc[o * 3] = r * k; nc[o * 3 + 1] = g * k; nc[o * 3 + 2] = b * k; nwt[o] = Math.min(1, s);
    }
    col = nc; wt = nwt; cw = nw; ch = nh;
    levels.push({ col, wt, w: cw, h: ch });
  }
  // 自上而下：缺失部分用上一级（更粗）的双线性结果补
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const o = y * L.w + x, a = L.wt[o];
      if (a >= 0.999) continue;
      const fx = Math.min(U.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(U.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(U.w - 1, x0 + 1), y1 = Math.min(U.h - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      for (let c = 0; c < 3; c++) {
        const v = (U.col[(y0 * U.w + x0) * 3 + c] * (1 - tx) + U.col[(y0 * U.w + x1) * 3 + c] * tx) * (1 - ty)
          + (U.col[(y1 * U.w + x0) * 3 + c] * (1 - tx) + U.col[(y1 * U.w + x1) * 3 + c] * tx) * ty;
        L.col[o * 3 + c] = L.col[o * 3 + c] + v * (1 - a);
      }
      L.wt[o] = 1;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  const C = levels[0].col;
  for (let i = 0; i < w * h; i++) { out[i * 4] = C[i * 3]; out[i * 4 + 1] = C[i * 3 + 1]; out[i * 4 + 2] = C[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return out;
}

// 双线性采样（深度图坐标，越界夹到边上）
function sample(a, w, h, u, v) {
  const x = Math.min(w - 1, Math.max(0, u * w - 0.5)), y = Math.min(h - 1, Math.max(0, v * h - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  return (a[y0 * w + x0] * (1 - tx) + a[y0 * w + x1] * tx) * (1 - ty) + (a[y1 * w + x0] * (1 - tx) + a[y1 * w + x1] * tx) * ty;
}

// 生成前景 / 背景两层的顶点和索引。
// 返回 { front:{positions,uvs,index}, back:{...}, z, zb, w, h, stats }
export function buildLayers(depth, { fovDeg, aspect, near, farRatio, tear, backDilate, margin, grid, guide = null }) {
  const { w: dw, h: dh } = depth;
  const disp = median3(depth.data, dw, dh);
  let z = toDepth(disp, near, farRatio);
  const px = Math.max(dw, dh) / 518;            // 深度图分辨率相对 518 的比例
  const th = 1 + tear;
  let snapped = 0;
  if (guide) {
    const sr = Math.max(2, Math.round(3 * px));
    const s1 = snapEdges(z, dw, dh, guide, 1 + tear * 3, sr);   // 阈值放大：只处理真正的断层，斜坡不动
    z = median3(s1.z, dw, dh);
    snapped = s1.snapped;
  }

  // 背景深度：只把"前景物体靠近轮廓的那一圈"往后推到它身后背景的深度，补出轮廓后面的背景面；
  // 其它地方（斜坡、水面、远景）保持原深度，这样背景层不会整体被推远，贴图也只需要补很小一块。
  //   fg   = 断层近侧边缘 r 像素以内、且不比那条边缘更远的像素（= 前景物体自己）
  //   目标深度 = r 像素以内断层远侧像素的平均深度（树的下半截取湖面深度，上半截取天空深度）
  const r = Math.max(2, Math.round(backDilate * px));
  const { near: eN, far: eF } = edgeMasks(z, dw, dh, 1 + tear * 4);
  const tmp = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) tmp[i] = eN[i] ? z[i] * 1.12 : 0;
  const reach = maxFilter(tmp, dw, dh, r);
  for (let i = 0; i < z.length; i++) tmp[i] = eF[i] * z[i];
  const fSum = blur(tmp, dw, dh, r), fW = blur(eF, dw, dh, r);
  const fg = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) fg[i] = reach[i] > 0 && z[i] <= reach[i] && fW[i] > 1e-4 ? 1 : 0;
  const soft = Math.max(1, Math.round(r / 4));
  const wgt = blur(fg, dw, dh, soft);
  let zb = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) {
    const zf = fW[i] > 1e-4 ? fSum[i] / fW[i] : z[i];
    zb[i] = z[i] + Math.max(0, zf - z[i]) * Math.min(1, wgt[i] * 1.6);
  }
  zb = blur(zb, dw, dh, soft);
  for (let i = 0; i < zb.length; i++) zb[i] = Math.max(zb[i], z[i]) * 1.012;

  // 网格：长边 grid 个顶点，四周外延 margin
  const gw = Math.max(16, Math.round(aspect >= 1 ? grid : grid * aspect));
  const gh = Math.max(16, Math.round(aspect >= 1 ? grid / aspect : grid));
  const mx = Math.round(gw * margin), my = Math.round(gh * margin * Math.min(1.6, aspect));
  const W = gw + 2 * mx, H = gh + 2 * my;
  const tanX = Math.tan((fovDeg * Math.PI / 180) / 2), tanY = tanX / aspect;

  const mk = (zz) => {
    const pos = new Float32Array(W * H * 3), uv = new Float32Array(W * H * 2), zv = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const u = (i - mx) / (gw - 1), v = (j - my) / (gh - 1);
      const d = sample(zz, dw, dh, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)));
      const k = j * W + i;
      pos[k * 3] = (2 * u - 1) * tanX * d; pos[k * 3 + 1] = (1 - 2 * v) * tanY * d; pos[k * 3 + 2] = -d;
      uv[k * 2] = u; uv[k * 2 + 1] = 1 - v;
      zv[k] = d;
    }
    return { pos, uv, zv };
  };
  const F = mk(z), B = mk(zb);

  // 撕裂阈值随网格密度缩放（网格越粗，相邻顶点深度差越大）
  const tau = 1 + tear * Math.max(1, 518 / Math.max(gw, gh));
  const idxF = [], idxB = [];
  let torn = 0;
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    const tri = (p, q, s, zv) => { const z0 = zv[p], z1 = zv[q], z2 = zv[s]; return Math.max(z0, z1, z2) / Math.min(z0, z1, z2); };
    if (tri(a, c, b, F.zv) < tau) idxF.push(a, c, b); else torn++;
    if (tri(b, c, d, F.zv) < tau) idxF.push(b, c, d); else torn++;
    idxB.push(a, c, b, b, c, d);
  }
  const I = (arr) => (W * H > 65535 ? new Uint32Array(arr) : new Uint16Array(arr));

  // 主体：较近（视差高）且靠画面中心的像素的加权重心 → 相机的注视点
  let su = 0, sv = 0, sz = 0, sw = 0;
  const sorted = Float32Array.from(disp).sort();
  const p70 = sorted[Math.floor(sorted.length * 0.7)];
  for (let y = 0; y < dh; y += 2) for (let x = 0; x < dw; x += 2) {
    const i = y * dw + x, dd = disp[i];
    if (dd < p70) continue;
    const u = x / (dw - 1), v = y / (dh - 1);
    const c = Math.exp(-((u - 0.5) ** 2 + (v - 0.55) ** 2) * 5);
    const wt = (dd - p70 + 0.05) * c;
    su += u * wt; sv += v * wt; sz += z[i] * wt; sw += wt;
  }
  const sub = sw > 0 ? { u: su / sw, v: sv / sw, z: sz / sw } : { u: 0.5, v: 0.5, z: near * 2 };
  // 主体不要太偏，也别比"最近"还近
  sub.u = 0.5 + (sub.u - 0.5) * 0.6; sub.v = 0.5 + (sub.v - 0.5) * 0.6;
  sub.z = Math.max(near * 1.15, sub.z);
  const zs = Float32Array.from(z).sort();

  return {
    front: { positions: F.pos, uvs: F.uv, index: I(idxF) },
    back: { positions: B.pos, uvs: B.uv, index: I(idxB) },
    z, zb, edges: eN, fg, w: dw, h: dh, tanX, tanY,
    subject: { ...sub, x: (2 * sub.u - 1) * tanX * sub.z, y: (1 - 2 * sub.v) * tanY * sub.z },
    stats: { torn, snapped, tris: idxF.length / 3, zMin: zs[0], zMed: zs[zs.length >> 1], zMax: zs[zs.length - 1], margin: [mx / gw, my / gh] },
  };
}

// 背景层贴图：前景轮廓后面那一圈（被遮住的地方）用背景像素补色
//   occl：背景层被推远了的像素 → 需要补色
//   excl：前景物体那一圈 + 断层上的混色像素 → 不能当补色来源
export function inpaintBackground(imgCanvas, z, zb, edges, fg, dw, dh, tear) {
  const w = imgCanvas.width, h = imgCanvas.height;
  const g = imgCanvas.getContext('2d', { willReadFrequently: true });
  const src = g.getImageData(0, 0, w, h).data;
  const px = Math.max(dw, dh) / 518;
  const th = 1 + tear * 1.5;
  const rim = maxFilter(edges, dw, dh, Math.max(1, Math.round(px * 1.5)));
  const occl = new Uint8Array(dw * dh), excl = new Uint8Array(dw * dh);
  for (let i = 0; i < z.length; i++) {
    occl[i] = zb[i] > z[i] * th ? 1 : 0;
    excl[i] = rim[i] > 0 || fg[i] > 0 ? 1 : 0;
  }
  const valid = new Float32Array(w * h);
  let holes = 0;
  for (let y = 0; y < h; y++) {
    const yy = Math.min(dh - 1, Math.floor(y / h * dh));
    for (let x = 0; x < w; x++) {
      const k = yy * dw + Math.min(dw - 1, Math.floor(x / w * dw));
      valid[y * w + x] = excl[k] || occl[k] ? 0 : 1;
      if (occl[k]) holes++;
    }
  }
  const filled = pushPull(src, w, h, valid);
  // 有效像素保留原色；补出来的区域加一点点颗粒，避免塑料感
  for (let i = 0; i < w * h; i++) {
    if (valid[i]) { filled[i * 4] = src[i * 4]; filled[i * 4 + 1] = src[i * 4 + 1]; filled[i * 4 + 2] = src[i * 4 + 2]; }
    else { const n = (Math.random() - 0.5) * 6; filled[i * 4] += n; filled[i * 4 + 1] += n; filled[i * 4 + 2] += n; }
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(filled, w, h), 0, 0);
  return { canvas: c, holeRatio: holes / (w * h) };
}
