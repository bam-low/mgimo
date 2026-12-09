# Установка «Кампуса» на свой сервер: сборка из исходников и рабочий образ.
# Для подписанных выпусков на VPS проекта используется ops/vps (отдельный процесс).
FROM node:24.22.1-bookworm-slim AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY scripts ./scripts
COPY vendor ./vendor
RUN npm ci --ignore-scripts && npm run security:prepare
COPY . .
RUN npm run db:generate && npm run build

# Одноразовый шаг: миграции базы при каждом запуске (аддитивные, повторный запуск безопасен).
FROM build AS migrate
CMD ["npx", "--no-install", "prisma", "migrate", "deploy"]

FROM node:24.22.1-bookworm-slim AS app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /src/.next/standalone/ /app/
USER node
EXPOSE 3000
CMD ["node", "server.js"]
