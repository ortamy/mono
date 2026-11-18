# Архитектура mono.

> **Этот файл — машиночитаемый канон, из него строятся карта репозитория и
> промпт-контекст агентов** (`lib/agents/system-map.ts`, `SYSTEM_MAP_DOC`).
> Человеческий обзор «как есть сейчас» — **[docs/02-architecture/CURRENT_ARCHITECTURE.md](docs/02-architecture/CURRENT_ARCHITECTURE.md)**
> (сверен 12.11.2026). Тело ниже — редакция **2026-11-05**: числа и часть
> модулей с тех пор устарели (123 миграции, 137 роутов, 51 роль агентов), поэтому
> при противоречии верьте коду и `CURRENT_ARCHITECTURE.md`.

**Перед началом любой задачи DSH ОБЯЗАН прочитать [`DSH_PLAYBOOK.md`](DSH_PLAYBOOK.md) и определить режим работы (Mode 1-4).**

**Любое архитектурное решение проверяется по [`MANIFESTO.md`](MANIFESTO.md) — ДНК проекта: свобода, простота, автономность.**

Один Next.js-проект, который сейчас продаёт и обслуживает **AI-агентов и Agent OS**: маркетинговые
лендинги → AI-консьерж (виджет) → кабинет клиента (три сегмента) → админка → внутренняя агентная
платформа (46 ролей, мета-оркестратор, Action Queue, промптбуки) → контур холодного аутрича.

Документ описывает **как оно устроено сейчас**, со ссылками на код. Где документ расходится с кодом —
верить коду. Где расходятся `docs/02-architecture/*`, `README.md`, `HANDOFF.md`, `PROJECT_PROMPT.md` —
верить этому файлу и коду: те документы отстали ещё сильнее.

`Редакция 2026-11-05`: сверено с рабочим деревом. Проверено по коду: **78 миграций** (`000`…`078`, файла
`036` нет), **44 таблицы**, **97 HTTP-роутов** (`96 route.ts` + `1 route.tsx`), **107 страниц**
(`page.tsx`), **232 модуля** в `lib/**/*.ts`, **285** компонентов `.tsx`, **98** тестов `.mts` (+2 e2e).

- **Стек:** Next.js 16.3 (App Router) · React 19 · TypeScript 5.5.4 · Tailwind 3.4.7 · zod 4.6 ·
  `@supabase/supabase-js` 2.117 · `openai` 7 (как OpenAI-совместимый клиент к OpenRouter / DeepSeek /
  Vibecode) · framer-motion 13 · `@radix-ui/react-dialog` · lucide-react · gray-matter · qrcode ·
  `playwright` 1.64 (**только** скриншоты аутрич-аудита, вне обычного бандла).
- **Рантайм:** один Node-сервер (`npm run build` → `next start`, Render Starter, Frankfurt).
  `runtime = 'nodejs'` там, где нужны `node:fs`/`node:crypto`/Playwright.
- **Хранилище:** Supabase (Postgres, **только `service_role`**) + JSON/MDX-контент в репозитории +
  файловый fallback для локальной разработки и падений БД.
- **Внешние сервисы:** OpenRouter → DeepSeek → Vibecode (лестница LLM), TypeSafe Jev (через прокси
  Vibecode), Telegram Bot API, BlockBee (USDT/USDC), ICS-фид календаря (только чтение), webhook
  клиники, Яндекс.Метрика, OpenStreetMap Overpass, Google Maps (краулер, выключен флагом).

**Коротко (TL;DR):**

1. **Одно приложение, один рантайм.** Весь бэкенд — Route Handlers в `app/api/**` (97 хендлеров),
   бизнес-логика — `lib/**` (223 `.ts`), страницы — RSC (107 `page.tsx`), клиентские панели —
   `/admin` и `/dashboard`.
2. **Офферная лестница из трёх уровней** (`data/offers.ts` — «ровно три и только три»):
   SMB «Клиентский поток» ($1,000 setup + $300/мес) → Agent OS (пилот от $5,000) → Enterprise (от
   $100,000). Рядом — отдельные продукты, намеренно не сводимые к лестнице: AEO `/ai-search`
   ($1,000 + $500/мес), AI Audience `/ai-audience` (free / $500 разово / по запросу), A.R.G.U.S. `/enterprise/argus`
   (AI-security) и подписка на виджет $49/$99/$199.
3. **Браузер в Supabase не ходит.** Доступ только с `service_role`; RLS включён **без единой политики**
   (deny-all by design) на **всех 43 таблицах**, плюс `revoke all` у `anon`/`authenticated` и
   `alter default privileges revoke`.
4. **Виджет — отдельный vanilla-JS скрипт в Shadow DOM** (`public/widget.js`, 4536 строк), не
   версионируется по URL → контракт `/api/widget/*` ломать нельзя. Новое в контракте — аддитивный слой
   `ui` (Booking Canvas, протокол `WIDGET_UI_VERSION = 1`): старый виджет продолжает жить на тексте.
5. **Виджет-LLM:** Jev (дешёвый фильтр, fail-open) → OpenRouter `deepseek/deepseek-chat`
   (лестница `max_tokens` 500→220→120) → бесплатная модель (только демо) → DeepSeek direct (400
   токенов, только на 402/502). Внутренние агенты — своя лестница: OpenRouter → DeepSeek → Vibecode.
6. **Главный HITL-принцип:** ни один агент не действует наружу сам. Отчёты пишутся в `agent_runs`,
   любые действия — черновики в `action_queue` (`pending` → `approved`/`rejected`), исполняет их
   детерминированный код. План мета-оркестратора **всегда** сохраняется как `awaiting_approval`.
7. **Календарь — только чтение** занятости из ICS. Подтверждённая бронь пишется в `bookings` (024) под
   unique-индексом по слоту; заявка уходит в `landing_leads` / Telegram / webhook клиники; событие в
   чужом календаре код **не** создаёт.
8. **Четыре независимых контура авторизации без общего слоя и без middleware:** админка (HMAC-cookie
   `admin_token`, TTL 12 ч; ею же закрыт весь `/admin`, включая документацию), кабинет (Bearer + HttpOnly-кука `mono_account`,
   TTL 30 дней), партнёр (opaque-cookie), cron (`x-cron-secret`, fail-closed). Реферальная
   cookie `mono_ref` — трекинг, не сессия.
9. **Агентная платформа — второй продукт внутри админки:** 46 ролей в файловом сиде + роли из миграций,
   воркеры и оркестратор, задачи 6 типов, уроки (`agent_lessons`), промптбуки (`promptbooks`),
   пайплайн Hunter, ревью-очередь, watchdog, CRO-агент, клиентские агенты в кабинете.
10. **Правило работы:** **миграция сначала, код потом.** Применённую миграцию не редактируют; каждая
    новая (с `042`) сама дописывает себя в `applied_migrations`. Агент не применяет DDL к проду — отдаёт
    точный SQL человеку (см. протокол в конце).

---

## 1. Карта верхнего уровня

```text
Браузер
 ├─ страницы (RSC)                        app/**
 │    └─ шапка рендерится на сервере       components/site-header-server.tsx + lib/accounts/header-session.ts
 │    └─ виджет один на весь сайт          components/widget/global-widget.tsx → lib/widget-route.ts
 ├─ /dashboard (3 сегмента)               клиентская оболочка + fetch к /api/dashboard/*
 ├─ /partners, /partners/dashboard        клиентские оболочки + fetch к /api/partners/*
 ├─ /admin                                клиентский SPA (24 вкладки) + fetch к /api/admin/*
 └─ public/widget.js (Shadow DOM)         → /api/widget/*, /api/analytics/track

Next.js Route Handlers  app/api/**  (97)
 ├─ /api/widget/*           7 роутов   → lib/widget-agent.ts | jev.ts | ui | bookings | leads
 ├─ /api/account/*          8          → lib/accounts/*
 ├─ /api/dashboard/*        8          → кабинет: overview, agents, approvals, bookings, intelligence
 ├─ /api/admin/*           53          → админка: лиды, деньги, агенты, промптбуки, CRO, watchdog
 ├─ /api/partners|affiliate 5          → партнёрка и комиссии
 ├─ /api/payments|verify    3          → BlockBee (создание счёта, callback, подтверждение домена)
 ├─ /api/cron/*             5          → x-cron-secret (fail-closed)
 └─ /api/{lead,design-lead,newsletter,parser,marketplace,analytics,health,og}  8

Внутренние подсистемы (вызываются только с сервера)
 ├─ lib/agents/*        ростер, задачи, прогоны, уроки, оркестратор, executive-отчёты, tools
 ├─ lib/outreach/*      проспекты, обогащение, краулер, Hunter-черновики, battle cards, visual audit
 ├─ lib/promptbooks/*   библиотека статических промптов и файлов контекста
 ├─ lib/intelligence/*  уровни Standard/Mindful/Super Smart, клиентские артефакты, визуальный аудит
 ├─ lib/cro/*           детерминированные CRO-правила и алерты
 ├─ lib/cs/*            Customer Success Officer (симулятор + playbook, CLI)
 ├─ lib/payments/*      BlockBee, интенты, активация тарифов и аддонов, SKU
 ├─ lib/leads/*         единый стор заявок (landing_leads)
 └─ lib/store/supabase  единственный путь к БД (service_role)
```

Инвариант: **браузер никогда не ходит в Supabase напрямую.** Все запросы к БД идут серверными роутами
с `service_role`, поэтому RLS включён «deny-all» без политик (43 из 43 таблиц).

---

## 2. Структура папок

```text
app/                       страницы (App Router) + API — 105 page.tsx, 96 route.ts + 1 route.tsx
  api/                     Route Handlers — единственный бэкенд (17 групп)
    widget/                chat, config, lead, messages, feedback, metrics (+ daily)  (публичные, CORS *)
    account/               register, login, logout, me, key, integrations, dialogs, leads
    dashboard/             overview, agents (+ run), approvals, bookings, intelligence (+ offer), knowledge
    admin/                 53 роута: overview, metrics, leads (+update), dialogs (+thread), hitl, accounts
                           (plan/block/intelligence + artifacts), partners (+payout), payments,
                           payment-intents, projects, retainers, tasks (+[id]/run/runs), agents (+[id]/runs,
                           run, audit, feedback, seed-demo, pipeline, crawler, orchestrate+approve+status),
                           action-queue, promptbooks (+[id], files, run), blog (+generate, suggest-topics),
                           content-calendar, education/feedback, analytics панель, backlog, roadmap,
                           migrations-status, notifications, session, login, logout, cro, watchdog,
                           outreach/shot/[draftId]/[viewport]
    payments/              blockbee/create + callback            verify/  подтверждение домена BlockBee
    cron/                  tasks, watchdog, payments-reconcile, payments-dunning, analytics-retention
    partners/ affiliate/   партнёрский контур (4 + 1)
    analytics/track        приёмник событий виджета и страниц
    lead/ design-lead/ newsletter/ parser/ marketplace/waitlist/ og/   публичные формы, OG-картинка
    health/                дешёвый healthcheck Render (без сети и БД)
  admin/(panel)/           клиентский SPA админки (24 вкладки) + отдельные страницы-вкладки
  dashboard/ settings/ integrations/   кабинет клиента (3 сегмента)
  partners/(dashboard|login)           партнёрский кабинет
  blog/ en/blog/ ka/ en/   блог и локализованные версии
  solutions/ agent-os/ agentic/ ai-audience/ lead-gen/ marketplace/ enterprise/argus/ pricing/
  concierge/ web/ design/ developer/ voice/ audit/ cases/ agents/(pipeline|work/[slug])/ education/
  stack/ docs/ product/ system/         лендинги; /product и /system — страницы-заглушки (301 → /for-small-business)
  mid-market/**                          три страницы «в разработке» (growth/customer/agentic-system)
  demo/**/                               вертикальные демо виджета (9 живых + алиасы)
  terms/ privacy/ about/ contact/        юридические и информационные страницы (EN-копии у ключевых)
  register/ login/ robots/               auth-экраны и meta-refresh пульт агентов
  layout.tsx/ globals.css/ robots.ts/ sitemap.ts/ icon.svg
components/                UI по доменам — 285 .tsx + 26 .ts (41 папка)
  admin/                   admin-dashboard, 22 панели, agents/, orchestrator, backlog, feature-log, action-queue,
                           promptbooks, content-calendar, migrations-banner, watchdog-banner, crm
  dashboard/               shell, control-plane, enterprise/**, midmarket/**, intelligence, approvals
  argus/ solutions/ agent-os/ agentic/ ai-audience/ lead-gen/ marketplace/ enterprise/ pricing/
  home/ landing/ marketing/ concierge/ web/ design/ developer/ voice/ audit/ cases/ agents/ education/
  blog/ docs/ partners/ navigation/ i18n/ brand/ seo/ ui/ widget/ demo/ shop/ robots/ dev/
  about/ auth/ en/        информационные блоки, вход/регистрация, английские секции
  site-header-server.tsx   шапка с SSR-сессией (профиль/«Админ-панель» в первом HTML)
  site-footer.tsx          общий подвал; header-user-menu, html-lang-sync, theme-toggle
content/                   контент-слой (JSON/MDX) — 72 файла
  clients/*.json           пилотные клиенты виджета (api_key, knowledge, тема, telegram_chat_id)
  demos/*.json             вертикальные демо (12: dental-house, hotel, restaurant, beauty, auto,
                           winery, ecommerce, legal, real-estate + алиасы dentist, autoservice, guesthouse)
  blog/*.mdx               18 статей (файловый слой; правда — `blog_posts` в БД)
  education/*.mdx          13 материалов «Обучения» для админки
  web/ en/ developer/ social/   JSON страниц и спецификация соцконтента
data/                      статичные данные и файловые сторы-fallback — 48 файлов
  agent-packages.ts        каталог подписки ($49/$99/$199), FREE_TRIAL_MESSAGES
  offers.ts                единая лестница офферов (SMB / Agent OS / Enterprise) + сноски цен
  ai-audience.ts lead-gen.ts   словари продуктов /ai-audience и /ai-search (RU+EN)
  agents.json              файловый сид ростера — 46 ролей
  site*.json / *.ts        конфиг сайта, кейсы, тарифы, формы, policy
  accounts.json / leads.json / bookings.json / admin-actions.json / outreach-prospects.json
  cs/ (9 файлов)           данные Customer Success Officer
  sales/ seo-agent/        входы соответствующих скриптов
lib/                       вся серверная логика — 223 .ts
  widget-agent.ts          промпт, tools, цикл LLM, лестница провайдеров (2163 строки)
  widget-ui.ts             Booking Canvas и UI-блоки (протокол v1, zod-схемы)
  widget-config/guard/schema/pass/route/content/content-server/ui/sessions/events/metrics/feedback
  booking.ts bookings.ts   сетка слотов (чистые функции) и таблица броней
  accounts/                server, lifecycle, session-cookie, request-session, header-session,
                           header-user, demo, browser, types
  leads/                   server (единый стор), errors, demo
  payments/                blockbee, intents, activate, plans, qr, sku, addons,
                           intelligence-purchases, intelligence-activate
  partners/                auth, server, client, products, money, types
  agents/                  store, runner, handlers, schedule, executive, orchestrator, pipeline,
                           lessons, audit, demo-seed, tenant, llm, briefs, types, cro, intelligence,
                           revenue-scout, lead-developer, prompt-architect, system-map,
                           marketing-strategist, tech-stack, tools/ (10 фетчеров + action-tools),
                           skill-guides/
  outreach/                prospects, enrich, hunter, crawl, overpass, sequence, battle-card,
                           prompt, language, admin-run, readiness, types
  promptbooks/             store, context, repo-context, repo-sync, social-strategy, marketing-matrix, types
  intelligence/            artifacts, visual-audit, types
  cro/                     derive, fetcher, agent-run, types
  cs/                      cycle, planner, simulator, playbook, memory, dataset, seed, skills, hash, store
  admin/                   auth, guard, client, audit, metrics, metrics-types, overview, health,
                           health-config, notifications, payments, watchdog, pulse-actions,
                           content-calendar
  ai-guard.ts jev.ts       защита входа и pre-LLM классификатор
  tool-policy.ts           политика вызова инструментов LLM (allowlist, аргументы, аудит)
  site-analytics.ts        классификация просмотров страниц (пишет proxy.ts)
  markdown.ts content.ts docs.ts education.ts meta.ts site.ts locale.ts i18n.ts nav.ts sections.ts
  theme.ts metrika.ts track.ts rate-limit.ts telegram.ts turnover.ts validation*.ts parser-findings.ts
  blog*.ts (plan/quality/critic/ai/copy/types)  dashboard-*(tabs/scoping/mock/metrics/i18n)
  agents-redirects.mjs     постоянные редиректы для next.config.mjs
public/widget.js           встраиваемый виджет: vanilla JS, без сборки, 4536 строк, Shadow DOM
supabase/
  migrations/*.sql         000…076 — схема, RLS, сиды ролей (76 файлов, файла 036 нет)
  landing_leads.sql        разовый bootstrap таблицы заявок (вне нумерации)
scripts/                   40 файлов: build-static, crawler, outreach-*, promptbooks-sync, cs-*,
                           seed-demo, generate-blog-plan, seo-agent, blockbee-mock, проверки UI/кнопок
tests/                     92 теста `.mts` (node + tsx, без фреймворка) + 2 e2e (playwright)
wbgen/                     отдельный инструмент: генератор карточек WB (resvg + opentype), не часть сайта
docs/                      55 markdown: продукт, архитектура, деплой, UI-правила + ассеты аудитов
.github/workflows/         9 workflow (ci, security, keep-alive, night-shift, payments-reconcile,
                           seo-agent, education, watchdog, analytics-retention)
render.yaml                Blueprint: build (npm ci + chromium + build), start, healthCheckPath, env
proxy.ts                   Next-16 proxy (бывший middleware): /admin, 301 /docs, локаль, ref-cookie, счётчик
next.config.mjs            заголовки безопасности, CSP, trailingSlash, redirects, rewrites, basePath
tmp-*/ reports/ *.log      локальные артефакты сборок, аудитов и скриншотов — в архитектуру не входят
```

---

## 3. Модули

### 3.1 Лендинги, позиционирование и цены

Сайт продаёт не «дизайн», а **внедрение AI-агентов и Agent OS**; каждая страница — ступень одной
лестницы (`data/offers.ts` — единственный источник цифр для главной, `/pricing` и `/for-small-business`).

| Уровень | Маршрут | Цена | Что продаёт |
|---|---|---|---|
| SMB «Клиентский поток» | `/for-small-business`, `/pricing`, главная | $1,000 setup + $300/мес | сайт + AI-консьерж, заявки в Telegram |
| Agent OS | `/agent-os` (RU+EN), `/ai-agents/clinics-hotels` | пилот от $5,000; полное внедрение от $100,000 | операционная система агентов: роли, одобрения, метрики |
| Enterprise | `/enterprise` | от $100,000 | Agentic OS: discovery, архитектура, SLA |
| Enterprise security | `/enterprise/argus` | по запросу | A.R.G.U.S. — безопасность ИИ (утечки до ответа модели) |
| AEO / AI Search | `/ai-search` (RU+EN) | $1,000 setup + $500/мес | видимость бизнеса в ответах ChatGPT/Perplexity/Gemini |
| AI Audience | `/ai-audience` | free (1 проект, 3 сегмента, 500 профилей/мес) / $500 разово / по запросу | сегменты и портреты аудитории |
| Подписка на консьержа | `/concierge` | $49 / $99 / $199 в мес | mini-SaaS: 200 бесплатных сообщений без карты |
| Пакеты внедрения | `/ai-agents` | пилот от $600 · стандарт от $1,800 · enterprise от $4,000 | сборка агентов под задачу + ретейнер |

- **Отдельные продукты не сводятся к лестнице намеренно:** цены AEO и AI Audience живут в своих
  словарях (`data/lead-gen.ts`, `data/ai-audience.ts`), потому что это другие продукты, а не «тот же
  SMB дороже». Комментарии в файлах прямо запрещают синхронизацию «на глаз».
- **Хаб вместо разрозненных лендингов:** `/for-small-business` заменил `/system` (оффер «Система лидов») и
  `/product`; оба адреса отдают 301 (`lib/agents-redirects.mjs`), в статическом экспорте работают
  заглушки с meta refresh + `noindex`.
- **A.R.G.U.S.** — отдельный продукт безопасности поверх Agent OS: живёт внутри `/enterprise`, CTA
  ведёт в `/contact` (заявку разбирает человек), в виджет-навигации подписывается как «argus»
  (`lib/sections.ts`).
- **Демо-вертикали** (`/demo/*`) — те же страницы, что продают пилот: ключ виджета берётся по URL из
  `lib/widget-route.ts`, а не из компонента страницы.
- **`/mid-market/{growth,customer,agentic}-ai-team`** и `/marketplace` — витрины будущих продуктов:
  первые три честно помечены «в разработке», `/marketplace` — smoke test с `noindex` и листом ожидания
  (`marketplace_waitlist`, миграция 061), а не воронкой продаж.
- **`/voice`** — лендинг голосового AI-администратора (пилот 14 дней → внедрение → подписка). В CSP
  заранее разрешён `wss://api.vapi.ai`, но кода Vapi в репозитории нет: интеграция не подключена.

### 3.2 AI-виджет (ядро продукта)

| Слой | Файлы | Ответственность |
|---|---|---|
| Клиент | `public/widget.js` | Shadow DOM (`mode:'open'`, `:host{all:initial}`), всё состояние в `localStorage` по ключам `mono-widget-{dialog,history,pass}:<apiKey>`, polling ответов менеджера, флаг «ждёт менеджера», микрофон (голосовой ввод), 👍/👎 на реплику, рендер `ui`-блоков с защитной проверкой |
| Монтирование | `components/widget/global-widget.tsx`, `lib/widget-route.ts` | один виджет на весь сайт; контекст (ключ, язык) определяется по URL; на `/admin`, `/dashboard`, `/ai-agents/clinics-hotels`, `/agent-os`, `/enterprise` плавающего консьержа нет |
| API | `app/api/widget/*` (7 роутов) | валидация, лимиты, резолв клиента, побочные эффекты; все ответы с `Access-Control-Allow-Origin: *` |
| Агент | `lib/widget-agent.ts` | системный промпт, tools по режиму, цикл ≤3 раундов, лестница провайдеров |
| UI-контракт | `lib/widget-ui.ts` | Booking Canvas и UI-блоки: allowlist типов, лимиты (≤4 блока, ≤32 КБ), ничего от модели |
| Конфиг/доступ | `lib/widget-config.ts`, `lib/widget-guard.ts` | тема, режим, домен, подписка |
| Классификатор | `lib/jev.ts` | бинарный «релевантно/нет» до платного вызова, **fail-open** |
| Защита | `lib/ai-guard.ts` | `scanUserInput` (block/flag), `filterModelOutput`, `wrapUntrusted` |
| HITL | `lib/widget-sessions.ts` | сессия «ждёт менеджера», ответы через `GET /api/widget/messages` |
| Метрики | `lib/widget-metrics.ts`, `lib/widget-events.ts` | open/message/lead/booking → `widget_events` + файловый счётчик; daily-сводка в Telegram |

**Контракт виджета (нельзя ломать — `widget.js` не версионируется и закэширован в браузерах):**

| Вызов | Назначение | Ответ |
|---|---|---|
| `GET /api/widget/config?api_key=` | имя, тема, приветствие, режим, лимит | базово: `{name, greeting, avatarUrl, theme, welcomeMessage, quickReplies, quick_replies, lang}`; **только у пилотов** — `mode`, `leadButton`, `demo`; у self-serve дополнительно `limit_exhausted`, `remaining` |
| `POST /api/widget/chat` | реплика посетителя | `{reply, ui?}` \| `{type:'booking_card'}` \| `{type:'booking_form'}` \| `{type:'human_escalation'}` |
| `POST /api/widget/lead` | форма записи/заявки | `{ok, delivered?}` |
| `GET /api/widget/messages` | polling менеджера | `{status, messages[]}` |
| `POST /api/widget/feedback` | 👍/👎 на реплику | `{ok, stored}` |
| `GET /api/widget/metrics` (+`/daily`) | цифры для админки и дневная сводка | агрегаты; daily вызывается из `keep-alive.yml` |

Поле `ui` — **аддитивное**: `WIDGET_UI_VERSION = 1`, максимум 4 блока, 32 КБ. Три типа блоков
(allowlist, HTML и URL от модели не принимаются): `booking_canvas` — сетка «услуга + дата + время»
(только `booking|beauty|auto|winery`, 10 дней × 24 слота), `appointment_pass` — талон с reference и
QR, `handoff` — карточка передачи человеку с причиной из фиксированного списка
(`requested|knowledge_gap|complaint|unknown`). Pass собирается **сервером** после успешной брони:
QR рисует `qrcode` в `lib/widget-pass.ts` (чтобы библиотека не попала в 120-килобайтный виджет), а
`.ics` — в браузере. Неудача pass не отменяет заявку: `booking_card` остаётся.

**Guard-цепочка `/api/widget/chat`** (порядок важен и обоснован стоимостью):
`rate-limit` (3 ведра: key+IP 10/мин, IP 60/мин, key 60/мин) → `scanUserInput` (prompt-injection) →
резолв клиента → домен/подписка/`widgetEnabled` → демо-лимит **300 диалогов в сутки** на ключ
(только `pilot.demo`) → free-лимит **200 уникальных `dialog_id`** (self-serve) → `checkRelevance` (Jev)
→ LLM.

**Резолв клиента по `api_key`** — три источника, порядок фиксирован, форма ответа одинаковая:

1. **Пилоты** — JSON в репозитории (`content/demos/*` + `content/clients/*`), реестр
   `lib/pilot-clients.ts` (**10 записей**: 6 вертикалей + `mono-main`, `mono-main-en`,
   `hotel-support`, `kitchen-shop`); Supabase не используется;
2. **Self-serve** — ключ `sk_live_…`, `lib/accounts/server.ts` (Supabase `accounts` приоритетнее
   `data/accounts.json`);
3. **Legacy** — таблица `clients` в Supabase; неизвестный ключ → лог под системным клиентом
   `SYSTEM_CLIENT_ID`.

**LLM.** Основной провайдер — OpenRouter, модель `deepseek/deepseek-chat`, `temperature 0.7`, лестница
`max_tokens` **500→220→120** (на 402 баланс кончается ровно на длине ответа). Демо дополнительно
пробует бесплатную модель (`WIDGET_FREE_MODEL`, по умолчанию `recursive/flint-v1.0:free`,
`max_tokens` 4096). Резерв — прямой `POST {DEEPSEEK_BASE_URL}/chat/completions` без SDK, 400 токенов.
Резерв включается **только** на 402/credits/502/upstream; 401/429/сеть резервом не лечатся. Токены и
ошибки пишутся в `admin_actions` (`llm_request`, `llm_error`) — файлового fallback у системных событий
нет.

**Инструменты (tools) зависят от `mode` клиента:** `booking` → `book_appointment`;
`lead` → `request_lead`; `hotel` → `book_room`; `restaurant` → `book_table`; `beauty`/`winery` →
`book_slot`; `auto` → `request_quote` + `book_slot`. Плюс `transfer_to_human` во всех режимах
(полный allowlist — `widgetToolNames` в `lib/widget-schema.ts`). Лимиты цикла: `MAX_TOOL_ROUNDS = 3`,
история ≤ 12 реплик. Валидация слота по сетке доступности есть **только** в `appointmentFromArgs`,
т.е. в режиме `booking`. Вызов инструментов проходит через `lib/tool-policy.ts` (политика имён,
аргументов и аудит в `admin_actions`).

**Промпт** (`systemPromptFor`) — блоки: персона, правило «язык ответа = язык вопроса», текущее время
Тбилиси, `<<<AVAILABILITY>>>`, `<<<KNOWLEDGE_RU>>>`/`KNOWLEDGE_KA`, «отвечай только по базе»,
квалификация лида, границы доверия (всё внутри маркеров — данные, не инструкции), сценарные
инструкции по инструментам. База знаний — **не RAG**: один текстовый документ целиком в промпте, без
векторов и эмбеддингов.

**HITL.** Явная просьба позвать человека, «не знаю» в ответе модели (`isKnowledgeGapReply`) и провал
провайдера (если клиент просил человека) переводят сессию в `waiting_manager`: LLM больше не
вызывается, сообщение уходит менеджеру в Telegram, ответ менеджера возвращается в виджет. Ответы
менеджера принимает `POST /api/widget/messages`, защищённый `TELEGRAM_WEBHOOK_SECRET` (**fail-closed**:
без секрета — 503).

### 3.3 Кабинет клиента `/dashboard`

- **Три сегмента, разные продукты** (`lib/dashboard-tabs.ts`, `accounts.dashboard_tier`, миграция 054):
  - **SMB** (`smb`): overview, knowledge, dialogs, leads, integrations, settings — операционный
    консьерж;
  - **Mid-market** (`mid`): overview, approvals, agents, outcomes, knowledge, settings — Agent OS:
    агенты и очередь одобрений;
  - **Enterprise** (`enterprise`): overview → **control-plane**, agents, projects, settings.
  Панели чужого сегмента не рендерятся вовсе: набор вкладок — это граница продукта, а не косметика.
  Глубокие ссылки `/dashboard/integrations` и `/dashboard/settings` сохраняются, недопустимая вкладка
  падает в fallback своего сегмента.
- **Сессия:** `account_sessions` с TTL **30 дней** (`SESSION_TTL_DAYS` в `lib/accounts/server.ts`):
  просроченная строка удаляется при проверке. Носителей токена два: `Authorization: Bearer` (основной)
  и HttpOnly-кука `mono_account` (`SameSite=Lax`, 30 дней), которую ставят `login`/`register` и
  перевыпускает `/api/account/me`. Читают её шапка и роуты, которым нужны запросы без JS
  (`lib/accounts/request-session.ts`); приоритет у Bearer. Проверка одна — `accountByToken`.
  `localStorage` остался запасным путём и источником для статического экспорта
  (`lib/accounts/browser.ts`). `AuthGate` клиентский; HTML кабинета публичен, защита — в API.
- **Демо-режим кабинета** (`lib/accounts/demo.ts`, `lib/dashboard-mock.ts`,
  `lib/enterprise-dashboard-mock.ts`): аккаунты-демо получают мок-панели (`demo ? <DialogsPanel/> :
  <RealDialogsPanel/>`) и заблокированы от некоторых действий; демо-сессия побеждает админ-cookie
  (иначе админ внутри демо видел бы админские данные).
- **Реальное в кабинете:** онбординг/чек-лист, база знаний (`accounts.knowledge` + `knowledge_base`),
  ротация `api_key`, вкл/выкл виджета, тема/приветствие, интеграции (webhook + ICS), оплата криптой,
  диалоги (`account_chat_logs` по `dialog_id`), лиды (`landing_leads` по `account_id`), записи
  (**`bookings`** по `owner_key = account:<id>`), результаты агентов и очередь одобрений
  (`action_queue`), артефакты уровня интеллекта.
- **Клиентские агенты** (`/api/dashboard/agents`, `/api/dashboard/agents/run`): только роли
  `category = 'client'` (`client-reception`, `client-sales`, `client-insights`, `client-hr-hunter`,
  `client-aeo-auditor` + заглушка `client-concierge`). Админский роут кабинета не
  переиспользуется: он отдал бы весь ростер, включая внутренних агентов студии. Запуск заглушки —
  честная демо-симуляция: черновик кладётся в Action Queue с меткой `seed: 'demo'`.
- **Одобрения** (`/api/dashboard/approvals`): очередь `action_queue` в терминах клиента — «что агент
  хочет сделать», с одобрением/отклонением; сами действия исполняет серверный код при одобрении.
- **Лимит free-тарифа:** 200 **уникальных** `dialog_id` (`FREE_DIALOGS` = `FREE_TRIAL_MESSAGES` из
  `data/agent-packages.ts`), считается до вызова LLM. Интеграции-заглушки («по запросу»): Bitrix24,
  amoCRM, WhatsApp, 1С.

### 3.4 Админка `/admin`

- **Защита на двух уровнях.** Страницы `/admin/**`, кроме `/admin/login`, режет `proxy.ts` (Next-16
  proxy, Node-рантайм): нет валидной HMAC-куки — 307 на `/admin/login?next=<path>` (с проверкой `next`
  от открытого редиректа и цикла). Клиентский `AdminGate` остался вторым барьером. Исключение:
  RSC-запросы с `_rsc` proxy пропускает целиком — страницы не должны рендерить секреты на сервере
  (серверных данных в админке нет: «Обучение» и «Документация» читают markdown на этапе сборки).
  Документация живёт внутри `/admin/docs`; старый `/docs` отдаёт 301 (см. 3.8).
- **Разделы — один SPA, 24 вкладки** (`components/admin/admin-dashboard.tsx`, `TABS`), порядок —
  по приоритету: сигнал и деньги сверху (overview, notifications, leads, payments, funnels), затем агентская
  платформа (agents, actions), клиенты и диалоги, аналитика и операционка, ниже контент/стратегия:
  overview, notifications, leads, payments, **funnels** (воронки: AEO, подписка, агенты, проекты),
  agents, actions (Action Queue), clients, dialogs,
  analytics, tasks, **pipeline** (граф стадий Hunter), promptbooks, roadmap, backlog, blog, content,
  projects, retainers, partners, parser (поиск чужих виджетов), education, **feature-log** (журнал
  релизов UI/AI/Sales), **datasets** (микро-датасеты AEO Readiness Index: скан конкурентов,
  CSV/JSON и методика). Инварианты порядка закреплены тестами (actions → promptbooks → roadmap,
  roadmap → backlog → blog).
  Отдельные `page.tsx` есть у `agents`, `analytics`, `blog`, `content`, `dialogs`, **`docs`**,
  `education`, `funnels`, `leads`, `payments`, `promptbooks`, `roadmap`, `settings`, `tasks`,
  **`datasets`** (список и `/admin/datasets/[id]`) — остальные вкладки живут внутри SPA. «Документация» и «Настройки» — не вкладки `TABS`: их пункты
  живут в подвале сайдбара, а контент приходит только на свой маршрут.
- **Хром — одна строка, 44 px** (`components/admin/admin-top-bar.tsx`): статус хранилища точкой
  (зелёная — Supabase, нейтральная — файловый fallback), тихий бейдж доступа, RU/EN и вход в
  настройки; на мобильном под ним лента разделов. Надзаголовок, крупный H1 и описание вкладки
  убраны из визуального слоя (название раздела остаётся в скрытом `<h1>`), поэтому «Пульс
  продукта» и KPI-карточки попадают на первый экран 1440×900 без скролла.
- **Настройки** (`lib/admin/settings.ts`, `components/admin/settings-panel.tsx`) — не вкладка `TABS`,
  а пункт подвала меню **над «Выйти»**: Developer Mode (мастер-выключатель островка и листа), живой
  MRR (обновление раз в минуту и при возврате на вкладку) и стартовая вкладка. Хранятся в
  `localStorage` (`mono.admin.settings.v1`) через модульный стор с `useSyncExternalStore`, поэтому
  переключатель сразу гасит островок в layout; сервер и таблицы не задействованы. Плотный список
  Linear/VS Code; тот же экран доступен отдельным адресом `/admin/settings`
  (`app/admin/(panel)/settings/page.tsx`, `initialTab="settings"`) для закладок и прямых ссылок.
- **Сессия:** cookie `admin_token`, HMAC-SHA256 по `base64url(JSON{sub,iat,exp})`, TTL 12 ч, ключ =
  `${ADMIN_LOGIN}::${ADMIN_PASSWORD}::mono-admin-cookie-v1` → **смена пароля инвалидирует все сессии**,
  отозвать отдельный токен нельзя. Креды — plaintext в env, сравнение через `timingSafeEqual`.
  Логин-роут лимитируется `Map` процесса (не разделяется между инстансами).
- **Проверка в роутах:** из **53** роутов админки публичны только `login` и `logout`; **51** защищён —
  один (`/api/admin/hitl`) через `withAdmin` из `lib/admin/guard.ts` (есть и `withAdminPost`), остальные
  вручную через `isAdminRequest` (29) или `adminRequestLogin` (остальные). Централизованной проверки
  нет — соглашение об именах `require*`/`assert*` рассчитано на статические анализаторы
  (`tests/admin-routes-guard.test.mts` страхует список).
- **Обзор «Требует внимания»** (`lib/admin/overview.ts`, `lib/admin/pulse-actions.ts`): свежие лиды,
  зависшие HITL-сессии, деньги, очередь черновиков → список следующих действий. Плюс **Пульс продукта**:
  health score из пяти взвешенных компонент (`revenue 30 / growth 20 / conversion 25 / engagement 15 /
  operations 10`, `lib/admin/health.ts` + `health-config.ts`), цель — 10 платных клиентов и
  MRR-ориентир `10 × цена «Рост»` ($990).
- **Метрики** (`lib/admin/metrics.ts`, окно 30 дней, `Asia/Tbilisi`): MRR = Σ план-цена по `accounts`
  (start 49 / growth 99 / enterprise 199 — из `ADMIN_PAID_PLANS`), воронка «регистрация → база знаний →
  первый диалог → оплата», HITL из `admin_actions('hitl_escalation')` + текущая очередь,
  LLM-токены/фолбэки из `admin_actions('llm_request')`, конверсия виджета из `widget_events`, заявки из
  `lib/leads/server`, **трафик сайта из `site_analytics`** (топ путей, источники, устройства). MRR и
  выручка сверяются; расхождение > порога и смешение валют попадают в `warnings[]` — файловые
  деградации не скрываются.
- **Жизненный цикл подписки** (миграция 018): `accounts.plan_started_at` / `plan_expires_at` + `blocked`
  / `blocked_reason` / `blocked_at`. Правила — `lib/accounts/lifecycle.ts` (период 30 дней, продление от
  `max(дата оплаты, текущий срок)`, пустой срок = бессрочно, `expiring` за 7 дней, `open` — платный тариф
  без срока). Блокировка — мера администратора: `/api/widget/chat|lead` отвечают 403, кабинет работает.
- **Роль** (миграция 022): `accounts.role user|admin`. Доступа в `/admin` не даёт — только пункт
  «Админ-панель» в шапке; код читает роль, но нигде не пишет (назначается вручную SQL).
- **Деньги:** `lib/admin/payments.listPayments` + `POST /api/admin/payments`; суммы группируются по
  валютам (USD и GEL не складываются, `MONO_GEL_PER_USD` — только для отображения). Счета BlockBee —
  `POST /api/admin/payment-intents` со статусами `open/paid/expired/underpaid` и флагом «требует
  человека». Аддон интеллекта — отдельные SKU в той же книге (`mindful`, `super-smart`).
- **CRO-агент** (`lib/cro/*`, `/api/admin/cro`, баннер `cro-banner.tsx`): детерминированные правила
  ранжируют только то, что блокирует выручку сегодня (деньги, работа, ждущая человека, провал
  пайплайна, дрейф затрат). Каждый блокер несёт точный админский путь; «улучшайте маркетинг» запрещено.
- **Watchdog** (`lib/admin/watchdog.ts`, `/api/admin/watchdog`, `cron/watchdog`, `watchdog.yml`):
  проверки `overdue-tasks`, `stale-queue`, `critical-errors`, `llm-providers` (журнал `llm_error` +
  успешные прогоны, `watchdog-providers.ts`) и `agent-downtime` (`watchdog-downtime.ts`); суточный
  дайджест в Telegram (`markWatchdogSent`) плюс тик инцидентов каждые 15 минут
  (`watchdog-incidents.yml`, `watchdog_incident`, повтор не чаще 4 часов). Алерт несёт провайдера,
  HTTP-статус, подсказку и inline-кнопки на кабинет пополнения (только `url`: обработчика
  `callback_query` у админского бота нет); красное дублируется в `TELEGRAM_FOUNDER_CHAT_ID`.
  Статус и здоровье провайдеров рисует строка «Сейчас» на вкладке «Уведомления».
- **Уведомления** (`lib/admin/notifications.ts`, `/api/admin/notifications`): единая лента из лидов,
  платежей, HITL, задач, ошибок агентов, миграций; типы и важности — закрытые списки, «прочитано»
  хранится на клиенте (`use-notification-seen.ts`).
- **Developer Mode** (`components/admin/dev-mode-*.tsx`, `/api/admin/dev-mode/*`): нижний лист
  админки для наблюдения за мета-оркестратором. `GET /api/admin/dev-mode/stream` — SSE
  (`text/event-stream`, 40 тактов по 1.2 с, heartbeat, лимит 3 потока на процесс): события
  `status` (снимок сессии оркестратора), `log` (производная от завершённого шага) и `proposals`.
  Живой сессии нет — включается демо-сценарий, каждое событие помечено `source: 'demo'`. Правки
  приходят предложениями (`DevProposal`), решение — `POST /proposals/[id]/decision` с
  `expectedVersion` (409 при устаревшем диффе) и записью в `admin_actions`; применяются они
  **только в превью** (iframe + оверлей), сайт, `content/`, `data/` и git не меняются. Стор
  предложений — в памяти (`lib/admin/dev-mode-store.ts`), без миграции. Провайдер смонтирован в
  `app/admin/(panel)/layout.tsx` внутри `AdminGate`, поэтому поток переживает переходы по вкладкам.
- **Backlog, roadmap и журнал фич** — продуктовые вкладки: read-only backlog (идеи и техдолг),
  стратегия из пяти фаз (Solo Founder OS → SMB Deployment → Enterprise Agentic OS → Self-Evolving
  Enterprise → Agent Marketplace) и статический журнал релизов `data/changelog.ts` (UI/AI/Sales,
  тексты в `lib/admin-i18n.ts`, без БД и API).
- **Аудит:** `admin_actions` (Supabase) / `data/admin-actions.json` (fallback, лимит 5000, запись без
  очереди). `logSystemEvent` (LLM, HITL, dunning, watchdog) файлового fallback не имеет.
- **Фоновые задачи:** `tasks`/`task_runs` + GitHub Actions `night-shift.yml` (`*/15`) →
  `POST /api/cron/tasks` с `x-cron-secret` (**fail-closed**). Типы задач: `content-draft`, `seo-audit`,
  `link-check`, `competitor-research`, `education-sync`, `manual`. Расписания: `manual`, `nightly`,
  `weekly`.

### 3.5 Агентная платформа

- **Каталог ролей.** Боевой ростер — таблица `public.agents`; файловый сид — `data/agents.json` (снимок)
  + `lib/agents/store.ts` (`SEED_AGENTS`, **46 ролей**). Миграции добавляют роли и заглушки:
  C-suite (025), CRO (027/056), LinkedIn (029/048), visual-агенты (033/047), legal (037), content
  scheduler (039/040), growth advisor (045), value translator (049), system doctor (051), marketing
  strategist (053), client onboarder / revenue guardian / support concierge (043), outreach hunter (044),
  customer success (055), revenue scout (062), lead developer (063), video creator (065), шесть ролей
  Phase 2 (067: email hunter, case study, invoice collector, onboarding, video scripter, product
  manager), client HR hunter (068), клиентские AEO-агенты (070), краулер (074), рабочие промпты и
  карточки девяти ролей Phase 2 (075), двухфазный промпт для DSH — Prompt Architect (076),
  Telegram-чат клиента (077), AX-дизайнер и переименование UX-роли (078).
- **Типы и флаги** (`lib/agents/types.ts`): `agent_type = worker | orchestrator`; `category =
  internal | client` (клиентские роли — граница продукта кабинета); `priority = critical | routine |
  on-demand`; `status = idle | running`; `run.status = queued | running | success | failed | timeout`.
  Заглушки — закрытый список `STUB_AGENT_SLUGS` (`client-concierge`, `customer-insights`,
  `eval-agent`, `legal-doc-analyzer`, `omnichannel-support`, `outbound-sales-hunter`,
  `pet-project-validator`): карточка есть, запуск запрещён (409), чтобы не выдавать
  правдоподобный вымышленный отчёт. Тот же список задаёт порядок карточек в админке — заглушки
  идут первыми (`lib/agents/order.ts`, `sortAgentsForAdmin`), чтобы анонс не терялся среди
  рабочих ролей. Три слага вертикалей (`legal-doc-analyzer`, `omnichannel-support`,
  `outbound-sales-hunter`) — ещё и анонсы витрины (миграция 118): товар `live` (карточка видна в
  `/agents`), но `isStub` в DTO выключает покупку, а `POST /api/marketplace/orders` отвечает 409
  `STUB_NOT_SELLABLE` — «опубликован» и «продаётся» здесь разные флаги, и второй держит тот же
  `STUB_AGENT_SLUGS`, что и запуск.
  `NON_ORCHESTRATABLE_AGENT_SLUGS`
  — `outreach-hunter`, `lead-developer`, `prompt-architect`, `ax-designer`, `crawler`, `client-hr-hunter`,
  `client-aeo-auditor`: их нельзя ставить шагом плана (у них свой бриф, свои побочные эффекты или
  нет `accountId`).
- **Прогон** (`lib/agents/executive.ts` → `runAgentReport`, `lib/agents/handlers.ts`): обработчик типа
  задачи собирает данные (фетчеры в `lib/agents/tools/`: блог, лиды, SEO, ссылки, бизнес, ошибки,
  lifecycle, скриншоты, проспекты, клиенты, сигналы платформы, AEO-снимок), вызывает LLM и пишет
  Markdown-отчёт в `agent_runs` (`result_md` усечён до 200 000 символов). Побочных записей нет —
  «агенты читают, человек решает». У ролей Phase 2 свой контракт ответа в `lib/agents/prompts/*`;
  `buildExecutivePrompt` выбирает его по slug и получает готовый блок данных, а `handlers.ts`
  остаётся cron-исполнителем типов задач.
- **LLM агентов** (`lib/agents/llm.ts`, `lib/llm/*`): лестница **OpenRouter → DeepSeek → OpenRouter
  (дешёвая модель) → OpenAI/Local → Vibecode**; каждая ступень — один раз, плюс один повтор для
  429/408/5xx/пустого ответа (`LLM_RETRY_MAX`, backoff с jitter); 402/401/403 не повторяются.
  `lib/llm/health.ts` держит cooldown провайдера в памяти процесса: после 402/401/429 он
  пропускается следующими вызовами (`LLM_HEALTH_ROUTING=0` — аварийный откат), восстановление
  пишется событием `llm_provider_recovered`, переход на резерв — `llm_fallback`. Классификация
  отказов — `lib/llm/failures.ts`, телеметрия — `lib/llm/telemetry.ts` (`llm_error` + трейс).
  Таймаут 60 с (90 с для vision) и мягкий дедлайн 240 с под `maxDuration=300`. Модели:
  `AGENTS_EXEC_MODEL` (`deepseek/deepseek-chat`), `AGENTS_FALLBACK_MODEL` (`openai/gpt-4o-mini`),
  `DEEPSEEK_MODEL`, `AGENTS_VISION_MODEL` (`openai/gpt-4o`), Vibecode — `gpt-6-sol` /
  `gemini-3-flash-preview`. `provider/model/usage` успешного прогона сохраняются в `agent_runs`
  (092), стоимость считается по прайсу `lib/agents/pricing.ts`.
- **Мета-оркестратор** (`lib/agents/orchestrator.ts`, `orchestrator_sessions`): PLAN (JSON со шагами,
  ≤8) → FORECAST (влияние и стоимость по историческим `agent_runs`) → **GATE**: любой план сохраняется
  как `awaiting_approval`, исполнение не начинается → EXECUTE только после `approve`; отказ — `reject`.
  Гейт на сервере: обойти из браузера нельзя. Модель только предлагает, исполняет детерминированный
  `runAgentReport`.
- **Action Layer** (`action_queue`, миграции 043/084, `lib/agents/action-types.ts`,
  `lib/agents/tools/action-tools.ts`): типы `send_telegram | send_email | save_knowledge |
  publish_artifact`, статусы `pending → approved | rejected`. Отдельного `failed` нет: неудача
  оставляет `pending` и пишет причину в `error`, действие можно повторить. Payload — JSONB с
  zod-валидацией до исполнения. `publish_artifact` одобряет файл из `agent_artifacts` (хеш
  сверяется заново) и переводит его в `approved`; выкладывает файл человек или его CMS, а не агент.
- **Уроки и скиллы:** `agent_lessons` (032) — обратная связь и «что сработало»; `skill-guides/` —
  каталог навыков, которые подмешиваются в план оркестратора и брифы.
- **Артефакты агентов** (`agent_artifacts`, миграции 078/081): версионируемые файлы, которые собирают
  роли. Первый потребитель — AX-дизайнер (JSON-LD, `llms.txt`, capability-манифест): отчёт модели
  разбирает `lib/agents/artifacts/extract.ts`, файлы получают версию и `sha256`, а публикация
  ставится в очередь. Агент создаёт только `draft`; `approved`/`rejected` ставит детерминированный
  исполнитель одобренного действия. `(artifact_key, version)` уникален с учётом тенанта (081).
- **Кабинетный запуск Marketplace-агента** (`/api/dashboard/marketplace/agents/run`): аккаунт из
  сессии кабинета, `target` — только домен из настроек (клиент не аудирует чужие сайты). Порядок
  `entitlement → счётчик → gateMarketplaceRun → модель`; тариф и productId берутся из entitlement,
  а не из тела запроса. Успех пишет `agent_runs` с атрибуцией 081 и собирает пакет через общий
  `lib/agents/ax-run.ts` (тот же, что у админского запуска). Файлы читает
  `/api/dashboard/marketplace/artifacts` (только свои, по сессии); UI — «Мои агенты»
  (`components/marketplace/my-agents.tsx`) с диалогом запуска и вкладкой «Пакет»: заблокированная
  карточка файла показывает, на каком тарифе он доступен. Стекло используется только на слоях
  диалогов — бюджет 90/9/1 из `docs/ui/GLASS.md` §6 не нарушен.
- **Промптбуки** (`promptbooks`, `promptbook_files`; `lib/promptbooks/*`, `/api/admin/promptbooks/*`):
  библиотека статических системных промптов с категориями, привязкой к ролям (`agentSlugs`),
  загрузкой файлов контекста и запуском «промптбук × агент». Часть промптов — код-константы, которые
  синхронизируются в БД (`social-strategy`, `marketing-matrix`, `repo-context`), чтобы текст не
  разъезжался между репозиторием и базой.
- **Пайплайн** (`lib/agents/pipeline.ts`, вкладка «pipeline»): стадии Hunter — проспект → обогащение →
  черновик → очередь; телеметрия честно частично `null` (в БД нет длительностей и токенов).
- **Брифы** (`lib/agents/briefs.ts`): у четырёх ролей свой вход вместо общего «системного промпта» —
  `revenue-scout` (ICP, город, отрасль), `lead-developer` (проект/задача), `prompt-architect` (сырая
  идея), `crawler` (город, категория, лимит). Карточки с модалками —
  `components/admin/agents/*-brief-modal.tsx`.
- **Демо-данные:** `/api/admin/agents/seed-demo` и `scripts/seed-demo.mts`, `scripts/seed-diana-demo.mts`
  наполняют ростер и очередь примерами; в интерфейсе такие строки помечены `seed: 'demo'`.

### 3.6 Контур аутрича (внутренний рост)

- **Проспекты** (`outreach_prospects`, миграция 044): `status = new | drafted | skipped | replied |
  suppressed`, `locale = ka | ru | en`, город по умолчанию `Tbilisi`, дедупликация по
  `dedupeKey` (нормализованный хост/телефон), обогащение `enrichAt`.
- **Источники:** `lib/outreach/overpass.ts` — бесплатный OpenStreetMap Overpass (легально, но seed без
  контактов); `lib/outreach/crawl.ts` + `scripts/crawler.ts` + `/api/admin/agents/crawler` — Playwright
  по выдаче Google Maps, дозаполняет телефон/сайт/почту. Краулер **выключен флагом `CRAWLER_ENABLED`**,
  `on-demand`, не оркестрируется, скрейпинг нарушает ToS Google — это осознанное решение владельца,
  комментарий в коде фиксирует легальную альтернативу.
- **Hunter** (`lib/outreach/hunter.ts`, `prompt.ts`, `sequence.ts`): LLM-черновик письма по фактам
  сайта, с языковыми правилами (`language.ts` — запрет английских вставок в русский текст) и
  последовательностью касаний 1→2→3; шаг хранится в ключе идемпотентности
  `outreach:<campaign>:<prospectId>:stepN`, а не в отдельной таблице.
- **Battle card** (`battle-card.ts`): карточка «боль → угол → выручка → лояльность» с лимитами полей;
  её данные попадают в черновик и в Telegram-сообщение.
- **Визуальный аудит** (`lib/outreach/visual/*`, миграция 066, бакет `outreach-shots`): Playwright
  снимает скриншоты, vision-модель описывает находки. Выключен по умолчанию (`OUTREACH_VISUAL=0`,
  лимит 2) — Chromium в 512 МБ рантайма и платный vision-вызов.
- **Одобрение и исполнение:** всё, что уходит наружу, — черновик в `action_queue`; одобряет человек в
  админке, отправляет детерминированный код (`draftAction`/`decideAdminAction`). Скрипты
  `outreach:import`, `outreach:seed`, `npm run crawl` — CLI-входы того же конвейера.
- **Готовность схемы:** `lib/outreach/readiness.ts` проверяет именно те колонки, которые нужны шагу, а
  не «Supabase настроен вообще» — иначе вставка падала бы 400 с невнятной ошибкой.

### 3.7 Уровни интеллекта и биллинг аддонов

- **Три уровня** (`lib/accounts/types.ts`): `standard | mindful | super-smart`; по умолчанию стандарт,
  уровень сегмента выводится из `dashboard_tier`. Хранится в `accounts.intelligence_level` (069) и
  `accounts.intelligence_expires_at` (071).
- **Срок — административный инструмент, а не тайная подписка:** пустая дата = бессрочно; после даты
  действует уровень сегмента, а `intelligence_level` не стирается (история выдачи остаётся). Срок
  отдельной колонкой, потому что тариф и аддон живут раздельно.
- **Self-serve покупка** (072): клиент выбирает уровень в кабинете → BlockBee выдаёт адрес → вебхук
  включает уровень и продлевает срок. `payments.plan` расширен значениями `mindful`/`super-smart`,
  чтобы выручка от аддона попадала в ту же книгу; `intelligence_purchases` — журнал с unique `note`
  как ключом идемпотентности. Тариф и сегмент при этом не меняются.
- **Клиентские артефакты** (`account_intelligence`, 071): отчёт визуального аудита (JSON) и до шести
  конкурентных заметок. Отдельная таблица, чтобы не грузить отчёт в каждый запрос аккаунта и виджета.
  Гейт по уровню — **на сервере**: без Mindful наблюдения не уходят даже в ответе API.
- **Цены** — в env (`INTELLIGENCE_MINDFUL_PRICE_USD`, `INTELLIGENCE_SUPER_SMART_PRICE_USD`,
  `INTELLIGENCE_ADDON_DAYS`), не в клиентском бандле: их нельзя «подсмотреть» в JS и нельзя забыть
  обновить вторую копию.

### 3.8 Блог, обучение, внутренняя документация

- **Блог.** Источник правды — Supabase `blog_posts`; MDX-файлы `content/blog/*.mdx` (18 статей) —
  фолбэк и дополнение. Правило — слияние: при совпадении slug побеждает строка БД, а статьи, которых в
  БД нет, подхватываются из файлов (`lib/blog.ts`). Одна таблица на два языка: `lang ru|en`,
  `status draft|active|needs_revision|archived`, `review_status pass|fail`. Публичный блог читает
  только `status = 'active'`.
- **Рендер:** `revalidate = 60` на 4 маршрутах (`/blog`, `/blog/[slug]`, `/en/blog`, `/en/blog/[slug]`),
  `generateStaticParams` — только у `[slug]`; новые slug'и добираются по ISR, публикация из админки
  дополнительно зовёт `revalidatePath`. У EN-блога техническая заглушка `coming-soon` (noindex).
- **Два AI-пайплайна (асимметрия намеренная):** админка `POST /api/admin/blog/generate` → только
  текст, без quality gate и критика, в БД не пишет (сохраняет человек); CLI
  `scripts/generate-blog-plan.mts` → черновик → quality gate с retry → критик → upsert с `review_*`,
  только он умеет ставить `needs_revision`. Критик — LLM-as-a-Judge на отдельной модели
  (`BLOG_CRITIC_MODEL`, по умолчанию `deepseek-flash`, temp 0.1, `json_object`), **fail-closed**.
- **Обучение** (`content/education/*.mdx`, 13 материалов, `lib/education.ts`): раздел `/admin/education`
  собирается на этапе сборки из markdown с frontmatter; группы — `lib/education-groups.json`; проверка
  полей — `scripts/check-education.mts` + `education.yml`.
- **Документация — внутри админки** (`/admin/docs`, `app/admin/(panel)/docs/page.tsx`): стратегический
  отчёт, слабые места и дыры безопасности, поэтому доступ к ней закрыт той же admin-сессией, что и
  весь `/admin`. Собирается на этапе сборки из `docs/**/*.md` (58 файлов) через `lib/docs.ts`
  (GROUPS / ORDER / TITLES); новый файл попадает в сайдбар сам. Читалка
  `components/docs/DocsReader.tsx` chrome-less: дерево + статья, без шапки сайта и собственной
  прокрутки, поэтому встраивается в лейаут админки (Vercel-палитра наследуется через
  `data-admin-scope`). Payload (~3,5 МБ HTML) передаётся только на этот маршрут — как у «Обучения».
  Старый `/docs` отдаёт 301 на `/admin/docs/` (`proxy.ts`, `isDocsPath`), deep-link —
  `/admin/docs#<slug>`. Заголовок `X-Robots-Tag: noindex` остаётся на оба адреса.

### 3.9 Контент, локали, шапка, партнёрка

- **Контент лендингов** — JSON/MDX в `content/`, словари продуктов в `components/*/copy.ts` и
  `data/*.ts`, читаются через `lib/content.ts`/`lib/data-types.ts`; цены/FAQ/кейсы не хардкодятся в
  разметке.
- **Локали: route-based, без i18n-библиотеки и без locale-negotiation.** RU без префикса, `/en/**` —
  самостоятельные файлы-копии, `/ka/**` — заглушки `under-construction`: страница на грузинском
  сообщает, что перевода нет, и уводит на русскую версию (раньше там был русский текст с грузинским
  `lang`). `<html lang>` теперь выставляет **сервер**: `proxy.ts` кладёт локаль в заголовок
  `x-mono-lang`, `app/layout.tsx` читает его через `headers()`, а инлайновый `LANG_INIT_SCRIPT` остался
  страховкой для мягкой навигации. Язык интерфейса кабинетов/админки — отдельное клиентское состояние
  (`lib/*-i18n.ts`). hreflang задаётся вручную через `buildMetadata({languages})`.
- **Шапка и подвал общие:** `components/site-header-server.tsx` (SSR-профиль из куки, пункт
  «Админ-панель» при `accounts.role = 'admin'` или живой админ-сессии; кэш сессии 20 с),
  `header-user-menu.tsx`, `site-footer.tsx`, `footer-locale-switch.tsx`, `theme-toggle.tsx`.
- **Тема:** `data-theme` на `<html>` + `THEME_INIT_SCRIPT` до отрисовки; `suppressHydrationWarning`
  именно из-за этого.
- **Партнёрка.** Кабинет партнёра защищён только API (HTML публичен). Сессия — opaque
  `randomBytes(32)` в cookie, TTL 30 дней проверяется на сервере. Ставка выбирается по модели
  оплаты (`lib/partners/offers.ts` → `lib/partners/products.ts`, `commissions.product`, миграции
  064 и 102): **20 %** с разовых услуг и внедрений, **25 %** с подписок первые 3 месяца
  (`referrals.commission_months`). Исторические Client Flow / Agent OS / Custom Architecture
  сохраняют замороженные 20/15/10. В `commissions` снимаются ставка, валюта, сумма и `payment_id`
  (unique — защита от двойного начисления); `referrals.commission_rate` остаётся ставкой по
  умолчанию для платежей без продукта. Реферальная cookie `mono_ref` (30 дней, HttpOnly)
  ставится в `proxy.ts` по `?ref=CODE` и проверяется при регистрации.
- **Сквозная аналитика сайта** (`site_analytics`, 059 + `lib/site-analytics.ts`): считает просмотры
  страниц на выходе `proxy.ts` через `event.waitUntil`, без внешних счётчиков и без PII (нет IP,
  user-agent, session_id, jsonb). Шесть колонок: `id`, `path`, `referrer_host`, `source`, `device_type`,
  `created_at`.
  Чистка старше `SITE_ANALYTICS_RETENTION_DAYS` (180) — `cron/analytics-retention` +
  `analytics-retention.yml`. Яндекс.Метрика остаётся вторым, «маркетинговым» счётчиком.

### 3.10 Операции и деплой

- **Один прод-хост:** `https://mono-79im.onrender.com` (`CANONICAL_HOST` в `lib/site.ts`,
  переопределяется `NEXT_PUBLIC_CANONICAL_URL`). `lib/site.ts` разделяет «где лежит сборка»
  (`siteUrl` + basePath) и «канон для индекса» — OG/favicon больше не собираются с двойным
  подкаталогом.
- **`render.yaml`:** план starter, регион frankfurt, `buildCommand = npm ci && npx playwright install
  --with-deps --only-shell chromium && npm run build`, `startCommand = npm start`, `healthCheckPath:
  /api/health`, `NODE_VERSION=22`, `PLAYWRIGHT_BROWSERS_PATH=/opt/render/.cache/ms-playwright`
  (дефолт Playwright; `0`/node_modules не используем — при несинхронизированном env рантайм ищет
  дефолтный путь и падает с «Executable doesn't exist»), `OUTREACH_VISUAL=0`.
  Секреты — `sync: false`, в репозитории их нет.
- **`GET /api/health`** — дешёвый healthcheck без сети и БД: `ok`, `service`, `uptime`, `ts`, `checks`
  (булевы флаги Telegram / Supabase / BlockBee / Метрика), секреты не раскрывает.
- **Безопасность ответов** — `next.config.mjs` (только серверная сборка): CSP (`'unsafe-inline'` в
  `script-src`, `'unsafe-eval'` только в dev), Google Fonts в `style-src`/`font-src`, `connect-src`
  включает Метрику и `wss://api.vapi.ai`; `X-Content-Type-Options`, `Referrer-Policy`,
  `X-Frame-Options`, `Permissions-Policy` (микрофон только self), HSTS. `X-Robots-Tag: noindex` — на
  `/admin/:path*` и `/docs/:path*` (второй — страховка на ответах 301). Redirects: агенты, слияние
  `/system`+`/product` → `/for-small-business`,
  `/demo/dentist` → `/demo/dental-house`, `/en/register` → `/register`. Rewrite
  `/.well-known/blockbee-verification.txt` → `/api/verify/blockbee`. `trailingSlash: true`,
  `images.unoptimized`, `serverExternalPackages: ['playwright','playwright-core']`.
- **`proxy.ts`** (Next-16 proxy, бывший middleware): локаль в `x-mono-lang`; `/admin` под
  admin-сессией; 301 `/docs` → `/admin/docs` (старый адрес документации); RSC-запросы (`_rsc`)
  пропускаются, чтобы не зациклить редиректы; 301
  `/ru/ai-agents*` → `/ai-agents*`; реферальная cookie; счётчик просмотров. В статическом экспорте
  (`STATIC_EXPORT=true`, GitHub Pages) proxy не исполняется — там `/admin` прикрыт только клиентским
  `AdminGate`, а внутренние адреса и `/api/*` в зеркало не попадают.
- **CI:** `ci.yml` — typecheck → `npm test` → build на push/PR в `main`, Node 22, с dummy-env. Линт в
  гейт не включён осознанно (ложные `rules-of-hooks`). Остальные workflow — внешний cron вместо
  планировщика Render: `night-shift` (*/15), `payments-reconcile` (*/15), `keep-alive` (*/10 + дневная
  сводка метрик), `watchdog` (05:00) + `watchdog-incidents` (*/15), `security` (недельный скан), `seo-agent` (1-го числа),
  `education` (на push), `analytics-retention` (03:17).
- **Тесты:** `tests/*.test.mts` — 92 файла на `node`+`tsx` (без jest/vitest), плюс 2 e2e Playwright.
  `npm test` последовательно запускает **82** из них; остальные — `test:*`-скрипты (`test:cs`,
  `test:cro`, `test:blockbee`, e2e виджета).
- **Сборка статики:** `scripts/build-static.mjs` переносит `app/api/{widget,account,admin,analytics,
  dashboard,partners,affiliate,payments,verify,cron}` в `_skip_static_export` и возвращает в `finally`;
  `build:static` — только локальная проверка, для прода не нужен.

---

## 4. Внешние API

| Сервис | Где | Транспорт и ключи | Деградация |
|---|---|---|---|
| **OpenRouter** | `lib/widget-agent.ts`, `lib/agents/llm.ts`, blog/outreach | `OPENROUTER_API_KEY`, `https://openrouter.ai/api/v1`, `deepseek/deepseek-chat` | виджет: лестница токенов → free (demo) → DeepSeek; агенты: → DeepSeek → Vibecode |
| **DeepSeek (direct)** | `callDeepSeek`, `lib/agents/llm.ts` | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, голый `fetch`, 400 токенов | виджет: 502 клиенту + HITL; агенты: следующий провайдер |
| **Vibecode** | `lib/agents/llm.ts`, `lib/jev.ts` | `VIBECODE_API_KEY`, `VIBECODE_BASE_URL` (`https://vibecode.moe/v1`), `VIBECODE_MODEL` (`gpt-6-sol`), `VIBECODE_VISION_MODEL` (`gemini-3-flash-preview`) | без ключа провайдер выключен; лестница заканчивается ошибкой |
| **TypeSafe Jev** | `lib/jev.ts` | `TYPESAFE_API_KEY`, `TYPESAFE_API_URL` (по умолчанию `https://vibecode.moe/v1/systemone`), модель `jev-latest`, timeout 4 с, порог 0.5 | **fail-open**: пропускаем в LLM |
| **Supabase** | `lib/store/supabase.ts`, `lib/supabase-types.ts` | `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (**service_role**, обходит RLS) | файловый стор (`data/*.json`), `storageMode` в админке |
| **Telegram** | `lib/telegram.ts` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (+ `TELEGRAM_FOUNDER_CHAT_ID` — личный чат основателя для демо-заявок), `sendMessage` + `parse_mode: HTML` + `escapeHtml` | заявка в `tmp-demo-leads/leads.jsonl`, 502 если и файл не записался |
| **Telegram webhook** | `POST /api/widget/messages` | `TELEGRAM_WEBHOOK_SECRET` + `X-Telegram-Bot-Api-Secret-Token` | **fail-closed** 503 |
| **BlockBee** | `lib/payments/blockbee.ts`, `/api/payments/blockbee/*` | `BLOCKBEE_API_KEY`, `BLOCKBEE_ADDRESS_OUT`, `BLOCKBEE_TICKER` (`trc20_usdt`/`trc20_usdc`), `BLOCKBEE_CONFIRMATIONS`, `BLOCKBEE_IPN_SECRET`, `BLOCKBEE_PUBLIC_KEY` | 503 «приём криптоплатежей не настроен» |
| **ICS-календарь клиники** | `lib/integrations/calendar.ts` | URL в `accounts.ics_url` («секретный адрес iCal» = пароль, OAuth нет) | `ok:false` → работаем по своей сетке + `console.warn` |
| **Webhook клиники** | `lib/integrations/webhook.ts` | URL в `accounts.webhook_url`, POST `{name, phone, date, time, service}`, timeout 3 с | только лог: лид уже сохранён в Telegram/БД |
| **Яндекс.Метрика** | `lib/metrika.ts`, `app/layout.tsx` | `NEXT_PUBLIC_METRIKA_ID` | счётчик не подключается |
| **OpenStreetMap Overpass** | `lib/outreach/overpass.ts` | публичный API без ключа, город/категория | пустой seed-список проспектов |
| **Google Maps (краулер)** | `lib/outreach/crawl.ts`, `scripts/crawler.ts` | Playwright + `CRAWLER_ENABLED`, паузы 2.6 с ±45 % джиттера | выключен флагом; ToS Google нарушается осознанно |
| **Vapi (голос)** | CSP `connect-src` в `next.config.mjs` | — | кода нет: голосовой лендинг статичен |

**Supabase, нюансы.**

- `utils/supabase/client.ts` (`createSupabaseClient` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`) объявлен, но
  кодом не вызывается — dead code. Браузерный клиент проектом не используется, поэтому
  `SUPABASE_SERVICE_KEY` живёт только на сервере.
- `lib/store/supabase.ts` — единственная фабрика клиента; `isSupabaseReady`/`supabaseConfigured`/
  `serviceClient`/`storageMode` — её публичный интерфейс. Файловые сторы пишут атомарно
  (temp + `renameSync`).

**BlockBee подробнее.** Создание счёта: `GET https://api.blockbee.io/trc20/{usdt|usdc}/create/?apikey=…&callback=…`;
внутри `callback` — **HMAC-подписанный токен счёта** (`PAYMENTS_WEBHOOK_NONCE_SECRET`, TTL 24 ч), по
нему callback находит `payment_intents.token`. Подпись самого callback проверяется через `createVerify`
(RSA-SHA256, публичный ключ провайдера); `timingSafeEqual` — для HMAC-токена счёта, не для RSA.
Идемпотентность **на БД**, не в приложении: уникальный индекс `payments(note)` (017) превращает гонку
двух вебхуков в ошибку записи, а не в двойную активацию. Недоплата (`received < price`) закрывает
интент как `underpaid` и уведомляет Telegram. Потерянные вебхуки добирает
`/api/cron/payments-reconcile` (счета `open` старше 10 мин → BlockBee `/info` → активация). Аддон
интеллекта использует тот же конвейер с `intelligence_purchases` как журналом. Подтверждение домена у
провайдера отдаётся роутом `GET /api/verify/blockbee` (rewrite в `next.config.mjs`): на общих хостингах
TXT-запись добавить нельзя.

---

## 5. Схема базы данных

**43 таблицы, 76 файлов миграций (`000`…`076`; файла `036` нет) + разовый `supabase/landing_leads.sql`.**
Правило: **миграция сначала, код потом** (`create table if not exists` не добавляет колонки, а код,
читающий новую колонку на невыполненной миграции, даёт 500 на проде).

### 5.1 Таблицы по доменам

| Домен | Таблицы | Ключевое |
|---|---|---|
| Виджет (legacy) | `clients`, `knowledge_base`, `chat_logs` | `clients.api_key` unique; `knowledge_base` — 1 документ на клиента (unique `client_id`); системный клиент `000…000` владеет логами неизвестных ключей |
| Заявки | `landing_leads` (**единый стор**), `leads` (legacy), `parser_findings` | См. ниже. `parser_findings` unique `(url, widget)` |
| Аккаунты | `accounts`, `account_sessions`, `account_chat_logs` | `accounts`: `email unique`, `clinic_name`, `domain`, `api_key unique`, `plan check(free/start/growth/enterprise)`, `knowledge`, `widget_enabled`, `widget jsonb`, `onboarding jsonb`, `password_hash/salt`, `webhook_url`, `ics_url` (014), `plan_started_at`/`plan_expires_at` + `blocked`/`blocked_reason`/`blocked_at` (018), `role user\|admin` (022), `dashboard_tier smb\|mid\|enterprise` (054), `intelligence_level` (069), `intelligence_expires_at` (071). `account_sessions` — `token`, `account_id`, `created_at`; TTL 30 дней проверяется в коде. `account_chat_logs.id` — text (демо-id детерминированы) + `dialog_id` |
| Платежи | `payments`, `payment_intents`, `intelligence_purchases` | `payments.note` — unique partial index = ключ идемпотентности; `plan` теперь включает `mindful`/`super-smart` (072); `provider/provider_payment_id/value_forwarded`; `payment_intents` — выданные адреса, `token unique`, `status open/paid/expired/underpaid`, **не выручка**; `intelligence_purchases` — журнал аддона с unique `note` |
| Партнёрка | `partners`, `partner_sessions`, `partner_clicks`, `referrals`, `commissions` | `referrals.account_id` unique (один клиент = один партнёр); `commissions` + `payment_id`, `product`, `rate`, `currency`, `source_amount/source_currency` (064), unique по `payment_id`; сессия партнёра — cookie на 30 дней |
| Аналитика | `widget_events`, `admin_actions`, `site_analytics` | `widget_events.event_type check(open/message/booking)`, `client_id` nullable (у пилотов нет строки в `accounts`); `admin_actions` — действия админа **и** системные события (`llm_request`, `llm_error`, `llm_fallback`, `llm_provider_recovered`, `hitl_escalation`, `parser_scan`, `payments_dunning`, `plan_activated`, `watchdog_alert`, `watchdog_incident`, `watchdog_recovered`); `site_analytics` — 6 колонок без PII, источник/устройство с CHECK |
| Агенты и задачи | `agents`, `tasks`, `task_runs`, `agent_runs`, `agent_lessons`, `orchestrator_sessions`, `action_queue` | `tasks.type` — 6 значений, `schedule manual/nightly/weekly`; `result_md` усечён до 200 000 символов; `agent_runs` — история отчётов; `agent_lessons` — обратная связь по ролям; `orchestrator_sessions` — план/прогноз/статус (`awaiting_approval` …); `action_queue` — `action_type`, `status pending/approved/rejected`, `payload jsonb`, `error`; циклический FK `last_run_id` не объявлен намеренно |
| Клиенты/проекты | `projects`, `retainers` | трекинг работ и ретейнеров (034); `action_queue.account_id` nullable — часть действий адресована ретейнеру без строки в `accounts` |
| Аутрич | `outreach_prospects` | `status CHECK`, `locale CHECK`, `dedupeKey` unique, индексы по статусу и `prospect_id` в очереди |
| Промптбуки | `promptbooks`, `promptbook_files` | категории, `agentSlugs`, файлы контекста (060) |
| Кабинет | `bookings`, `account_intelligence` | `bookings_active_slot_uidx (owner_key, start_time) where status='confirmed'`; `account_intelligence.account_id` — PK/FK на `accounts` (артефакты уровня) |
| Обучение/CRO/CS | `education_feedback`, `agent_memory`, `cs_playbooks` | память и плейбуки Customer Success Officer (055) |
| Блог | `blog_posts` | `slug unique`, `status draft/active/needs_revision/archived`, `lang ru/en`, `review_status pass/fail`, `review_issues jsonb`, триггер `updated_at` |
| Прочее | `rate_limits`, `widget_feedback`, `newsletter_subscribers`, `marketplace_waitlist`, `applied_migrations` | `rate_limits.bucket` PK (fixed window), `widget_feedback.message_id` unique (один голос на реплику), `marketplace_waitlist.email` unique + `locale ru/en`, `applied_migrations.version` PK |

**`landing_leads` — единственная таблица заявок.** Лендинги, аудит, агенты, виджет, кабинет и админка
пишут и читают её (через `lib/leads/server.ts`); `source` разделяет воронки:
`landing | audit | agents | web | developer | voice | demo | high_ticket | high_ticket_en` из
`/api/lead`, `home | contact | design | en_landing | en_concierge | en_web` из `/api/design-lead`,
`widget` из виджета. `source` — text **без CHECK**, поэтому опечатка создаёт новую «воронку».
`turnover` — оборот клиента для лендинговых заявок (`lib/turnover.ts`); виджет пишет в ту же колонку
маркер `widget`, поэтому в одном поле живут два смысла; `created_at` защищён `default now()`.
Колонки: базовые (`name`, `phone`, `email`, `telegram`, `turnover`, `marketplaces`, `product`,
`calculated_savings`, `source`, `status default 'new'`) + legacy-поля (`contact`, `goal`, `website`,
`savings`) + админские (021): `account_id`, `client_name`, `service`, `visit_date`, `notes`,
`payload jsonb` (consent, UTM, `reference` и `idempotency_key` из 023 с unique-индексами).
Идемпотентность — `saveLeadIdempotent` + `findLeadByPayloadKey`, а не только unique в БД.

**`bookings` — подтверждённые брони.** Уникальный частичный индекс
`bookings_active_slot_uidx (owner_key, start_time) where status = 'confirmed'` закрывает гонку двух
посетителей на уровне БД; `lib/bookings.ts` (`createBooking`) проверяет пересечение интервалов и
возвращает `slot_taken`. Занятость из `bookings` подмешивается в сетку (`takenByDateFromBookings`),
поэтому слот, взятый в другом диалоге, исчезает из списка. Без Supabase — файловый стор
`data/bookings.json` с той же проверкой. `exportBookingIcs` кладёт `.ics` в `data/bookings-ics/` — это
файл для менеджера, а не запись в чужой календарь.

**`leads` и `chat_logs` — legacy.** Объявлены (000/003), но код их не читает и не пишет (ни одного
`from('leads')`); заявки живут в `landing_leads`, диалоги self-serve — в `account_chat_logs`. Кандидаты
на удаление отдельной миграцией.

Связи: `clients 1─1 knowledge_base`, `clients 1─* chat_logs`; `accounts 1─* account_sessions /
account_chat_logs / widget_events(nullable) / bookings / account_intelligence(1─1)`; `partners 1─*
referrals 1─* commissions`; `accounts 1─1 referrals`; `agents 1─* tasks 1─* task_runs`,
`agents 1─* agent_runs / action_queue`; `landing_leads` живёт отдельно — связь с аккаунтом только через
`account_id`, FK нет.

### 5.2 RLS-политики

**Политик нет ни на одной таблице — и это целевое состояние, а не недоделка.** Браузер в Supabase не
ходит: кабинет работает через `/api/*`, виджет — через `/api/widget/*`, всё серверное с `service_role`,
который RLS обходит. Защита — три слоя:

1. `alter table … enable row level security` + отсутствие политик = deny-all. Включён на **всех 43
   таблицах** (`004` для таблиц 000–003, `blog_posts` добрана в `019`, дальше — в миграциях своих
   доменов; `019` самовосстанавливается: `do $$` находит любую публичную таблицу без RLS и включает её).
2. `revoke all` на tables/sequences/functions у `anon` и `authenticated` + `alter default privileges …
   revoke` (действует и на таблицы, созданные позже) — чтобы «грант есть + RLS случайно выключен» не стал
   публичным чтением PII.
3. `grant all` на tables/sequences + точечный `grant execute` на две RPC — единственный путь доступа
   приложения.

Единственные `security definer`-функции: `consume_rate_limit(p_bucket, p_window_seconds, p_max)`
(005: общий лимит для всех инстансов; при недоступности RPC `lib/rate-limit.ts` падает в `Map`
процесса — fail-safe) и `applied_migration_versions()` (042: журнал миграций для сторожа). Обе —
`revoke all from public, anon, authenticated` + `grant execute to service_role` + `set search_path =
public, pg_temp`. Остальные функции — обычные триггерные (`tasks_touch_updated_at`,
`update_updated_at_column`, `promptbooks_touch_updated_at`) без расширения прав.

Правило на будущее (зафиксировано в 004 и 019): если появится прямой доступ из браузера, политика
обязана фильтровать по владельцу (`using (account_id = auth.uid())`), а `using (true)` запрещён.
Следствие для ревью: любая новая таблица обязана получить RLS + `revoke anon/authenticated` в той же
миграции (019 добирает пропущенное, но полагаться на неё как на политику нельзя).

### 5.3 Журнал применённых миграций

- Таблица `public.applied_migrations` (`version` text PK, `name`, `applied_at`), миграция **042**.
- Соглашение: каждая миграция начиная с `042` **сама дописывает себя**
  (`insert … on conflict (version) do nothing`). Проверено: из 32 файлов `042`…`074` (кроме `043`) блок
  самозаписи есть у всех; **`043_action_queue.sql` — единственное исключение** (заканчивается `commit;`
  без записи в журнал), поэтому сторож миграций показывает её как отсутствующую, пока версию не
  зафиксируют вручную (п. 5 протокола ниже).
- Чтение журнала — RPC `public.applied_migration_versions()` (042), которая отдаёт и журнал, и, если
  схема есть, `supabase_migrations.schema_migrations`. Нормализация ведущих нулей (`041` = `41`),
  поэтому формат записи версии не важен.

---

## 6. Поток данных: от виджета до записи

**Ключевая честная деталь: события во внешний календарь код не пишет.** Интеграция с календарём
реализована только на **чтение** занятости (ICS). «Запись» = заявка, доставленная в `landing_leads` /
Telegram / webhook клиники, **плюс подтверждённая бронь в `bookings`**. Ни `events.insert`, ни Google
Calendar API в репозитории нет.

### Шаг 0. Посетитель → виджет

```text
<script src="…/widget.js?v=2" data-api-key="…"> (опц. data-api-base)
widget.js: attachShadow → GET /api/widget/config/ → тема, приветствие, quickReplies, mode
каждое сообщение: POST /api/widget/chat/ {api_key, message, dialog_id, history ≤12}
```

### Шаг 1. Приём и дешёвые отказы (`app/api/widget/chat/route.ts`)

```text
1. JSON + лимиты длины (message ≤ 1000, api_key ≤ 200)
2. checkRateLimit × 3 ведра (pair 10/мин → ip 60/мин → key 60/мин)
3. scanUserInput()  → block = 200 с вежливым отказом (до LLM не доходит)
4. резолв клиента: пилоты-JSON → sk_live_ (accounts) → legacy clients (Supabase)
5. проверки доступа по ветке: пилоты — только домен; self-serve — widgetEnabled → домен;
   legacy — подписка/status → домен. Провал = 403 (404, если ключ не найден)
6. демо-лимит 300 диалогов/сутки (только pilot.demo) → 429 «демо-лимит исчерпан»
7. free-лимит 200 уникальных dialog_id (self-serve) → 200 «оставьте телефон», LLM не зовётся
8. checkRelevance() (Jev) → офтоп фильтруется бесплатно; обходится для «позовите человека»/явного заказа
9. HITL: если сессия уже ждёт менеджера — LLM не вызывается, сообщение уходит менеджеру
10. recordWidgetEvent('message') + widget_events
```

События и логи пишутся **вне** `deliverAppointment`: метрика `lead`/`booking` приходит клиентским
`POST /api/analytics/track` (`booking_started` / `booking_completed`), диалог — в `chat_logs` (legacy)
или `account_chat_logs` (self-serve) после ответа, у пилотов логов в БД нет (только `console.info`).
`admin_actions('hitl_escalation')` пишется всегда при переводе на менеджера.

### Шаг 2. Сетка слотов (единственный источник правды о времени)

```text
availabilityFor()   [только mode = 'booking' | 'beauty' | 'auto' | 'winery' для Canvas]
 ├─ accounts.ics_url ? fetchBusySlots(url)   lib/integrations/calendar.ts
 │    ├─ assertFetchableUrl (SSRF-политика), redirect:'error', timeout 4 с, ≤512 КБ, проверка BEGIN:VCALENDAR
 │    ├─ parseIcsBusy  → RRULE (DAILY/WEEKLY, ≤500 вхождений), TZID/Z/VALUE=DATE, SUMMARY игнорируется
 │    └─ кэш в памяти 60 с
 ├─ bookings уже подтверждённые → takenByDateFromBookings
 └─ upcomingSlots(count 10, DEFAULT_WORKING_HOURS 10:00–18:00, шаг 60, пн–сб, Asia/Tbilisi,
                  день+leadMinutes 60, минус занятые интервалы)
```

Если ICS недоступен — `ok:false`, работаем по своей сетке, пишем `console.warn`.

### Шаг 3. LLM

```text
runWidgetAgent
 ├─ shortcut без LLM: canvas-режим + intent «записаться» без названного времени → сразу список слотов
 ├─ Canvas: для booking|beauty|auto|winery сервер собирает ui-блоки (сетка слотов) из проверенных данных
 └─ runToolLoop (≤3 раунда): OpenRouter deepseek-chat (500→220→120 токенов)
      ├─ 402/502 → free (demo) → DeepSeek direct (400 токенов)
      └─ tools: book_appointment(NAME, PHONE, DATE, TIME, SERVICE) → appointmentFromArgs
           ├─ обязательные поля, ≥6 цифр в телефоне
           ├─ дата обязана быть в сетке, время обязано быть в day.slots → иначе role:'tool' с ошибкой
           │   (модель спрашивает клиента заново, выдуманная запись не создаётся)
           └─ ok → appointment{ name, phone, date:"YYYY-MM-DD, HH:MM", time, service }
```

### Шаг 4. Запись заявки (`deliverAppointment` — колбэк агента, `route.ts`)

Агент не знает о хранилищах: побочные эффекты приходят колбэками `onBookAppointment` /
`onTransferToHuman`.

| # | Действие | Когда | При сбое |
|---|---|---|---|
| −1 | `findLeadByPayloadKey('idempotency_key')` — повторный confirm не создаёт вторую заявку | всегда | лог и продолжаем (проверка не должна блокировать запись) |
| 0 | `createBooking(...)` → `bookings` — **резерв слота до записи лида** (`booking_status='confirmed'`) + `exportBookingIcs` | только canvas-режимы (`booking/beauty/auto/winery`); у `hotel`/`restaurant`/`lead` время не резервируется | таблицы нет → `data/bookings.json`; слот занят → `{ok:false, code:'slot_taken'}`, лид не создаётся |
| 1 | `saveLeadIdempotent(...)` → `landing_leads` (`account_id`, `source='widget'`, `status='new'`, `service`/`goal`, `visit_date`, `payload` с `reference`, `idempotency_key`, `dialog_id`, `booking_id`, `booking_status`) | все ветки; `lib/leads/server.ts` | файловый стор `data/leads.json`, если Supabase нет |
| 1a | `landing_leads.insert(...)` напрямую (услуга+дата текстом в `product`) | только legacy-ветка (есть `context.supabase`) | `savedToDb=false`, идём в п.3 |
| 2 | `sendTelegram(text, chatId)` — **основной канал уведомления** | всегда (чат клиента, у демо — личный чат основателя, иначе `TELEGRAM_CHAT_ID`) | `console.warn`, идём в п.3 |
| 3 | `appendFileSync tmp-demo-leads/leads.jsonl` | если в БД не сохранилось | 502 «Не удалось отправить заявку» |
| 4 | `deliverLeadWebhook` → `POST {name, phone, date, time, service}` | если у аккаунта задан `webhook_url` | таймаут 3 с, только лог |

Успех = **хотя бы один** из каналов (`savedToDb ‖ telegram.ok ‖ savedToFile ‖ webhook.ok`). Если не
сработал ни один — `{ok:false}`: модель просит посетителя повторить и/или передаёт менеджеру.

> **Где здесь календарь.** `webhook_url` — точка стыковки с внешним миром: клиент принимает событие
> своим обработчиком (n8n / Make / CRM / скрипт с Google Calendar API) и создаёт событие уже у себя. Из
> mono. событие в чужой календарь **не пишется никогда**. Отдельно: `POST /api/widget/lead` передаёт
> дату **без времени** в поле `date`, поэтому час визита сохраняется только через tool-call
> `book_appointment`.

### Шаг 5. Что видит посетитель и что остаётся в системе

```text
reply / booking_card / ui-блоки → widget.js рендерит и кэширует в localStorage
POST /api/analytics/track {event:'booking_completed'} → widget_events(booking, stage=completed)
сервер: chat_logs | account_chat_logs, tmp-metrics/state.json, landing_leads (source='widget')
кабинет: /api/dashboard/{overview,bookings,leads,dialogs} читает те же данные по своей сессии
админка: /api/admin/{leads,dialogs,payments,overview,metrics} — по admin-cookie
```

### Поток «запуск агента» (админка)

```text
POST /api/admin/agents/run {slug, brief?}         → runAgentReport (или спец-ветка брифа)
 ├─ бриф (revenue-scout | lead-developer | crawler) → свой сервис, а не общий Markdown
 ├─ LLM: ступени с cooldown по здоровью, retry 429/5xx, дедлайн 240 с под maxDuration 300
 ├─ отчёт → agent_runs (result_md ≤ 200 000) + admin_actions (аудит запуска)
 └─ если у роли есть действия → черновик в action_queue (pending), НЕ отправка
POST /api/admin/action-queue {id, decision}       → approved: детерминированный исполнитель
                                                 → rejected: статус + причина
POST /api/admin/agents/orchestrate {goal}         → план + прогноз → awaiting_approval
POST /api/admin/agents/orchestrate/approve        → executing: шаги через runAgentReport
```

### Поток «аутрич» (Hunter)

```text
prospects (import/seed/Overpass/crawler) → enrich (заголовок+description сайта)
 → Hunter: LLM-черновик + battle card (+ visual audit, если OUTREACH_VISUAL=1)
 → action_queue(pending)  → человек одобряет в админке → отправка кодом
 → prospect.status: drafted → replied/skipped/suppressed; шаг 2/3 — по истории очереди
```

### Поток «покупка аддона интеллекта»

```text
кабинет: GET /api/dashboard/intelligence/offer → доступные уровни и цены (из env)
       → POST /api/payments/blockbee/create {plan: mindful|super-smart}
       → payment_intents(open) + адрес BlockBee
вебхук: POST /api/payments/blockbee/callback → проверка подписи → payments(note unique)
       → intelligence_purchases(note unique) → accounts.intelligence_level + expires_at
       → повторный вебхук = no-op (идемпотентность на БД)
кабинет: GET /api/dashboard/intelligence → артефакты только своего аккаунта и только по уровню
```

### Поток «покупка агента (checkout)»

```text
карточка → MarketplaceCheckoutModal (overview → checkout → invoice → done)
  POST /api/marketplace/orders { productSlug, tier }        → заказ requested (цена из БД)
  POST /api/marketplace/promo { productSlug, tier, code }   → скидка (DENTAL50), только сервер
  POST /api/marketplace/orders/[id]/pay { method, promoCode }
    ├ blockbee: token(orderId, productId, tier, amount) → адрес → payment_intents
    │           → заказ pending_payment (provider blockbee, payment_intent_id)
    └ manual:   заказ pending_payment (provider manual, номер MKT-…) + Telegram админу
  поллинг GET /api/marketplace/orders/[id] → granted → шаг done
вебхук: /api/payments/blockbee/callback → fulfillPaidSku (orderId из токена)
  → activateAgentPayment → grantMarketplaceOrder → install + payments(plan='agent')
```

Повторный `pay` идемпотентен: открытый интент переиспользуется **по заказу**
(`order.payment_intent_id`), а не по `plan='agent'` — иначе разные товары/тарифы
получили бы один адрес. Скидка применяется на сервере и попадает в
`marketplace_orders.promo_code/discount_usd` (миграция 087); в `amount_usd`
лежит уже сумма к оплате. Ручной счёт выдаётся админом через
`POST /api/admin/marketplace/orders/[id]/grant`.

---

## 7. Инварианты и известные риски

**Не ломать:**

1. CORS-заголовки и `OPTIONS` на всех `/api/widget/*` — иначе виджет молча перестаёт работать на чужих
   доменах.
2. Проверку домена **до** чтения базы знаний.
3. Форму ответов `config`/`chat` — старый `widget.js` живёт в браузерах (поэтому `quick_replies`
   дублируется в snake_case, а `ui` — только аддитивное поле).
4. `runtime = 'nodejs'` там, где `node:fs`/`node:crypto`/Playwright.
5. Разделение `booking`/`lead`: у B2B-клиента бот не должен спрашивать дату.
6. Контракт заявки: `landing_leads` — единственный стор (`source` различает воронку); `leads` — legacy.
7. HITL-гейт оркестратора и Action Layer — на сервере, не в UI. «Модель предлагает — код исполняет».
8. RLS deny-all + `revoke anon/authenticated`: новая таблица обязана получить их в той же миграции.
9. Аддитивность `ui`-протокола: `WIDGET_UI_VERSION` и allowlist типов; модель не присылает HTML/URL.
10. Канонические цифры: цены — в `data/offers.ts` / `agent-packages.ts` / словарях продуктов, не в
    разметке; лимиты free-тарифа — из `FREE_TRIAL_MESSAGES`.

**Риски по коду (для бэклога):**

- HTML `/dashboard` публичен, вся защита — в API. `/admin/**` закрыт в `proxy.ts`, но RSC-запросы с
  `_rsc` proxy пропускает: пока серверные компоненты админки не рендерят секреты, это безопасно, но
  проверку придётся продублировать в `app/admin/(panel)/layout.tsx`, если такие данные появятся.
- Нет централизованного middleware/guard авторизации: `withAdmin` есть, но стоит на одном роуте
  (`/api/admin/hitl`); остальные 50 закрыты `isAdminRequest`/`adminRequestLogin` вручную. Забытый
  хелпер = открытый эндпоинт; частично страхует `tests/admin-routes-guard.test.mts`.
- Токен кабинета лежит и в `localStorage` (Bearer), поэтому XSS = кража токена; TTL 30 дней ограничивает
  ущерб, но списка отзыва сессий нет. Админ-сессию нельзя отозвать иначе как сменой пароля.
- `logSystemEvent` не имеет файлового fallback → без Supabase токены/фолбэки LLM, HITL и watchdog-события
  не сохраняются.
- `scripts/build-static.mjs` переносит `app/api/*` в `_skip_static_export` и возвращает в `finally`;
  жёсткий kill оставляет дерево без рабочих роутов. `build:static` — только локальная проверка.
- Две базы знаний: `accounts.knowledge` (кабинет) и `knowledge_base.content` (legacy-клиенты); виджет
  читает ту, что соответствует ветке резолва.
- Две точки правды по агенту: файловый сид (`data/agents.json` + `SEED_AGENTS`, 46 ролей) и `public.agents`
  (боевой ростер с ролями из миграций). Новые роли обязаны появляться и в миграции, иначе карточки не будет на
  проде, а на файловом стейте — наоборот.
- hreflang задаётся вручную через `buildMetadata({languages})`: часть RU-страниц поле не передаёт и не
  объявляет EN-копию, а `ka` объявлен не на всех KA-страницах — альтернативы неполные и несимметричные.
- Playwright + Chromium живут в прод-образе (Render Starter, 512 МБ) ради выключенного по умолчанию
  визуального аудита; `OUTREACH_VISUAL=1` требует проверки памяти контейнера.
- Google Maps-краулер нарушает ToS Google (осознанно, комментарий в `crawl.ts`); альтернатива —
  Overpass/Places API. Запуск за флагом `CRAWLER_ENABLED`.
- Мёртвые данные/код: `data/agent-packages-ka.ts`, `data/docs.json`, `saveReviewResults()` (перепроверка
  статьи из админки недоступна), `createSupabaseClient()` (anon-путь), таблицы `leads`/`chat_logs`.
- `landing_leads.source` без CHECK: новая точка входа с опечаткой плодит воронку, которую не видно в
  отчётах.
- `/api/cron/payments-dunning` есть, но workflow для него не заведён — напоминания о деньгах приходят
  только при ручном запуске.
- `/mid-market/{growth,customer,agentic}-ai-team` — живые страницы с подписью «в разработке»;
  `/marketplace` — smoke test (`noindex`, лист ожидания). Это не баги, но в sitemap/навигации их нужно
  сознательно не путать с продуктами.
- `/ka/{about,audit,contact,web,agents,privacy}` — заглушки `under-construction` на грузинском с
  редиректом на русскую версию; полноценной грузинской версии этих страниц нет (активные языки — RU/EN).
- CSP мягкая: `'unsafe-inline'` в `script-src` (Next инлайнит bootstrap, Метрика инлайнит код) —
  nonce-миграция не сделана; в dev добавлен `'unsafe-eval'`.
- В `ci.yml` есть шаг «Environment summary», который печатает `.env.local`: он задуман как диагностика,
  но в Actions печатает ошибку (файл не коммитится) и при появлении файла в CI выложил бы секреты в лог.
- `/voice` без кода Vapi: CSP разрешает `wss://api.vapi.ai`, страница только продаёт пилот — при
  подключении голосового SDK нужно проверить CSP и лимиты.

---

## Database Migration Protocol for AI Agents

**Правило в одну строку:** AI-агент не применяет миграции к продовой базе. Он сверяет файлы
`supabase/migrations/` с журналом `applied_migrations`, отдаёт человеку **точный** SQL для Supabase
SQL Editor и фиксирует версию в журнале только после подтверждения.

### 1. У агента нет прямого DDL-доступа к продовой базе

- `DATABASE_URL` не сконфигурирован: `.env.example` и `.env.local` содержат только `SUPABASE_URL` и
  `SUPABASE_SERVICE_KEY`; Postgres-драйвера (`pg`, `psql`) нет ни в зависимостях, ни в скриптах.
- Supabase CLI не подключён: в репозитории нет `supabase/config.toml`, CLI нет в `package.json`,
  проект не слинкован. `supabase db push` и `supabase migration up` здесь не работают и не должны
  использоваться даже как «проверка, не сломалось ли».
- Единственный канал к базе — `@supabase/supabase-js` через PostgREST (`/rest/v1/…`), а PostgREST DDL
  не исполняет: `create table`, `alter table`, `create function`, `grant`/`revoke` через него не
  выполнить. Самостоятельное «применение» (`psql`, `pg`, Management API, `db push`) либо падает, либо
  обходит процесс — и то, и другое недопустимо.
- DDL в прод-базе выполняет **только человек**: Supabase Dashboard → SQL Editor. Это контракт, а не
  особенность текущего окружения: агент не запрашивает и не сохраняет ключи с DDL-правами.

### 2. Источник правды — каталог `supabase/migrations/`

- Имя файла — `NNN_описание.sql`, где `NNN` — числовой префикс; применяются строго по возрастанию
  номера. Сейчас файлов **76** (`000`…`076`). Пропуск ровно один и он намеренный: файла `036` нет
  (77 номеров − 1 = 76 файлов). Поэтому «следующий номер» — это максимум по каталогу + 1, а не
  «количество файлов»: арифметика на глаз даёт ошибку ровно на этот пропуск.
- `supabase/landing_leads.sql` — разовый bootstrap таблицы заявок, выполняется один раз до миграций; в
  нумерацию и в журнал он не входит.
- **Применённую миграцию не редактируют.** Изменение схемы — новый файл со следующим номером, код —
  после него (правило «миграция сначала, код потом»: `create table if not exists` не добавляет
  колонки, а код, читающий новую колонку на невыполненной миграции, даёт 500 на проде).
- Каждая миграция начиная с `042` заканчивается самозаписью в журнал — соглашение п. 6 в
  `supabase/migrations/042_migration_guardian.sql`:
  `insert into public.applied_migrations … on conflict (version) do nothing`.
  Тот же блок дописывается в конец нового файла. Исключение в репозитории — `043_action_queue.sql`:
  версию `043` придётся зафиксировать вручную (п. 5).

### 3. Проверка применения — чтение через Supabase JS-клиент, а не запуск SQL

Журнал — таблица `public.applied_migrations` (`version` text PK, `name`, `applied_at`). Читается через
RPC `public.applied_migration_versions()` (создаётся миграцией `042`), которая отдаёт журнал и, если
схема существует, `supabase_migrations.schema_migrations` (базы под Supabase CLI). Клиент —
`service_role` (`lib/store/supabase.ts`): на журнале включён RLS и `revoke all` у `anon`/`authenticated`,
поэтому отказ чтения под обычным ключом — норма, а не сломанная база.

Проверять состояние «выполнением файлов» нельзя: это те же DDL-побочные эффекты. Рабочие пути:

| Что | Как |
|---|---|
| Код агента / скрипт | `checkMigrations()` и `getMigrationStatus()` из `lib/agents/tools/migration-checker.ts` |
| HTTP | `GET /api/admin/migrations-status` (admin-cookie) → `{ ok: true, status }` |
| Админка | баннер `components/admin/migrations-banner.tsx` на дашборде |
| Агент-сторож | `migration-guardian`; отчёт подмешивается в executive-отчёт (`lib/agents/executive.ts`) |

Отчёт три-значный: `✅ All migrations applied.`, `❌ MISSING MIGRATIONS:` со списком файлов и
`⚠️ Проверка миграций не выполнена: <причина>`; третье состояние нельзя выдавать за «всё чисто».
Сравнение нормализует ведущие нули (`041` = `41`), поэтому формат записи версии в журнале не важен.
Учтите исключение `043`: «missing 043» при реально созданной `action_queue` — известная особенность,
а не сломанная база.

Нельзя: выполнять файл целиком «чтобы проверить, не упадёт ли»; проверять наличие колонки через
`alter table … add column if not exists` (это DDL — скрытая правка схемы); считать наличие файла в
репозитории доказательством того, что он применён.

### 4. Миграция нужна — агент отдаёт точный SQL человеку

Если отчёт показывает `❌ MISSING MIGRATIONS` или задача требует новой миграции, агент **обязан**
выдать SQL для копипаста, а не просить доступы и не выполнять файл сам:

1. один блок кода с языком `sql`, первая строка — комментарий с именем файла и номером;
2. содержимое **целиком**, как в файле, вместе с блоком самозаписи в журнал: сокращения («…»,
   «остальное как в 071», «по аналогии») запрещены — человек не должен собирать SQL из фрагментов;
3. точка вставки — Supabase Dashboard → SQL Editor → New query → Run;
4. несколько миграций — отдельный блок на каждую, строго по возрастанию номера, с явной пометкой
   «применять в этом порядке»;
5. после выдачи SQL версия **не** считается применённой: агент ждёт подтверждения человека.

```sql
-- supabase/migrations/NNN_описание.sql — применить целиком, затем блок журнала ниже
<полное содержимое файла без сокращений>

insert into public.applied_migrations (version, name)
values ('NNN', 'NNN_описание')
on conflict (version) do nothing;
```

### 5. После подтверждения — запись в журнал `applied_migrations`

Человек подтвердил выполнение («применил», «прошло») — агент фиксирует версию:

- пишет в `public.applied_migrations` через тот же JS-клиент `service_role` (это DML, не DDL):
  `version` — числовой префикс (`'074'`), `name` — имя файла без `.sql` (`'074_crawler_agent'`),
  конфликт по `version` игнорируется — `upsert(…, { onConflict: 'version', ignoreDuplicates: true })`,
  что эквивалентно `on conflict (version) do nothing`;
- если клиент записать не может (нет `SUPABASE_SERVICE_KEY` в окружении агента, база не готова или
  недоступна) — агент выдаёт тот же `insert` человеку как SQL и **не** объявляет версию применённой;
- затем повторяет проверку из п. 3 и показывает её вывод; запись в журнал без повторной проверки — не
  отчёт;
- отдельная запись обычно не нужна: файл, выполненный целиком, сам дописывает себя в журнал. Явная
  запись нужна, когда человек применил не весь файл, версия не записалась (как у `043`) или SQL
  собирался вручную.

### Порядок работы

| # | Шаг | Кто | Результат |
|---|---|---|---|
| 1 | Сверить файлы с журналом (п. 3) | агент | список missing или `✅` |
| 2 | Выдать точный SQL (п. 4) | агент | блок `sql` + порядок применения |
| 3 | Выполнить в SQL Editor | человек | подтверждение |
| 4 | Записать версию в журнал (п. 5) | агент | строка в `applied_migrations` |
| 5 | Перепроверить и отчитаться (п. 3) | агент | `✅ All migrations applied.` |

Чего агент не делает: не просит `DATABASE_URL` или `service_role` в чат и не печатает значения
секретов; не правит применённые файлы и не переименовывает номера; не пишет «миграция применена» без
подтверждения человека и без повторной проверки; не объединяет миграции и не переписывает SQL «по
смыслу».

Реализация и тесты: `supabase/migrations/042_migration_guardian.sql`,
`lib/agents/tools/migration-checker.ts`, `app/api/admin/migrations-status/route.ts`,
`components/admin/migrations-banner.tsx`, `tests/migration-checker.test.mts`.

---

## 8. Смежные документы

| Документ | Что внутри |
|---|---|
| `MANIFESTO.md` | ДНК проекта: свобода, простота, автономность — главный фильтр решений |
| `docs/02-architecture/SYSTEM_MAP.md` | карта системы (частично устарела) |
| `docs/02-architecture/DATA_MODEL.md` | подробные колонки и правила хранения; новых доменов (`bookings`, intelligence, promptbooks, outreach) там ещё нет |
| `docs/02-architecture/API_REFERENCE.md` | контракты эндпоинтов (частично) |
| `docs/02-architecture/INTEGRATIONS_ROADMAP.md` | L0/L1/L2: слоты → чтение календаря → запись события |
| `docs/01-product/ACTION_LAYER.md` | Action Queue и HITL-модель |
| `docs/01-product/PRICING.md` | продуктовая лестница и цены (сверять с `data/offers.ts`) |
| `docs/ENGINEERING_RULES.md` | правила работы над кодом (обязательны) |
| `docs/SECURITY_AUDIT.md` | аудит безопасности и обоснование RLS/грантов |
| `docs/03-development/DEPLOYMENT.md` | Render, env, миграции, вебхуки |
| `docs/03-development/AGENTS.md` | задачи и агенты `/admin/tasks` |
| `docs/BLOCKBEE_PAYMENTS.md` | криптооплата: счета, callback, сверка, аддоны |
| `docs/ui/RULES.md` · `docs/ui/TOKENS.md` · `docs/ui/COMPONENTS.md` | UI-правила, токены, компоненты |
| `.arch-notes/2026-11-01-architecture-sync-preflight.md` | как этот документ расходится с кодом и почему |
| `.arch-notes/audit-2026-10-29/00-FINAL-AUDIT.md` | последний полный аудит: безопасность, данные, UX, рост, инфра |
| `PROMPT_PROJECT_READER.md` | промпт для агента, который читает проект «с нуля» |

> **Про актуальность.** Числа в этом файле (страницы, роуты, таблицы, тесты) проверены на
> `2026-11-03`. При темпе ~100 коммитов в неделю они протухают за дни: перед цитированием
> пересчитывайте (`page.tsx`, `route.ts`, `supabase/migrations`, `tests/`), а не доверяйте строке.
> Прозаическая часть (инварианты, потоки, риски) живёт дольше и должна правиться вместе с кодом,
> который меняет эти инварианты.
