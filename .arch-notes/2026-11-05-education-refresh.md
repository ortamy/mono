# Брифинг: обновление раздела «Обучение» — 2026-11-05

Общий документ для всех, кто правит `content/education/*.mdx` в этой сессии.
Читать целиком до первой правки.

## Что делаем

Раздел «Обучение» (`/admin/education`) собирается из `content/education/*.mdx`
на этапе сборки (`lib/education.ts`). Материалы писались 28.10.2026, а продукт с
тех пор ушёл вперёд: админка переехала на новый хром, появились Developer Mode,
Настройки, Журнал фич, Уведомления, проекты/ретейнеры/партнёры, клиентский
Telegram-бот, BlockBee вместо Confirmo, аддон интеллекта. Задача — привести
инструкции в соответствие с кодом и добавить короткие названия для левого меню.

## Источники правды (читать, а не угадывать)

| Что | Где |
|---|---|
| Архитектура «как есть», вкладки админки, агенты, деньги | `ARCHITECTURE.md` (редакция 2026-11-04, раздел §3.4 — админка) |
| Вход в проект, стек, роуты, состояние базы | `docs/00-handoff/NEW_CHAT_CONTEXT.md` |
| Тарифы, лимиты, что нельзя обещать | `docs/01-product/PRICING.md` |
| Криптоплатежи и аддон интеллекта | `docs/BLOCKBEE_PAYMENTS.md`, `lib/payments/*` |
| Переменные окружения | `.env.example` (полный список с комментариями) |
| Хостинг и домен | `lib/site.ts`, `docs/03-development/DEPLOYMENT.md` |
| Релизы UI | `data/changelog.ts`, `lib/admin-i18n.ts` → `featureLog` |

Проверять по коду: `rg`/`Select-String` по `app/`, `lib/`, `components/`,
`supabase/migrations/`. **Если факт не подтверждается кодом — не писать его.**
Лучше короче, но правда.

## Проверенные факты на 2026-11-05

- **Прод:** `https://getmono.site` (один Node-сервер на Render, Frankfurt).
  Админка `/admin`, отдельные адреса `/admin/education`, `/admin/settings`.
  Старый хост `mono-79im.onrender.com` — внутренний URL Render, канон — домен.
- **Админка:** 22 вкладки в `components/admin/admin-dashboard.tsx` (`TABS`),
  порядок: overview, notifications, leads, payments, agents, actions, clients,
  dialogs, analytics, tasks, pipeline, promptbooks, roadmap, backlog, blog,
  content, projects, retainers, partners, parser, education, feature-log.
  Русские подписи — `lib/admin-i18n.ts` → `shell.tabs.*`.
- **Хром админки:** одна строка 44 px (`admin-top-bar.tsx`) — статус хранилища
  точкой, бейдж доступа, RU/EN, вход в настройки; на мобильном — лента разделов.
  Крупного H1 в визуальном слое нет.
- **Developer Mode** — нижний островок (`components/admin/dev-mode-*.tsx`,
  `/api/admin/dev-mode/*`, SSE `GET /api/admin/dev-mode/stream`): шесть целей,
  четыре модальные поверхности (run / stream / preview / HITL). Правки приходят
  предложениями и применяются **только в превью**; сайт, `content/`, `data/` и
  git не меняются. Живой сессии нет — включается демо-сценарий.
- **Настройки** — не вкладка `TABS`, а пункт подвала меню над «Выйти» и адрес
  `/admin/settings`: Developer Mode (мастер-выключатель), живой MRR (раз в
  минуту), стартовая вкладка. Живут в `localStorage` (`mono.admin.settings.v1`).
- **Журнал фич** — `data/changelog.ts` + тексты в `lib/admin-i18n.ts`
  (`featureLog`), без БД и API.
- **Уведомления** — единая лента (лиды, платежи, HITL, задачи, ошибки агентов,
  миграции), `/api/admin/notifications`.
- **Watchdog** — `overdue-tasks`, `stale-queue`, `critical-errors`, молчание
  Hunter; алерт в Telegram раз в день (`watchdog.yml`, `/api/cron/watchdog`).
- **CRO-агент** — детерминированные правила, баннер `cro-banner.tsx`.
- **Action Queue** — `action_queue`: агент только пишет черновик, наружу
  действует детерминированный код после одобрения человеком.
- **LLM виджета:** Jev (дешёвый фильтр, fail-open) → OpenRouter
  `deepseek/deepseek-chat` → бесплатная модель (демо) → DeepSeek direct
  (только на 402/502). **Внутренние агенты:** OpenRouter → DeepSeek → Vibecode.
- **Оплата:** BlockBee (USDT/USDC) — `POST /api/payments/blockbee/create`,
  `callback`, `/api/verify/blockbee`; ручной счёт в USD в Telegram → активация
  тарифа в админке. Confirmo — legacy-провайдер в `lib/payments/activate.ts`,
  новых счетов не выставляет. GEL не складывается с USD (`MONO_GEL_PER_USD`
  только для отображения).
- **Тарифы виджета:** Freemium — 200 **уникальных** диалогов; Старт $49,
  Рост $99, Премиум $199 в месяц; счётчик на платных тарифах в коде не
  ограничивает (лимит — только у free). Просроченный тариф считается
  бесплатным (`billingPlanOf`), после `plan_expires_at` действует free-лимит.
- **Аддон интеллекта:** Mindful / Super Smart — отдельные SKU, не меняют
  `accounts.plan`; цена и срок из env (`INTELLIGENCE_*_PRICE_USD`,
  `INTELLIGENCE_ADDON_DAYS`); без цены API отвечает 503, кнопок в кабинете нет.
- **Telegram, два бота:** студийный (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`,
  `TELEGRAM_WEBHOOK_SECRET`, вебхук `POST /api/widget/messages/`) и клиентский
  (`TELEGRAM_CLIENT_BOT_TOKEN`, `TELEGRAM_CLIENT_BOT_USERNAME`,
  `TELEGRAM_CLIENT_WEBHOOK_SECRET`, вебхук `POST /api/telegram/client/webhook`).
  У аккаунта свой `telegram_chat_id` (миграция 077) — переопределяет общий чат.
- **База:** миграции `000`…`077` (файла `036` нет), RLS deny-all без политик,
  доступ только `service_role`. `applied_migrations` — источник правды,
  стража `/api/admin/migrations-status` + агент `migration-guardian`.
- **Агенты:** ростер в таблице `agents` + файловый сид `SEED_AGENTS`
  (`lib/agents/store.ts`), `agent_type = worker|orchestrator`,
  `category = internal|client`. Промптбуки, пайплайн Hunter, задачи 6 типов
  (`content-draft`, `seo-audit`, `link-check`, `competitor-research`,
  `education-sync`, `manual`).
- **Обучение:** агент `education-sync` проверяет актуальность раздела,
  `npx tsx scripts/check-education.mts` — структура/ссылки/секреты,
  CI `.github/workflows/education.yml`.

## Формат файла (не ломать)

```mdx
---
title: "Длинное название для заголовка материала"
nav: "Коротко"            # НОВОЕ: 1–2 слова для левого меню
description: "Одна строка: что внутри и зачем"
group: "services"          # incidents | onboarding | services | product | sales | marketing | operations
order: 10                  # порядок внутри группы
owner: "Инфраструктура"    # кто отвечает за актуальность
reviewed: "2026-11-05"     # дата этой проверки
tags: ["render", "env"]    # по ним тоже ищет поиск
sources:                   # файлы проекта, которые материал описывает (должны существовать)
  - ".env.example"
  - "lib/telegram.ts"
---

# Длинное название материала

Вступление: 1–3 предложения — зачем материал и когда его открывают.

## Раздел аккордеона

Коротко, императивом: проверь → сделай → чем подтвердить.
```

- `##` — это аккордеон. Дублировать заголовки внутри файла нельзя.
- Markdown — подмножество (`lib/markdown.ts`): H1–H4, списки, таблицы, код,
  цитаты, ссылки. JSX и импортов нет.
- Локальные ссылки в тексте и все пути в `sources` должны существовать.
- Нельзя: секреты и токены (даже «для примера»), `TODO`/`TBD`/`FIXME`.
- Плейсхолдеры в командах — `<TOKEN>`, `<CHAT_ID>`, `$env:NAME`.

## Правила правки

1. **Точечно.** Не переписывать файл с нуля: сохранять структуру, тон и
   полезные команды. Убирать — только то, что стало неправдой.
2. **Обновить то, что устарело:** старые URL, названия вкладок и кнопок
   админки, пути, env-переменные, тарифы, способы оплаты.
3. **Добавить новое.** В каждом файле — 1–2 `##` раздела про фичи своей зоны,
   которых в тексте нет (Developer Mode, Настройки, Журнал фич, Уведомления,
   клиентский бот, `telegram_chat_id` аккаунта, BlockBee, аддон интеллекта,
   watchdog, CRO, Action Queue — по смыслу файла, не всё сразу).
4. **`reviewed: "2026-11-05"`** и новый `nav` — во всех файлах, которые правишь.
5. **Не трогать** код, другие `content/` и `docs/`, конфиги. Только свои `.mdx`.
6. Язык — русский; код/идентификаторы — английские.

## Короткие названия (`nav`) — назначены заранее

| Файл | `nav` |
|---|---|
| troubleshooting.mdx | Инциденты |
| agent-setup.mdx | Онбординг |
| service-local-dev.mdx | Локальный запуск |
| service-supabase.mdx | Supabase |
| service-render.mdx | Render |
| service-telegram.mdx | Telegram |
| service-openrouter.mdx | OpenRouter |
| service-deepseek.mdx | DeepSeek |
| service-jev.mdx | TypeSafe Jev |
| service-blockbee.mdx | BlockBee |
| service-calendar.mdx | Календарь |
| service-metrika.mdx | Метрика |
| service-github-actions.mdx | Actions |
| product-overview.mdx | Продукт |
| product-pricing.mdx | Тарифы |
| product-admin.mdx (новый) | Админка |
| sales-scripts.mdx | Скрипты |
| sales-retention.mdx | Удержание |
| sales-handoff.mdx | КП/счёт |
| marketing-content.mdx | Контент |
| operations-first-day.mdx | Первый день |
| operations-security.mdx | Безопасность |
| operations-cost.mdx | Стоимость |
| operations-backups.mdx | Бэкапы |
| operations-education.mdx | Правила раздела |

## Самопроверка

```powershell
npx tsx scripts/check-education.mts
```

Проверка структуры и ссылок; `WARN` про env/скрипты — не ошибка, но если
предупреждение про твою зону, лучше дописать. Финальный pre-flight (typecheck,
тесты, билд) запускает Lead — тебе достаточно своей проверки.
