# rtk-memo 单容器：API + 归档引擎 + 站点构建 + 静态服务
FROM node:24-slim

WORKDIR /opt/rtk-memo

# 先拷依赖清单，利用层缓存；npm workspaces 会把 tsx 等提升到根 node_modules
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY site/package.json site/
RUN npm ci --no-audit --no-fund

# 再拷源码
COPY app app
COPY site site

ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8787

RUN chown -R node:node /opt/rtk-memo
USER node

EXPOSE 8787
CMD ["npm", "run", "start", "--workspace", "app"]
