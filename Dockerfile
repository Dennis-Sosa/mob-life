# Mob Life 完整版：网页 + 曲库后台（Express）。Azure Container Apps / 任何能跑容器的地方都能用。
#   docker build -t mob-life .
#   docker run -p 8787:8787 -e ADMIN_TOKEN=换成你的口令 -v "$PWD/data:/app/data" mob-life
# 写实人物模型（public/models）不会进镜像：授权不允许再分发，浏览器会从原始出处加载。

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
COPY public/playlist.json ./public/playlist.json
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
