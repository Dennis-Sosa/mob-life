// 景深图存成 PNG：视差 0..1 量化成 16 位，高 8 位放 R、低 8 位放 G（B = 0，A = 255，无损）。
// 剧照上传时在后台页面算一次景深，和图片存在一起；观看短片时直接读，不用下载模型、也不用现场推理。

export async function encodeDepthPNG({ data, w, h }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const px = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(Math.min(1, Math.max(0, data[i])) * 65535);
    px[i * 4] = v >> 8; px[i * 4 + 1] = v & 255; px[i * 4 + 2] = 0; px[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('景深图编码失败'))), 'image/png'));
}

// src：Blob 或 URL → { data: Float32Array, w, h }
export async function decodeDepthPNG(src) {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const w = bmp.width, h = bmp.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close?.();
  const px = g.getImageData(0, 0, w, h).data;
  const data = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) data[i] = ((px[i * 4] << 8) | px[i * 4 + 1]) / 65535;
  return { data, w, h };
}
