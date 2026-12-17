// 单目深度估计：Depth Anything V2 Small（onnxruntime-web，WebGPU 优先，退回 WASM）。
// 模型按 CONFIG.depth.sources 顺序尝试加载，下载后存进 Cache Storage，下次秒开。
// 全部失败时用一个"构图先验"的启发式深度（下近上远 + 亮度/饱和度 + 中心主体），保证体验不断。
//
// 输出：{ data: Float32Array(w*h) 视差 0..1（1 = 最近），w, h, method, backend, ms }
import { CONFIG } from '../config.js';
import { resized, pixels } from './image.js';

let ortPromise = null;
let session = null, sessionInfo = null;

function loadOrt() {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-web/webgpu').then((m) => {
      const ort = m.default || m;
      ort.env.logLevel = 'error';
      // 单文件版（双击打开 / 无服务器）没法带上 wasm，改从 CDN 取
      if (import.meta.env.MODE === 'single') ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions?.web || '1.31.1'}/dist/`;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      return ort;
    });
  }
  return ortPromise;
}

async function hasWebGPU() {
  try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (_) { return false; }
}

const CACHE = 'into-frame-models-v1';

// 带进度的下载（Cache Storage 命中则直接读）
async function download(url, onProgress, signal) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (_) { /* 非安全上下文没有 Cache Storage */ }
  if (cache) {
    const hit = await cache.match(url);
    if (hit) { onProgress?.(1, 'cache'); return hit.arrayBuffer(); }
  }
  const r = await fetch(url, { signal, mode: 'cors' });
  if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
  const type = r.headers.get('content-type') || '';
  if (type.includes('text/html')) throw new Error('不是模型文件（返回了网页）');
  // content-length 是"传输长度"：服务器压缩过（GitHub Pages 会 gzip .onnx）时比解压后的文件小，
  // 所以只能用来估进度，不能拿来预分配缓冲区
  const total = Number(r.headers.get('content-length')) || 0;
  const enc = (r.headers.get('content-encoding') || '').toLowerCase();
  const est = enc && enc !== 'identity' ? total * 1.3 : total;
  let buf;
  if (r.body) {
    const reader = r.body.getReader();
    const parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (est) onProgress?.(Math.min(0.99, got / est), 'net');
    }
    const out = new Uint8Array(got); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    buf = out.buffer;
  } else buf = await r.arrayBuffer();
  if (buf.byteLength < 1e6) throw new Error('模型文件过小');
  if (cache) cache.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf;
}

// 依次尝试各个来源，返回已创建好的推理会话
async function getSession({ onStatus, hasApi }) {
  if (session) return session;
  const ort = await loadOrt();
  const gpu = await hasWebGPU();
  const D = CONFIG.depth;
  const errors = [];
  const plans = gpu ? [[D.fileWebGPU, ['webgpu', 'wasm']], [D.fileWasm, ['wasm']]] : [[D.fileWasm, ['wasm']]];
  for (const src of D.sources) {
    if (src.api && !hasApi) continue;
    for (const [file, eps] of plans) {
      const url = src.url.replace('{file}', file);
      // 同源 / 服务器缓存只放了 {file} 命名的文件；本地 "model.onnx" 是通用名，两种计划都试
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), D.timeoutMs);
      try {
        onStatus?.({ stage: 'model', label: src.label, progress: 0 });
        const buf = await download(url, (p, how) => onStatus?.({ stage: 'model', label: src.label, progress: p, cached: how === 'cache' }), ac.signal);
        onStatus?.({ stage: 'compile', label: src.label });
        session = await ort.InferenceSession.create(buf, { executionProviders: eps, graphOptimizationLevel: 'all' });
        sessionInfo = { url, eps, label: src.label, backend: eps[0] === 'webgpu' && gpu ? 'WebGPU' : 'WASM' };
        console.info('[depth] 模型已加载：', sessionInfo);
        return session;
      } catch (e) {
        errors.push(`${src.label}/${file}: ${e.message || e}`);
      } finally { clearTimeout(to); }
      if (!src.url.includes('{file}')) break;   // 固定文件名的来源只试一次
    }
  }
  console.warn('[depth] 所有模型来源都不可用：\n' + errors.join('\n'));
  throw new Error('深度模型加载失败');
}

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

function toHalf(f32) {
  const out = new Uint16Array(f32.length);
  const fv = new Float32Array(1), iv = new Uint32Array(fv.buffer);
  for (let i = 0; i < f32.length; i++) {
    fv[0] = f32[i]; const x = iv[0];
    const s = (x >> 16) & 0x8000, e = ((x >> 23) & 0xff) - 112, m = x & 0x7fffff;
    out[i] = e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | (m >> 13);
  }
  return out;
}
function fromHalf(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    out[i] = e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
  }
  return out;
}

async function runModel(img, { onStatus, hasApi, panorama }) {
  const ort = await loadOrt();
  const sess = await getSession({ onStatus, hasApi });
  onStatus?.({ stage: 'infer' });
  const long = sessionInfo.backend === 'WebGPU' ? CONFIG.depth.inputSize : Math.min(CONFIG.depth.inputSize, 434);
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  // 全景图长边给到 2 倍，保证每个方向的细节
  const L = panorama ? long * 2 : long;
  const s = L / Math.max(iw, ih);
  const snap = (v) => Math.max(14, Math.round(v / 14) * 14);
  let W = snap(iw * s), H = snap(ih * s);
  const tryRun = async (W, H) => {
    const { data } = pixels(resized(img, 0, [W, H]));
    const N = W * H, f = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) f[c * N + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    const name = sess.inputNames[0];
    const meta = sess.inputMetadata?.find?.((m) => m.name === name) || sess.inputMetadata?.[0];
    const half = meta?.type === 'float16';
    const t = half ? new ort.Tensor('float16', toHalf(f), [1, 3, H, W]) : new ort.Tensor('float32', f, [1, 3, H, W]);
    const out = await sess.run({ [name]: t });
    const o = out[sess.outputNames[0]];
    let d = o.data;
    if (d instanceof Uint16Array) d = fromHalf(d);
    else if (!(d instanceof Float32Array)) d = Float32Array.from(d);
    const dimsO = o.dims; const oh = dimsO[dimsO.length - 2], ow = dimsO[dimsO.length - 1];
    t.dispose?.(); o.dispose?.();
    return { data: d, w: ow, h: oh };
  };
  try { return await tryRun(W, H); }
  catch (e) {
    // 有的导出版本只接受固定 518×518
    console.warn('[depth] 动态尺寸推理失败，改用 518×518：', e.message);
    return tryRun(518, 518);
  }
}

// 鲁棒归一化：去掉两端 1% 的离群值，映射到 0..1
function normalize(d) {
  const sorted = Float32Array.from(d).sort();
  const lo = sorted[Math.floor(sorted.length * 0.01)], hi = sorted[Math.floor(sorted.length * 0.995)];
  const out = new Float32Array(d.length), k = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < d.length; i++) out[i] = Math.min(1, Math.max(0, (d[i] - lo) * k));
  return out;
}

// 启发式深度：没有模型时的兜底（构图先验，不追求准确，只要有层次）
export function heuristicDepth(img) {
  const c = resized(img, 256);
  const { data, width: w, height: h } = pixels(c);
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4;
    const r = data[p] / 255, g = data[p + 1] / 255, b = data[p + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0, lum = 0.3 * r + 0.59 * g + 0.11 * b;
    const vy = y / (h - 1), cx = Math.abs(x / (w - 1) - 0.5) * 2;
    let v = Math.pow(vy, 1.3) * 0.6;                          // 下近上远
    v += sat * 0.25 + (1 - cx) * (1 - Math.abs(vy - 0.6)) * 0.25; // 鲜艳 + 画面中心 → 主体
    if (vy < 0.45 && b > r && lum > 0.45 && sat < 0.6) v *= 0.3;  // 天空
    d[i] = v;
  }
  // 大半径模糊，避免纹理变成深度噪点
  return { data: normalize(blur(blur(d, w, h, 6), w, h, 6)), w, h };
}

export function blur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / k;
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / k;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// 主入口
export async function estimateDepth(img, { onStatus, hasApi = false, panorama = false, force } = {}) {
  const t0 = performance.now();
  if (force !== 'heuristic') {
    try {
      const r = await runModel(img, { onStatus, hasApi, panorama });
      return { ...r, data: normalize(r.data), method: 'model', backend: sessionInfo.backend, source: sessionInfo.label, ms: performance.now() - t0 };
    } catch (e) {
      console.warn('[depth] 使用启发式深度：', e.message || e);
      session = null;
    }
  }
  const r = heuristicDepth(img);
  return { ...r, method: 'heuristic', backend: 'CPU', source: '构图先验', ms: performance.now() - t0 };
}

export function depthInfo() { return sessionInfo; }
