// 深度模型缓存代理：GET /api/model/:file → 第一次从 Hugging Face 下载并缓存到 DATA_DIR/cache/models，之后直接本地返回。
// 好处：浏览器只连自己的服务器（中国大陆访问不了 huggingface.co 也没关系），而且第二个访客开始秒开。
// 只允许白名单里的两个文件，不是开放代理。模型 Depth Anything V2 Small 为 Apache-2.0 授权，可以再分发。
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const FILES = new Set(['model_fp16.onnx', 'model_quantized.onnx']);
const UPSTREAMS = (process.env.MODEL_BASE ? [process.env.MODEL_BASE] : [])
  .concat(['https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/', 'https://hf-mirror.com/onnx-community/depth-anything-v2-small/resolve/main/onnx/']);

export function mountModelProxy(app, { dataDir }) {
  const dir = join(dataDir, 'cache', 'models');
  mkdirSync(dir, { recursive: true });
  const pending = new Map();

  async function fetchToCache(file) {
    const dest = join(dir, file), tmp = dest + '.part' + process.pid;
    let lastErr;
    for (const base of UPSTREAMS) {
      try {
        const r = await fetch(base + file, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
        if (!r.ok || !r.body) throw new Error(r.status + ' ' + r.statusText);
        await pipeline(Readable.fromWeb(r.body), createWriteStream(tmp));
        renameSync(tmp, dest);
        console.log('[model] 已缓存', file, '←', base);
        return dest;
      } catch (e) { lastErr = e; rmSync(tmp, { force: true }); }
    }
    throw lastErr || new Error('no upstream');
  }

  app.get('/api/model/:file', async (req, res) => {
    const file = req.params.file;
    if (!FILES.has(file)) return res.status(404).json({ error: 'not found' });
    const dest = join(dir, file);
    try {
      if (!existsSync(dest)) {
        if (!pending.has(file)) pending.set(file, fetchToCache(file).finally(() => pending.delete(file)));
        await pending.get(file);
      }
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.type('application/octet-stream');
      res.sendFile(dest);
    } catch (e) {
      console.warn('[model] 下载失败：', e.message);
      res.status(502).json({ error: '模型下载失败' });
    }
  });
  return true;
}
