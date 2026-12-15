import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));

// public/models（写实人物，第三方授权、不允许再分发）默认不进构建产物；
// 运行时会从原始出处下载。只在自己机器上离线用时：INCLUDE_MODELS=1 npm run build
const stripModels = (outDir) => ({
  name: 'strip-licensed-models',
  closeBundle() { if (!process.env.INCLUDE_MODELS) rmSync(join(outDir, 'models'), { recursive: true, force: true }); },
});

// `npm run build`        -> 普通多文件构建 (dist/)：游戏 index.html + 曲库后台 admin.html，适合 GitHub Pages / npm run server
// `npm run build:single` -> 单个 HTML 文件 (dist-single/index.html)，可直接双击打开或分享（曲库后台以游戏内浮层形式使用，按 P）
// `npm run dev`          -> 开发服务器；/api 与 /uploads 代理到曲库后台 (默认 8787)。
//                           后台没在跑时会自动在同一个终端里把它带起来，所以只需要这一条命令。
const API = process.env.API_URL || 'http://localhost:8787';

// 开发时自动启动曲库后台（server/index.mjs）。已经有后台在跑、或指定了 API_URL / NO_API=1 时不启动。
const autoApi = () => ({
  name: 'auto-start-api',
  apply: 'serve',
  async configureServer(server) {
    if (process.env.API_URL || process.env.NO_API) return;
    try {
      const r = await fetch(API + '/api/health', { signal: AbortSignal.timeout(800) });
      if (r.ok) return console.log('  ➜  曲库后台：已在运行（' + API + '）');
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
  plugins: mode === 'single' ? [viteSingleFile(), stripModels('dist-single')] : [stripModels('dist'), autoApi()],
  server: {
    proxy: { '/api': { target: API, changeOrigin: false }, '/uploads': { target: API } },
  },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
    rollupOptions: mode === 'single' ? {} : { input: { main: 'index.html', admin: 'admin.html' } },
  },
}));
