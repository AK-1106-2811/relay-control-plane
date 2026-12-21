FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production MODE=live PORT=4310
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY server server
COPY bin bin
COPY package*.json ./
USER node
EXPOSE 4310
HEALTHCHECK --interval=60s --timeout=6s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server/index.js"]
