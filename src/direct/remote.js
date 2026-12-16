// 服务端导演（Claude）：把缩略图 + 句子 + 候选曲目发给 /api/direct，拿回结构化的 Direction。
// 服务端没配置 / 超时 / 出错 → 返回 null，调用方用本地分析结果。
import { cleanDirection } from './schema.js';
import { CONFIG } from '../config.js';

export async function remoteDirection({ text, imageB64, candidates, local }) {
  if (!CONFIG.director.remote) return null;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), CONFIG.director.timeoutMs);
  try {
    const r = await fetch('api/direct', {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, image: imageB64, candidates, hint: local }),
    });
    if (!r.ok) {
      let msg = r.status + '';
      try { msg = (await r.json()).error || msg; } catch (_) { /* 非 JSON */ }
      console.info('[director] 服务端导演不可用：', msg);
      return null;
    }
    const d = await r.json();
    return cleanDirection({ ...d.direction, source: 'claude' });
  } catch (e) {
    console.info('[director] 服务端导演请求失败：', e.name === 'AbortError' ? '超时' : e.message);
    return null;
  } finally { clearTimeout(timer); }
}
