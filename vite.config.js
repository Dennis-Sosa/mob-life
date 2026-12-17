import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));

// public/models（npm run fetch-model 下载的深度模型，Apache-2.0）会随多文件构建一起发布，浏览器同源加载最快；
// 单文件版用不了相邻文件，构建后删掉，运行时从 Hugging Face 加载。
const stripModels = (outDir) => ({
  name: 'strip-models',
  closeBundle() { rmSync(join(outDir, 'models'), { recursive: true, force: true }); },
});

// `npm run build`        -> 多文件构建 (dist/)：index.html + 我的曲库 admin.html，适合 GitHub Pages / npm run server
// `npm run build:single` -> 单个 HTML 文件 (dist-single/index.html)，可直接双击打开或分享
// `npm run dev`          -> 开发服务器；/api 与 /uploads 代理到后台 (默认 8787)。
//                           后台没在跑时会自动在同一个终端里把它带起来，所以只需要这一条命令。
const API = process.env.API_URL || 'http://localhost:8787';

// 开发时自动启动后台（server/index.mjs）。已经有后台在跑、或指定了 API_URL / NO_API=1 时不启动。
const autoApi = () => ({
  name: 'auto-start-api',
  apply: 'serve',
  async configureServer(server) {
    if (process.env.API_URL || process.env.NO_API) return;
    try {
      const r = await fetch(API + '/api/health', { signal: AbortSignal.timeout(800) });
      if (r.ok) return console.log('  ➜  后台 API：已在运行（' + API + '）');
    } catch (_) { /* 没在跑，下面启动 */ }
    const child = spawn(process.execPath, [join(ROOT, 'server', 'index.mjs')], {
      cwd: ROOT, stdio: 'inherit', env: { ...process.env, MOB_LIFE_VIA_VITE: '1' },
    });
    const stop = () => { if (child.exitCode === null) child.kill(); };
    process.once('exit', stop);
    server.httpServer?.once('close', stop);
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile(), stripModels('dist-single')] : [autoApi()],
  // onnxruntime-web 自带 wasm（用 new URL(..., import.meta.url) 引用），不要让 Vite 预打包它
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: {
    proxy: { '/api': { target: API, changeOrigin: false }, '/uploads': { target: API } },
  },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
    rollupOptions: mode === 'single' ? {} : { input: { main: 'index.html', admin: 'admin.html' } },
  },
}));
