import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

// public/models（写实人物，第三方授权、不允许再分发）默认不进构建产物；
// 运行时会从原始出处下载。只在自己机器上离线用时：INCLUDE_MODELS=1 npm run build
const stripModels = (outDir) => ({
  name: 'strip-licensed-models',
  closeBundle() { if (!process.env.INCLUDE_MODELS) rmSync(join(outDir, 'models'), { recursive: true, force: true }); },
});

// `npm run build`        -> 普通多文件构建 (dist/)：游戏 index.html + 曲库后台 admin.html，适合 GitHub Pages / npm run server
// `npm run build:single` -> 单个 HTML 文件 (dist-single/index.html)，可直接双击打开或分享（曲库后台以游戏内浮层形式使用，按 P）
// `npm run dev`          -> 开发服务器；/api 与 /uploads 代理到曲库后台 (npm run server, 默认 8787)
const API = process.env.API_URL || 'http://localhost:8787';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile(), stripModels('dist-single')] : [stripModels('dist')],
  server: {
    proxy: { '/api': { target: API, changeOrigin: false }, '/uploads': { target: API } },
  },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
    rollupOptions: mode === 'single' ? {} : { input: { main: 'index.html', admin: 'admin.html' } },
  },
}));
