// 把写实人物资源下载到 public/models/（已在 .gitignore 中，不会被提交）
// 用法：npm run fetch-assets
// 下载完成后写 public/models/manifest.json，运行时看到它就优先读本地文件（离线可用、加载更快）。
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASES, CLIPS } from '../src/characters/assets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
const items = [...Object.values(BASES), ...Object.values(CLIPS)];
let ok = 0;
const failed = [];
for (const it of items) {
  const out = join(root, it.file);
  try { if ((await stat(out)).size > 0) { ok++; console.log('✓ 已存在', it.file); continue; } } catch (_) { /* 不存在则下载 */ }
  process.stdout.write('↓ ' + it.file + ' … ');
  let buf;
  try {
    const res = await fetch(it.url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    buf = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.log('失败（' + (e.cause?.code || e.name === 'TimeoutError' && '超时' || e.message) + '）');
    failed.push(it.file);
    continue;
  }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, buf);
  ok++; console.log((buf.length / 1024 / 1024).toFixed(2) + ' MB');
}
await writeFile(join(root, 'manifest.json'), JSON.stringify({ files: items.map(i => i.file), fetched: new Date().toISOString() }, null, 2));
console.log(`\n完成：${ok}/${items.length} 个文件 → public/models/`);
if (failed.length) {
  console.log(`有 ${failed.length} 个没下载成功（不影响启动：缺的文件浏览器会直接从 GitHub 加载，再不行就用程序化人偶）。`);
  console.log('通常是连不上 raw.githubusercontent.com。用代理的话：设置 HTTPS_PROXY 并加 NODE_USE_ENV_PROXY=1（Node ≥ 22.21 / 24.5）后重新运行，已下好的会跳过。');
  process.exitCode = 1;
}
console.log('授权：Ready Player Me 动画仅限 RPM 头像使用、不得再分发；女性头像 CC BY-NC 4.0。详见 CREDITS.md');
