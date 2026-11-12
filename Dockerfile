# syntax=docker/dockerfile:1
#
# Прод-образ mono. для Fly.io.
#
# Next.js собирается в standalone-режиме (`NEXT_OUTPUT=standalone` в
# `next.config.mjs`): в `.next/standalone` лежит `server.js` и только те файлы
# `node_modules`, которые реально нужны серверу. Поэтому финальный слой не
# тащит весь `node_modules` (≈1 ГБ) и не ставит Chromium: визуальный аудит
# аутрича выключен (`OUTREACH_VISUAL=0`), а Playwright подключается динамически.
#
# Render продолжает собираться без Docker и запускает `npm start` (`next start`),
# поэтому standalone включён только в этом образе, а не жёстко в конфиге.

# ── base ──────────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS base
# Телеметрия Next не нужна в CI/контейнере.
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ── deps ──────────────────────────────────────────────────────────────────────
# `.npmrc` содержит include=dev: Next.js нужны typescript (paths @/*),
# tailwindcss и postcss даже при NODE_ENV=production.
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

# ── builder ───────────────────────────────────────────────────────────────────
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Standalone-сборка: `.next/standalone/server.js` вместо `next start`.
ENV NODE_ENV=production
ENV NEXT_OUTPUT=standalone

# NEXT_PUBLIC_* инлайнятся в клиентский бандл НА СБОРКЕ — рантайм их уже не
# прочитает. Значения по умолчанию переопределяются в `fly.toml` → [build.args].
ARG NEXT_PUBLIC_SITE_URL=https://mono-site.fly.dev
ARG NEXT_PUBLIC_CANONICAL_URL=
ARG NEXT_PUBLIC_BASE_PATH=
ARG NEXT_PUBLIC_METRIKA_ID=
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_CANONICAL_URL=$NEXT_PUBLIC_CANONICAL_URL \
    NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH \
    NEXT_PUBLIC_METRIKA_ID=$NEXT_PUBLIC_METRIKA_ID

# Серверные секреты (Supabase, BlockBee, x402, LLM) на сборке не нужны:
# `prebuild` (sync-catalog) и `generateStaticParams` по контракту падают в
# файловый seed, если БД недоступна. Секреты приходят на рантайме из
# `fly secrets`, в образ не попадают.
RUN npm run build

# ── runner ────────────────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

# Не работаем от root. Пользователь `node` (uid 1000) уже есть в образе.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

USER node
EXPOSE 8080

# `server.js` создан Next в standalone-режиме; аргументов не требует.
CMD ["node", "server.js"]
