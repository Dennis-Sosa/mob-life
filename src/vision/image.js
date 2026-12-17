// 图片读取 / 缩放 / 色彩统计（给情绪分析和调色用）
export async function loadImage(src) {
  // src: File / Blob / URL / HTMLCanvasElement
  if (src instanceof HTMLCanvasElement) return src;
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  if (!blob.type.startsWith('image/') && blob.type) throw new Error('这不是图片文件');
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (_) {
    // 部分格式（如某些 HEIC / 旧浏览器）走 <img> 解码
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image(); img.decoding = 'async'; img.src = url;
      await img.decode();
      return img;
    } catch (e) { throw new Error('浏览器无法解码这张图片（可以换成 JPG / PNG / WebP）'); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}

export function dims(img) { return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }; }

// 缩放到长边不超过 maxSide，返回 canvas
export function resized(img, maxSide, exact = null) {
  const { w, h } = dims(img);
  const s = exact ? 1 : Math.min(1, maxSide / Math.max(w, h));
  const cw = exact ? exact[0] : Math.max(1, Math.round(w * s));
  const ch = exact ? exact[1] : Math.max(1, Math.round(h * s));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  // 大幅缩小时分两步，减少摩尔纹
  if (w / cw > 2.5 && !exact) {
    const mid = resized(img, Math.max(cw, ch) * 2);
    g.drawImage(mid, 0, 0, cw, ch);
  } else g.drawImage(img, 0, 0, cw, ch);
  return c;
}

export function pixels(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
}

// 画面统计：亮度 / 饱和度 / 冷暖 / 对比度 / 主色调色板 / 顶部是否像天空
export function imageStats(img) {
  const c = resized(img, 96);
  const { data, width: w, height: h } = pixels(c);
  let L = 0, S = 0, warm = 0, L2 = 0, colorful = 0, n = 0;
  let topBlue = 0, topBright = 0, topN = 0;
  const samples = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const s = mx > 0 ? (mx - mn) / mx : 0;
    L += l; L2 += l * l; S += s; n++;
    warm += (r - b) * s;
    const rg = r - g, yb = 0.5 * (r + g) - b; colorful += Math.sqrt(rg * rg + yb * yb);
    if (y < h * 0.3) { topN++; topBright += l; if (b > r && b >= g * 0.95) topBlue++; }
    if ((x + y) % 2 === 0) samples.push([r, g, b]);
  }
  const brightness = L / n;
  return {
    brightness,
    contrast: Math.sqrt(Math.max(0, L2 / n - brightness * brightness)),
    saturation: S / n,
    warmth: warm / n,                         // >0 偏暖（红橙），<0 偏冷（蓝青）
    colorfulness: colorful / n,
    skyLike: topN ? (topBlue / topN) * 0.6 + Math.min(1, (topBright / topN) / Math.max(0.05, brightness) - 0.8) * 0.4 : 0,
    palette: kmeans(samples, 5),
    aspect: dims(img).w / dims(img).h,
  };
}

// 小型 k-means 取主色（按占比排序），返回 [{ rgb:[r,g,b] 0..1, share }]
function kmeans(pts, k) {
  if (!pts.length) return [];
  let cs = Array.from({ length: k }, (_, i) => pts[Math.floor((i + 0.5) / k * pts.length)].slice());
  let assign = new Int32Array(pts.length);
  for (let it = 0; it < 8; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => {
      let best = 0, bd = 1e9;
      cs.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; best = j; } });
      assign[i] = best; const s = sum[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    });
    cs = cs.map((c, j) => sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : c);
  }
  const cnt = new Array(k).fill(0); assign.forEach(a => cnt[a]++);
  return cs.map((rgb, j) => ({ rgb, share: cnt[j] / pts.length })).sort((a, b) => b.share - a.share);
}

// 给服务端导演（Claude）看的缩略图：JPEG base64，长边 ≤ maxSide
export function toJpegBase64(img, maxSide = 768, q = 0.82) {
  const c = resized(img, maxSide);
  return c.toDataURL('image/jpeg', q).split(',')[1];
}

// 稳定的内容哈希（同一张图 + 同一句话 → 同一首歌、同一套运镜）
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export function imageFingerprint(img) {
  const { data } = pixels(resized(img, 16, [16, 16]));
  let s = '';
  for (let i = 0; i < data.length; i += 16) s += String.fromCharCode(48 + (data[i] >> 3), 48 + (data[i + 1] >> 3));
  return hashString(s);
}
