// 把深度模型 Depth Anything V2 Small（Apache-2.0）下载到 public/models/，构建时会一起发布，浏览器同源加载：
//   npm run fetch-model
// 下载失败不影响使用：浏览器会改从 Hugging Face / hf-mirror.com 加载（有后台时还会走 /api/model 缓存代理）。
// 需要走代理时设置 HTTPS_PROXY 并加 NODE_USE_ENV_PROXY=1。
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'models', 'depth-anything-v2-small');
const FILES = (process.env.MODEL_FILES || 'model_quantized.onnx,model_fp16.onnx').split(',');
const BASES = [
  'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/',
  'https://hf-mirror.com/onnx-community/depth-anything-v2-small/resolve/main/onnx/',
];
mkdirSync(DIR, { recursive: true });
let failed = 0;
for (const f of FILES) {
  const dest = join(DIR, f);
  if (existsSync(dest) && statSync(dest).size > 1e6) { console.log('已存在', f); continue; }
  let ok = false;
  for (const base of BASES) {
    try {
      process.stdout.write(`下载 ${f} ← ${base} … `);
      const r = await fetch(base + f, { redirect: 'follow', signal: AbortSignal.timeout(300_000) });
      if (!r.ok || !r.body) throw new Error(r.status + ' ' + r.statusText);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(dest + '.part'));
      renameSync(dest + '.part', dest);
      console.log(`完成（${(statSync(dest).size / 1e6).toFixed(1)} MB）`);
      ok = true; break;
    } catch (e) { rmSync(dest + '.part', { force: true }); console.log('失败：' + e.message); }
  }
  if (!ok) failed++;
}
if (failed) console.log(`${failed} 个文件没下载成功——不影响使用，浏览器会从网上加载。`);
