# 入画 完整版：网页 + 后台（曲库管理 / incompetech 配乐代理 / 深度模型代理 / 可选的 Claude 导演）。
# Google Cloud Run（infra/gcp）和 Azure Container Apps（infra/azure）用的都是这个镜像。
#   docker build -t into-the-frame .
#   docker run -p 8787:8787 -e ADMIN_TOKEN=换成你的口令 [-e ANTHROPIC_API_KEY=...] -v "$PWD/data:/app/data" into-the-frame
# 深度模型不打进镜像：第一次有人用时由 /api/model/ 从 Hugging Face 拉取并缓存到 data/cache/models。

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production PORT=8787 DATA_DIR=/app/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/music/schema.js ./src/music/schema.js
COPY src/direct/schema.js ./src/direct/schema.js
COPY public/playlist.json ./public/playlist.json
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
