# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3123 \
    DATA_DIR=/data

COPY package.json server.js ./
COPY shared ./shared
COPY public ./public

RUN mkdir -p /data/backups

EXPOSE 3123

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3123/api/health >/dev/null || exit 1

CMD ["node", "server.js"]
