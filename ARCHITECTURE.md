# Архитектура mono.

Одно Next.js-приложение: маркетинговый сайт + AI-консьерж (виджет) + кабинет клиента + админка + блог.
Документ описывает **как оно устроено сейчас**, со ссылками на код. Расхождения с `docs/02-architecture/*`,
`README.md` и `PROJECT_PROMPT.md` трактовать в пользу кода — часть старых документов отстала от миграций 009–022.

`Редакция 2026-10-30`: сверено с кодом и миграциями 019–022 (`019_rls_grants_hardening`,
`020_landing_leads_sync`, `021_landing_leads_admin_fields`, `022_account_role`). Обновлены: схема заявок,
RLS, сессии (TTL 30 дней + HttpOnly-кука), шапка с SSR-сессией, реальные диалоги и лиды кабинета,
счётчики маршрутов и миграций.

- **Стек:** Next.js 16 (App Router) · React 19 · TypeScript 5.5 · Tailwind 3.4 · zod 4 ·
  `@supabase/supabase-js` · `openai` (как клиент OpenRouter) · framer-motion.
- **Рантайм:** один Node-сервер (`npm run build` → `next start`, Render). `runtime = 'nodejs'` там,
  где нужны `node:fs`/`node:crypto`.
- **Хранилище:** Supabase (Postgres, только `service_role`) + JSON-контент в репозитории + файловый
  fallback для локальной разработки.
- **Внешние сервисы:** OpenRouter → DeepSeek, TypeSafe Jev, Telegram Bot API, BlockBee, Яндекс.Метрика.

**Коротко (TL;DR):**
1. Одно приложение, один рантайм; весь бэкенд — Route Handlers в `app/api/**` (58 роутов), бизнес-логика —
   `lib/**` (96 `.ts`), страницы — RSC (76 `page.tsx`).
2. Браузер в Supabase не ходит: доступ только с `service_role`; RLS включён **без единой политики**
   (deny-all by design) на **всех 26 таблицах**. Хвост из прошлой редакции (`blog_posts` без RLS) закрыт
   миграцией 019, а та же миграция добирает RLS на любую будущую таблицу.
3. Виджет — отдельный vanilla-JS скрипт в Shadow DOM, не версионируется ⇒ контракт `/api/widget/*` ломать нельзя.
4. Вся LLM-логика: Jev (дешёвый фильтр, fail-open) → OpenRouter `deepseek-chat` → DeepSeek direct
   (только на 402/502).
5. Календарь — **только чтение** занятости из ICS. Подтверждённая бронь пишется в `bookings` (024) со
   слотом под unique-индексом, заявка уходит в `landing_leads` / Telegram / webhook клиники; событие в
   чужом календаре код не создаёт.
6. Четыре независимых контура авторизации без общего слоя и без middleware: admin (HMAC-cookie),
   кабинет (Bearer; плюс HttpOnly-кука `mono_account` для SSR-шапки), партнёр (opaque-cookie),
   cron (shared secret). Отдельно — реферальная cookie партнёрки `mono_ref`: это трекинг, не сессия.
7. 24 миграции (`000`…`023`), 26 таблиц. Правило: **миграция сначала, код потом**.

---

## 1. Карта верхнего уровня

```text
Браузер
 ├─ страницы (RSC)                     app/**
 │    └─ шапка рендерится на сервере     components/site-header-server.tsx + lib/accounts/header-session.ts
 ├─ /dashboard, /partners              клиентские оболочки + fetch к /api/account|partners
 ├─ /admin                             клиентский каркас + fetch к /api/admin
 └─ public/widget.js (Shadow DOM)      → /api/widget/*, /api/analytics/track

Next.js Route Handlers  app/api/**
 ├─ lib/widget-agent.ts   → OpenRouter → DeepSeek   (LLM + tools)
 ├─ lib/jev.ts            → TypeSafe Jev            (классификатор до LLM)
 ├─ lib/telegram.ts       → Bot API                 (уведомления, HITL)
 ├─ lib/leads/server.ts   → landing_leads           (единый стор заявок)
 ├─ lib/payments/*        → BlockBee                (крипто-счета, callback)
 ├─ lib/store/supabase.ts → Supabase service_role   (все таблицы)
 └─ lib/integrations/*    → ICS-фид клиники (чтение), webhook клиники (запись заявки)
```

Инвариант: **браузер никогда не ходит в Supabase напрямую.** Все запросы к БД идут серверными
роутами с `service_role`, поэтому RLS включён «deny-all» без политик (26 из 26 таблиц).

---

## 2. Структура папок

```text
app/                       страницы (App Router) + API — 76 page.tsx, 58 route.ts
  api/                     Route Handlers — единственный бэкенд
    widget/                chat, config, lead, messages, metrics (+ daily), feedback  (публичные, CORS *)
    account/               регистрация/логин/сессия/ключ/интеграции/диалоги/лиды кабинета
    admin/                 админка: overview, metrics, accounts (plan/block), leads, dialogs, hitl,
                           tasks, blog (+generate, suggest-topics), agents, partners, payments,
                           payment-intents, education/feedback
    dashboard/             knowledge (admin ИЛИ владелец)
    payments/              blockbee: create + callback
    cron/                  tasks (агенты, x-cron-secret), payments-reconcile, payments-dunning
    partners/ affiliate/   партнёрский контур
    analytics/             приёмник событий виджета
    health/ verify/        healthcheck Render и подтверждение домена BlockBee
    lead/ design-lead/ newsletter/ og/ parser/   публичные формы, OG-картинка, парсер виджетов
  admin/ dashboard/ partners/    клиентские кабинеты (HTML публичен, защита — в API; /admin режет proxy.ts)
  blog/ en/blog/ ka/ en/         блог и локализованные версии
  web/ concierge/ cases/ product/ pricing/ audit/ agents/ voice/ developer/ design/ stack/ docs/
  demo/**/                        вертикальные демо виджета
  terms/ privacy/ about/ contact/  юридические и информационные страницы (EN-копии у ключевых)
  register/ login/ robots/         auth-экраны и meta-refresh пульт агентов
  layout.tsx/ globals.css/ robots.ts/ sitemap.ts
components/                UI по доменам: admin, dashboard, agents, web, blog, widget, ui, partners,
                           navigation, cases, concierge, voice, demo, auth, marketing, landing, i18n
  site-header-server.tsx   шапка с SSR-сессией (профиль/«Админ-панель» в первом HTML)
  site-footer.tsx          общий подвал
content/                   контент-слой (JSON/MDX), редактируется без правок кода — 51 файл
  clients/*.json           пилотные клиенты виджета (api_key, knowledge, тема, telegram_chat_id)
  demos/*.json             вертикальные демо/пилоты (9 файлов: dental-house, hotel, restaurant,
                           beauty, auto, winery + алиасы dentist, autoservice, guesthouse)
  blog/*.mdx education/*.mdx web/*.json en/ developer/
data/                      статичные данные страниц + файловые сторы-fallback (24 файла)
lib/                       вся серверная логика (см. таблицу модулей)
  widget-agent.ts          промпт, tools, цикл LLM, провайдеры (2038 строк)
  booking.ts               сетка слотов (чистые функции, без сети и fs)
  integrations/            calendar (ICS), ics (парсер), webhook, url (SSRF)
  payments/                blockbee, intents, activate, plans, qr
  accounts/                server, lifecycle, session-cookie, header-session, header-user, browser, demo
  leads/                   server (единый стор заявок), errors
  partners/ admin/ agents/ store/   доменные подсистемы
  ai-guard.ts jev.ts       защита входа и pre-LLM фильтр
  tool-policy.ts           политика вызова инструментов LLM: allowlist имён, проверка аргументов, аудит в admin_actions
  widget-schema.ts         zod-схемы виджета: тело /api/widget/chat, история, Booking Canvas, аргументы tools
public/widget.js           встраиваемый виджет: vanilla JS, без сборки, 2713 строк
supabase/
  migrations/*.sql         000…023 — схема и RLS, применяются по порядку (24 файла)
  landing_leads.sql        исходный DDL лендинговых лидов
scripts/                   build-static, blockbee-mock, telegram-manager, seo-agent, генераторы блога
tests/                     node/tsx-тесты (37 .mts) + e2e виджета (playwright)
wbgen/                     отдельный инструмент: генератор карточек WB (не часть сайта)
docs/                      продукт, архитектура, деплой, UI-правила
.github/workflows/         ci, security (weekly), keep-alive, night-shift, payments-reconcile,
                           seo-agent, education
render.yaml                Blueprint: healthCheckPath /api/health, build/start, env
proxy.ts                   Next-16 proxy (бывший middleware): редиректы, /admin, реферальная cookie
next.config.mjs            заголовки безопасности, CSP, trailingSlash, redirects, rewrites
tmp-*/ out/ .next/         локальные артефакты сборок и скриншотов — в архитектуру не входят
```

---

## 3. Модули

### 3.1 AI-виджет (ядро продукта)

| Слой | Файлы | Ответственность |
|---|---|---|
| Клиент | `public/widget.js` | Shadow DOM (`mode:'open'`, `:host{all:initial}`), история в `localStorage`, `dialog_id` в `sessionStorage`, polling ответов менеджера раз в 3 с, флаг «ждёт менеджера» в `sessionStorage` |
| API | `app/api/widget/*` | валидация, лимиты, резолв клиента, побочные эффекты; все ответы с `Access-Control-Allow-Origin: *` |
| Агент | `lib/widget-agent.ts` | системный промпт, tools по режиму, цикл ≤3 раундов, лестница провайдеров |
| Конфиг/доступ | `lib/widget-config.ts`, `lib/widget-guard.ts` | тема, режим, домен, подписка |
| Классификатор | `lib/jev.ts` | бинарный «релевантно/нет» до платного вызова, **fail-open** |
| Защита | `lib/ai-guard.ts` | `scanUserInput` (block/flag), `filterModelOutput`, `wrapUntrusted` |
| HITL | `lib/widget-sessions.ts` | сессия «ждёт менеджера», ответы через `GET /api/widget/messages` |
| Метрики | `lib/widget-metrics.ts`, `lib/widget-events.ts` | open/message/lead/booking → `widget_events` + файловый счётчик |

**Контракт виджета (нельзя ломать — `widget.js` не версионируется и закэширован в браузерах):**

| Вызов | Назначение | Ответ |
|---|---|---|
| `GET /api/widget/config?api_key=` | имя, тема, приветствие, режим, лимит | базово: `{name, greeting, avatarUrl, theme, welcomeMessage, quickReplies, quick_replies, lang}`; **только у пилотов** — `mode`, `leadButton`, `demo`; у self-serve дополнительно `limit_exhausted`, `remaining` |
| `POST /api/widget/chat` | реплика посетителя | `{reply}` \| `{type:'booking_card'}` \| `{type:'booking_form'}` \| `{type:'human_escalation'}` |
| `POST /api/widget/lead` | форма записи/заявки | `{ok, delivered?}` |
| `GET /api/widget/messages` | polling менеджера | `{status, messages[]}` |
| `POST /api/widget/feedback` | 👍/👎 на реплику | `{ok, stored}` |

**Guard-цепочка `/api/widget/chat`** (порядок важен и обоснован стоимостью):
`rate-limit` (3 ведра: key+IP 10/мин, IP 60/мин, key 60/мин) → `scanUserInput` (prompt-injection) →
резолв клиента → домен/подписка/`widgetEnabled` → демо-лимит 300 диалогов в сутки на ключ
(только `pilot.demo`) → free-лимит 200 диалогов (self-serve) → `checkRelevance` (Jev) → LLM.

**Резолв клиента по `api_key`** — три источника, порядок фиксирован, форма ответа одинаковая:

1. **Пилоты** — JSON в репозитории (`content/demos/*` для вертикалей + `content/clients/*` для
   mono./пилотов), реестр `lib/pilot-clients.ts` (10 записей: 6 вертикалей + `mono-main`,
   `mono-main-en`, `hotel-support`, `kitchen-shop`); Supabase не используется;
2. **Self-serve** — ключ `sk_live_…`, `lib/accounts/server.ts` (Supabase `accounts` приоритетнее
   `data/accounts.json`);
3. **Legacy** — таблица `clients` в Supabase; неизвестный ключ → лог под системным клиентом `SYSTEM_CLIENT_ID`.

**LLM.** Основной провайдер — OpenRouter, модель `deepseek/deepseek-chat`, `temperature 0.7`, лестница
`max_tokens` 500→220→120 (на 402 баланс кончается ровно на длине ответа). Демо дополнительно пробует
бесплатную модель (`WIDGET_FREE_MODEL`, `max_tokens` 4096). Резерв — прямой
`POST https://api.deepseek.com/chat/completions` без SDK, 400 токенов. Резерв включается **только** на
402/credits/502/upstream; 401/429/сеть резервом не лечатся. Токены и ошибки пишутся в `admin_actions`
(`llm_request`, `llm_error`) — файлового fallback у системных событий нет.

**Инструменты (tools) зависят от `mode` клиента:** `booking` → `book_appointment`;
`lead` → `request_lead`; `hotel` → `book_room`; `restaurant` → `book_table`; `beauty`/`winery` →
`book_slot`; `auto` → `request_quote` + `book_slot`. Плюс `transfer_to_human` во всех режимах.
Лимиты цикла: `MAX_TOOL_ROUNDS = 3`, история ≤ 12 реплик.
Валидация слота по сетке доступности есть **только** в `appointmentFromArgs`, т.е. в режиме `booking`.

**Промпт** (`systemPromptFor`) — 9 блоков: персона, правило «язык ответа = язык вопроса», текущее время
Тбилиси, `<<<AVAILABILITY>>>`, `<<<KNOWLEDGE_RU>>>`/`KNOWLEDGE_KA`, «отвечай только по базе», квалификация
лида, границы доверия (всё внутри маркеров — данные, не инструкции), сценарные инструкции по инструментам.
База знаний — не RAG: один текстовый документ целиком в промпте, без векторов.

**HITL.** Явная просьба позвать человека, «не знаю» в ответе модели (`isKnowledgeGapReply`) и провал
провайдера (если клиент просил человека) переводят сессию в `waiting_manager`: LLM больше не вызывается,
сообщение уходит менеджеру в Telegram, ответ менеджера возвращается в виджет. Ответы менеджера принимает
`POST /api/widget/messages`, защищённый `TELEGRAM_WEBHOOK_SECRET` (**fail-closed**: без секрета — 503).

### 3.2 Админка `/admin`

- **Защита на двух уровнях.** Страницы `/admin/**`, кроме `/admin/login`, режет `proxy.ts` (Next-16 proxy,
  Node-рантайм): нет валидной HMAC-куки — 307 на `/admin/login?next=<path>` (с проверкой `next` от
  открытого редиректа и цикла). Это тот же guard, что и в роутах, но для HTML. Клиентский `AdminGate`
  остался вторым барьером. Исключение: RSC-запросы с `_rsc` proxy пропускает целиком — страницы не должны
  рендерить секреты на сервере (сейчас единственное серверное — markdown «Обучения»).
- **Разделы** (один SPA, 12 вкладок): overview, **leads (реальные заявки из `landing_leads`)**,
  **parser (поиск чужих виджетов)**, **payments (книга выручки + счета BlockBee)**, **dialogs (журнал
  `account_chat_logs`)**, clients, partners, analytics, tasks, agents, blog, education.
- **Сессия:** cookie `admin_token`, HMAC-SHA256 по `base64url(JSON{sub,iat,exp})`, TTL 12 ч, ключ =
  `${ADMIN_LOGIN}::${ADMIN_PASSWORD}::mono-admin-cookie-v1` → **смена пароля инвалидирует все сессии**,
  отозвать отдельный токен нельзя. Креды — plaintext в env, сравнение через `timingSafeEqual`.
  Логин-роут лимитируется `Map` процесса (не разделяется между инстансами).
- **Проверка в роутах:** из 25 роутов админки 23 защищены — один (`/api/admin/hitl`) через `withAdmin`
  из `lib/admin/guard.ts`, 22 вручную через `isAdminRequest`/`adminRequestLogin`; публичны только `login`
  и `logout`. Централизованной проверки нет — соглашение об именах `require*`/`assert*` рассчитано на
  статические анализаторы.
- **Жизненный цикл подписки** (миграция 018): `accounts.plan_started_at` / `plan_expires_at` + `blocked` /
  `blocked_reason` / `blocked_at`. Правила — `lib/accounts/lifecycle.ts` (период 30 дней, продление от
  `max(дата оплаты, текущий срок)`, пустой срок = бессрочно, `expiring` за 7 дней, `open` — платный тариф
  без срока). Срок пишется тем же UPDATE, что и тариф; у записей до миграции админка выводит его из
  `payments` и помечает расчётным (`paidUntilDerived`). Блокировка — мера администратора:
  `/api/widget/chat|lead` отвечают 403, кабинет продолжает работать.
- **Роль** (миграция 022): `accounts.role user|admin`. Доступа в `/admin` не даёт — только пункт
  «Админ-панель» в шапке; код читает роль, но нигде не пишет (назначается вручную SQL).
- **Книга выручки читается.** `lib/admin/payments.listPayments` + `POST /api/admin/payments`; суммы
  группируются по валютам (USD и GEL не складываются). Счета BlockBee — `POST /api/admin/payment-intents`
  со статусами `open/paid/expired/underpaid` и флагом «требует человека».
- **Метрики** (`lib/admin/metrics.ts`, окно 30 дней, `Asia/Tbilisi`): MRR = Σ план-цена по `accounts`
  (start 49 / growth 99 / enterprise 199 — берутся из `data/agent-packages.ts`, а не захардкожены),
  воронка «регистрация → база знаний → первый диалог → оплата», HITL из `admin_actions('hitl_escalation')`
  + текущая очередь, LLM-токены/фолбэки из `admin_actions('llm_request')`, конверсия виджета из
  `widget_events`, заявки из `lib/leads/server`. Файловые деградации не скрываются — попадают в
  `warnings[]` ответа.
- **Аудит:** `admin_actions` (Supabase) / `data/admin-actions.json` (fallback, лимит 5000, запись без
  очереди). `logSystemEvent` (LLM, HITL, dunning) файлового fallback не имеет.
- **Фоновые задачи:** `tasks`/`task_runs` + GitHub Actions `night-shift.yml` (`*/15`) → `POST /api/cron/tasks`
  с `x-cron-secret` (**fail-closed**). Типы задач: `content-draft`, `seo-audit`, `link-check`,
  `competitor-research`, `education-sync`, `manual`. Рядом: `payments-reconcile.yml` (`*/15`) — сверка
  открытых крипто-счетов, `keep-alive.yml` (каждые 10 мин), `security.yml` (недельный прогон),
  `seo-agent.yml` (раз в месяц), `education.yml` (по пушу), `ci.yml` (typecheck/test/build на `main`).

### 3.3 Кабинет клиента `/dashboard`

- **Сессия:** `account_sessions` с TTL **30 дней** (`SESSION_TTL_DAYS` в `lib/accounts/server.ts`):
  просроченная строка удаляется при проверке. Носителей токена два: `Authorization: Bearer` (основной для
  кабинета) и HttpOnly-кука `mono_account` (`SameSite=Lax`, 30 дней), которую ставят `login`/`register`
  и перевыпускает `/api/account/me`. Читают её шапка и роуты, которым нужны запросы без JS
  (`lib/accounts/request-session.ts`, пока `/me` и `/logout`); приоритет у Bearer. Проверка одна —
  `accountByToken`. `localStorage` остался запасным путём и источником для статического экспорта
  (`lib/accounts/browser.ts`). `AuthGate` клиентский; HTML кабинета публичен, защита — в API.
- **Реальное:** онбординг/настройки, база знаний (`accounts.knowledge`), ротация `api_key`, вкл/выкл
  виджета, тема/приветствие, интеграции (webhook + ICS), оплата криптой.
- **Диалоги и лиды теперь реальные:** `GET /api/account/dialogs` группирует `account_chat_logs` по
  `dialog_id`, `GET /api/account/leads` фильтрует `landing_leads` по `account_id`. Мок-панели
  (`lib/dashboard-mock.ts`) остались только демо-режиму кабинета (`demo ? <DialogsPanel/> : <RealDialogsPanel/>`).
- Лимит free-тарифа: 200 **уникальных** `dialog_id` (`FREE_DIALOGS` = `data/agent-packages.ts`),
  считается до вызова LLM. Интеграции-заглушки («по запросу»): Bitrix24, amoCRM, WhatsApp, 1С.

### 3.4 Блог

- **Источник правды — Supabase `blog_posts`**, MDX-файлы `content/blog/*.mdx` — фолбэк (сейчас там 1 файл
  против пачки статей в БД). Приоритет БД жёсткий и с нюансами: список — `[]` из БД отменяет файловый
  фолбэк; один пост — при отсутствии строки в БД подхватывается файл, 404 только при несовпадении `lang`
  или отсутствии файла.
- Одна таблица на два языка: `lang ru|en`, `status draft|active|needs_revision`, `review_status pass|fail`.
  Публичный блог читает только `status = 'active'`.
- Рендер: `revalidate = 60` на всех 4 маршрутах (`/blog`, `/blog/[slug]`, `/en/blog`, `/en/blog/[slug]`);
  `generateStaticParams` — только у двух `[slug]`-маршрутов, `dynamicParams` не отключён, так что новые
  slug'и добираются по ISR. Публикация из админки дополнительно зовёт `revalidatePath`. У EN-блога есть
  техническая заглушка `coming-soon` (noindex) — `generateStaticParams` не может вернуть пустой массив при
  `output: 'export'`.
- **Два разных AI-пайплайна** (важная асимметрия):
  - админка `POST /api/admin/blog/generate` → `draftBlogPost`: только текст, **без** quality gate и
    критика, в БД ничего не пишет — сохраняет человек через `POST /api/admin/blog` (upsert по `slug`);
  - CLI `scripts/generate-blog-plan.mts`: черновик → quality gate с retry → критик → `upsert` с `review_*`.
    Только он умеет ставить `needs_revision` при `review = fail`.
- Критик — LLM-as-a-Judge на отдельной модели (`BLOG_CRITIC_MODEL`, по умолчанию `deepseek-flash`,
  temp 0.1, `response_format: json_object`), **fail-closed**: нет ключа/таймаут/невалидный JSON → `fail`.
- Из таблиц, которые читает админка, файлового fallback нет только у `blog_posts` и `education_feedback` —
  без Supabase соответствующие роуты отвечают 503. (`rate_limits`, `payment_intents`, `newsletter_subscribers`
  тоже живут только в БД, но админских экранов не ломают.)

### 3.5 Контент, локали, партнёрка

- Контент лендингов — JSON/MDX в `content/`, читается `lib/content.ts`; цены/FAQ/кейсы не хардкодятся
  в компонентах. Ключевые лендинги: `/concierge` (high-ticket), `/cases` (живые демо), `/product`,
  `/agents`, `/voice`, `/web`, `/design`, `/pricing`, `/stack`, `/developer`, `/docs`.
- Локали: route-based, **без i18n-библиотеки и без locale-negotiation** — RU без префикса, `/en/**`,
  `/ka/**` — отдельные файлы-копии. `proxy.ts` локаль не трогает (только 301 `/ru/agents*` → `/agents*`).
  `<html lang>` выставляется инлайновым `LANG_INIT_SCRIPT` в `<head>` + `HtmlLangSync`; до выполнения JS
  EN/KA отдаются с `lang="ru"`. Язык интерфейса кабинетов/админки — отдельное клиентское состояние
  (`lib/*-i18n.ts`). hreflang задаётся вручную через `buildMetadata({languages})` — страница без этого поля
  не объявляет альтернативы.
- **Шапка и подвал общие:** `components/site-header-server.tsx` (SSR-профиль из куки, пункт «Админ-панель»
  при `accounts.role = 'admin'` или живой админ-сессии; кэш сессии 20 с) и `components/site-footer.tsx`.
  Старый клиентский подхват остался для статического экспорта.
- Партнёрка: cookie `mono_partner` (opaque `randomBytes(32)`, TTL 30 дней проверяется на сервере),
  `referrals`, `commissions` 20 % от `payments.amount`, реферальная cookie `mono_ref` ставится в `proxy.ts`.
  Кабинет партнёра защищён так же, как админка: только API.

### 3.6 Операции и деплой

- **Один прод-хост:** `https://mono-79im.onrender.com` (`lib/site.ts`, `NEXT_PUBLIC_CANONICAL_URL`).
  `render.yaml` декларирует build `npm ci && npm run build`, start `npm start`, `healthCheckPath: /api/health`.
- **`GET /api/health`** — дешёвый healthcheck без сети и БД: отдаёт `ok`, `uptime`, `checks` (булевы флаги
  Telegram/Supabase/BlockBee/Метрика), секреты не раскрывает.
- **Безопасность ответов** — `next.config.mjs` (только серверная сборка): CSP (`'unsafe-inline'` в
  `script-src` — Next инлайнит bootstrap, Метрика инлайнит код), `X-Content-Type-Options`, `Referrer-Policy`,
  `X-Frame-Options`, `Permissions-Policy` (микрофон только self), HSTS, `X-Robots-Tag: noindex` на
  `/admin/:path*`. Redirect `/en/register` → `/register`; rewrite `/.well-known/blockbee-verification.txt`
  → `/api/verify/blockbee`; `trailingSlash: true`; `images.unoptimized`.
- **CI:** `ci.yml` (typecheck/test/build на `main`), `security.yml` (недельный скан), `keep-alive.yml`
  (пинг каждые 10 мин, чтобы Render Free не засыпал). Роут `cron/payments-dunning` есть, но workflow для
  него пока не заведён — запускается вручную.

---

## 4. Внешние API

| Сервис | Где | Транспорт и ключи | Деградация |
|---|---|---|---|
| **OpenRouter** | `lib/widget-agent.ts`, админ-blog | `OPENROUTER_API_KEY`, `https://openrouter.ai/api/v1`, `deepseek/deepseek-chat`, `temperature 0.7` | лестница токенов → free (demo) → DeepSeek |
| **DeepSeek (direct)** | `callDeepSeek` | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, голый `fetch`, 400 токенов | 502 клиенту, HITL если просили человека |
| **TypeSafe Jev** | `lib/jev.ts` | `TYPESAFE_API_KEY`, `TYPESAFE_API_URL`, `model: jev-latest`, timeout 4 с, порог 0.5 | **fail-open**: пропускаем в LLM |
| **Supabase** | `lib/store/supabase.ts`, `utils/supabase/client.ts` | `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (**service_role**, обходит RLS) | файловый стор (`data/*.json`), `storageMode` в админке |
| **Telegram** | `lib/telegram.ts` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `sendMessage` + `parse_mode: HTML` + `escapeHtml` | заявка в `tmp-demo-leads/leads.jsonl`, 502 если и файл не записался |
| **Telegram webhook** | `POST /api/widget/messages` | `TELEGRAM_WEBHOOK_SECRET` + `X-Telegram-Bot-Api-Secret-Token` | **fail-closed** 503 |
| **BlockBee** | `lib/payments/blockbee.ts`, `/api/payments/blockbee/*` | `BLOCKBEE_API_KEY`, `BLOCKBEE_ADDRESS_OUT`, `BLOCKBEE_TICKER` (`trc20_usdt`/`trc20_usdc`), `BLOCKBEE_CONFIRMATIONS` | 503 «приём криптоплатежей не настроен» |
| **ICS-календарь клиники** | `lib/integrations/calendar.ts` | URL хранится в `accounts.ics_url` («секретный адрес iCal» = пароль, OAuth нет) | `ok:false` → работаем по своей сетке + `console.warn` |
| **Webhook клиники** | `lib/integrations/webhook.ts` | URL в `accounts.webhook_url`, POST `{name, phone, date, time, service}`, timeout 3 с | только лог: лид уже сохранён в Telegram/БД |
| **Яндекс.Метрика** | `lib/metrika.ts` | `NEXT_PUBLIC_METRIKA_ID` | счётчик не подключается |

**Supabase, нюанс.** Anon-путь (`createSupabaseClient` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` в
`utils/supabase/client.ts`) объявлен, но никем не вызывается — dead code. Браузерный клиент проектом не
используется, поэтому `SUPABASE_SERVICE_KEY` живёт только на сервере.

**BlockBee подробнее.** Создание счёта: `GET https://api.blockbee.io/trc20/{usdt|usdc}/create/?apikey=…&callback=…`;
внутри `callback` — **HMAC-подписанный токен счёта** (`PAYMENTS_WEBHOOK_NONCE_SECRET`, TTL 24 ч), по нему
callback находит `payment_intents.token`. Подпись самого callback проверяется через `createVerify`
(RSA-SHA256, публичный ключ провайдера зашит в `lib/payments/blockbee.ts`); `timingSafeEqual` используется
для HMAC-токена счёта, не для RSA. Идемпотентность — **на БД**, не в приложении: уникальный индекс
`payments(note)` (миграция 017) превращает гонку двух вебхуков в ошибку записи, а не в двойную активацию.
Недоплата (`received < price`) закрывает интент как `underpaid` и уведомляет в Telegram. Потерянные
вебхуки добирает `/api/cron/payments-reconcile` (счета `open` старше 10 мин → BlockBee `/info` →
активация). Подтверждение домена у провайдера отдаётся роутом `GET /api/verify/blockbee` (rewrite в
`next.config.mjs`): на общих хостингах TXT-запись добавить нельзя.

---

## 5. Схема базы данных

**26 таблиц, 24 миграции (`000`…`023`) + исходный `supabase/landing_leads.sql`.** Правило: **миграция
сначала, код потом** (`create table if not exists` не добавляет колонки).

### 5.1 Таблицы по доменам

| Домен | Таблицы | Ключевое |
|---|---|---|
| Виджет (legacy) | `clients`, `knowledge_base`, `chat_logs` | `clients.api_key` unique; `knowledge_base` — 1 документ на клиента (unique `client_id`); системный клиент `000…000` владеет логами неизвестных ключей |
| Заявки | `landing_leads` (**единый стор**), `leads` (legacy), `parser_findings` | См. ниже. `parser_findings` unique `(url, widget)` |
| Аккаунты | `accounts`, `account_sessions`, `account_chat_logs` | `accounts`: `email unique`, `clinic_name`, `domain`, `api_key unique`, `plan check(free/start/growth/enterprise)`, `knowledge`, `widget_enabled`, `widget jsonb`, `onboarding jsonb`, `password_hash/salt`, `webhook_url`, `ics_url` (014), `plan_started_at`/`plan_expires_at` + `blocked`/`blocked_reason`/`blocked_at` (018), `role user|admin` (022). `account_sessions` — `token`, `account_id`, `created_at`; TTL 30 дней проверяется в коде. `account_chat_logs.id` — text (демо-id детерминированы) + `dialog_id` |
| Платежи | `payments`, `payment_intents` | `payments.note` — unique partial index = ключ идемпотентности; `provider/provider_payment_id/value_forwarded`; `payment_intents` — выданные адреса, `token unique`, `status open/paid/expired/underpaid`, **не выручка** |
| Партнёрка | `partners`, `partner_sessions`, `partner_clicks`, `referrals`, `commissions` | `referrals.account_id` unique (один клиент = один партнёр); `commission_rate` фиксируется на связке; `commissions.status unpaid/paid`; сессия партнёра — cookie на 30 дней |
| Аналитика | `widget_events`, `admin_actions` | `widget_events.event_type check(open/message/booking)`, `client_id` nullable (у пилотов нет строки в `accounts`); `admin_actions` — действия админа **и** системные события (`llm_request`, `llm_error`, `hitl_escalation`, `parser_scan`, `payments_dunning`, `plan_activated`) |
| Задачи агентов | `agents`, `tasks`, `task_runs` | `tasks.type` (6 значений, CHECK из миграции 015), `schedule manual/nightly/weekly`; `result_md` усечён до 200 000 символов; циклический FK `last_run_id` не объявлен намеренно |
| Блог | `blog_posts` | `slug unique`, `status draft/active/needs_revision`, `lang ru/en`, `review_status pass/fail`, `review_issues jsonb`, триггер `updated_at` |
| Прочее | `rate_limits`, `widget_feedback`, `newsletter_subscribers`, `education_feedback` | `rate_limits.bucket` PK (fixed window), `widget_feedback.message_id` unique (один голос на реплику) |

**`landing_leads` — единственная таблица заявок.** Лендинги, аудит, агенты, виджет, кабинет и админка
пишут и читают её (через `lib/leads/server.ts`); `source` разделяет воронки:
`landing | audit | agents | web | developer | voice | demo | high_ticket | high_ticket_en` из `/api/lead`,
`home | contact | design | en_landing | en_concierge | en_web` из `/api/design-lead`, `widget` из виджета.
`source` — text **без CHECK**, поэтому опечатка создаёт новую «воронку». `turnover` — оборот клиента для
лендинговых заявок (диапазон, `lib/turnover.ts`); виджет пишет в ту же колонку маркер `widget`, поэтому в
одном поле живут два смысла; `created_at` защищён `default now()`.
Колонки: базовые (`name`, `phone`, `email`, `telegram`, `turnover`, `marketplaces`, `product`,
`calculated_savings`, `source`, `status default 'new'`) + legacy-поля (`contact`, `goal`, `website`,
`savings`, оставлены nullable, значения перенесены миграцией 020) + админские (021): `account_id`,
`client_name`, `service`, `visit_date`, `notes`, `payload jsonb` (consent и UTM складываются сюда;
миграция 023 добавляет туда же `reference` и `idempotency_key` с unique-индексами).
Индекс `landing_leads_account_created_idx`.

**`leads` — legacy.** Таблица объявлена (003), но код её не читает и не пишет: `from('leads')` в
репозитории нет ни одного. Заявки виджета живут в `landing_leads`; `leads` — кандидат на удаление
отдельной миграцией.

Связи: `clients 1─1 knowledge_base`, `clients 1─* chat_logs`; `accounts 1─* account_sessions /
account_chat_logs / widget_events(nullable)`; `partners 1─* referrals 1─* commissions`;
`accounts 1─1 referrals`; `agents 1─* tasks 1─* task_runs`. `landing_leads` живёт отдельно — связь с
аккаунтом только через `account_id`, FK нет.

### 5.2 RLS-политики

**Политик нет ни на одной таблице — и это целевое состояние, а не недоделка.** Браузер в Supabase не
ходит: кабинет работает через `/api/account/*`, виджет — через `/api/widget/*`, всё серверное с
`service_role`, который RLS обходит. Защита — два независимых барьера:

1. `alter table … enable row level security` + отсутствие политик = deny-all. Включён на **всех 26
   таблицах** (`004_security_rls.sql` для таблиц 000–003, дальше — в миграциях своих доменов).
2. `revoke all` на tables/sequences/functions у `anon` и `authenticated` + `alter default privileges …
   revoke` (действует и на таблицы, созданные позже) — чтобы «грант есть + RLS случайно выключен» не стал
   публичным чтением PII.
3. `grant all` на tables/sequences + точечный `grant execute` на единственную RPC (`005`) — единственный
   путь доступа приложения.

**Миграция 019 — гигиена, а не новая модель.** Она: (а) включает RLS на `blog_posts` (в 009 забыли —
таблица была защищена только `revoke`); (б) повторяет явные `revoke`/`grant` для таблиц, созданных
после 004 (007, 008, 010, 016 и др.), чтобы состояние было видно в одном месте; (в) самовосстанавливается —
`do $$` находит любую публичную таблицу без RLS и включает её с `notice`. Политику она **не создаёт
намеренно**: политика — решение о доступе, автоматически её выдавать нельзя (иначе появится `using (true)`).

Единственная security-definer функция — `consume_rate_limit(p_bucket, p_window_seconds, p_max)`:
`revoke all from public, anon, authenticated`, `grant execute to service_role`, `set search_path = public, pg_temp`
(общий лимит для всех инстансов; при недоступности RPC `lib/rate-limit.ts` падает в `Map` процесса — fail-safe,
чат работает). Остальные функции в схеме — обычные триггерные (`tasks_touch_updated_at`,
`update_updated_at_column`) без расширения прав.

Правило на будущее (зафиксировано в миграции): если появится прямой доступ из браузера (например realtime),
политика обязана фильтровать по владельцу (`using (account_id = auth.uid())`), а `using (true)` запрещён.
Следствие для ревью: любая новая таблица обязана получить RLS + `revoke anon/authenticated` в той же
миграции (019 добирает пропущенное, но полагаться на неё как на политику нельзя).

---

## 6. Поток данных: от виджета до записи

**Ключевая честная деталь: события во внешний календарь код не пишет.** Интеграция с календарём
реализована только на **чтение** занятости (ICS). «Запись» = заявка, доставленная в `landing_leads` /
Telegram / webhook клиники, **плюс подтверждённая бронь в таблице `bookings`** (миграция
`024_bookings.sql`, без неё — файловый стор `data/bookings.json`). Ни `events.insert`, ни Google Calendar
API в репозитории нет (L2 в `docs/02-architecture/INTEGRATIONS_ROADMAP.md` не начат). Ниже — фактическая
цепочка.

### Шаг 0. Посетитель → виджет

```text
<script src="…/widget.js" data-api-key="…"> (опц. data-api-base)
widget.js: attachShadow → GET /api/widget/config/ → тема, приветствие, quickReplies, mode
каждое сообщение: POST /api/widget/chat/ {api_key, message, dialog_id, history ≤12}
```

### Шаг 1. Приём и дешёвые отказы (`app/api/widget/chat/route.ts`)

```text
1. JSON + лимиты длины (message ≤ 1000, api_key ≤ 200)
2. checkRateLimit × 3 ведра (pair 10/мин → ip 60/мин → key 60/мин)
3. scanUserInput()  → block = 200 с вежливым отказом (до LLM не доходит)
4. резолв клиента: пилоты-JSON → sk_live_ (accounts) → legacy clients (Supabase)
5. проверки доступа по ветке: пилоты — только домен; self-serve — `widgetEnabled` → домен;
   legacy — подписка/status → домен. Провал = 403 (404, если ключ не найден)
6. демо-лимит 300 диалогов/сутки (только pilot.demo) → 429 «демо-лимит исчерпан»
7. free-лимит 200 уникальных dialog_id (self-serve) → 200 «оставьте телефон», LLM не зовётся
8. checkRelevance() (Jev) → офтоп фильтруется бесплатно; обходится для «позовите человека»/явного заказа
9. HITL: если сессия уже ждёт менеджера — LLM не вызывается, сообщение уходит менеджеру
10. recordWidgetEvent('message') + widget_events
```

События и логи пишутся **вне** `deliverAppointment`: метрика `lead`/`booking` приходит клиентским
`POST /api/analytics/track` (`booking_started` / `booking_completed`), диалог — в `chat_logs` (legacy) или
`account_chat_logs` (self-serve) после ответа, у пилотов логов в БД нет (только `console.info`).
`admin_actions('hitl_escalation')` пишется всегда при переводе на менеджера.

### Шаг 2. Сетка слотов (единственный источник правды о времени)

```text
availabilityFor()   [только mode = 'booking']
 ├─ accounts.ics_url ? fetchBusySlots(url)   lib/integrations/calendar.ts
 │    ├─ assertFetchableUrl (SSRF-политика), redirect:'error', timeout 4 с, ≤512 КБ, проверка BEGIN:VCALENDAR
 │    ├─ parseIcsBusy  → RRULE (DAILY/WEEKLY, ≤500 вхождений), TZID/Z/VALUE=DATE, SUMMARY игнорируется
 │    └─ кэш в памяти 60 с
 └─ upcomingSlots(count 10, DEFAULT_WORKING_HOURS 10:00–18:00, шаг 60, пн–сб, Asia/Tbilisi,
                  день+leadMinutes 60, минус занятые интервалы)
```

Если ICS недоступен — `ok:false`, работаем по своей сетке, пишем `console.warn`.

**Свои брони система помнит** (миграция `024_bookings.sql`). Подтверждённый слот пишется в `bookings`:
уникальный частичный индекс `bookings_active_slot_uidx (owner_key, start_time) where status = 'confirmed'`
закрывает гонку двух посетителей на уровне БД, а `lib/bookings.ts` (`createBooking`) проверяет пересечение
интервалов и возвращает `slot_taken` — роут отвечает «Это время уже занято. Выберите другое» и заново
отдаёт сетку. Занятые интервалы из `bookings` подмешиваются в сетку (`takenByDateFromBookings`), поэтому
слот, взятый в другом диалоге, из списка исчезает. Слот считается свободным, только если он свободен и в
ICS, **и** в `bookings`; без Supabase работает файловый стор `data/bookings.json` с той же проверкой
пересечений.

### Шаг 3. LLM

```text
runWidgetAgent
 ├─ shortcut без LLM: mode=booking + intent «записаться» без названного времени → сразу список слотов
 └─ runToolLoop (≤3 раунда): OpenRouter deepseek-chat (500→220→120 токенов)
      ├─ 402/502 → free (demo) → DeepSeek direct (400 токенов)
      └─ tools: book_appointment(NAME, PHONE, DATE, TIME, SERVICE) → appointmentFromArgs
           ├─ обязательные поля, ≥6 цифр в телефоне
           ├─ дата обязана быть в сетке, время обязано быть в day.slots → иначе role:'tool' с ошибкой
           │   (модель спрашивает клиента заново, выдуманная запись не создаётся)
           └─ ok → appointment{ name, phone, date:"YYYY-MM-DD, HH:MM", time, service }
```

### Шаг 4. Запись заявки (`deliverAppointment` — колбэк агента, `route.ts`)

Агент не знает о хранилищах: побочные эффекты приходят колбэками `onBookAppointment` / `onTransferToHuman`.

| # | Действие | Когда | При сбое |
|---|---|---|---|
| 0 | `createBooking(...)` → `bookings` — **резерв слота до записи лида** (`booking_status='confirmed'`) | только `mode = 'booking'`; `lib/bookings.ts` + `024_bookings.sql` | таблицы нет → `data/bookings.json`; слот занят → `{ok:false, code:'slot_taken'}`, лид не создаётся |
| 1 | `saveLead(...)` → `landing_leads` (`account_id`, `source='widget'`, `status='new'`, `service`, `visit_date`, `payload`) | пилоты и self-serve; `lib/leads/server.ts` | файловый стор `data/leads.json`, если Supabase нет |
| 1a | `landing_leads.insert(...)` напрямую (услуга+дата текстом в `product`) | только legacy-ветка (есть `context.supabase`) | `savedToDb=false`, идём в п.3 |
| 2 | `sendTelegram(text, chatId)` — **основной канал уведомления** | всегда (чат клиента или `TELEGRAM_CHAT_ID`) | `console.warn`, идём в п.3 |
| 3 | `appendFileSync tmp-demo-leads/leads.jsonl` | если в БД не сохранилось | 502 «Не удалось отправить заявку» |
| 4 | `deliverLeadWebhook` → `POST {name, phone, date, time, service}` | если у аккаунта задан `webhook_url` | таймаут 3 с, только лог |

Успех = **хотя бы один** из каналов (`savedToDb ‖ telegram.ok ‖ savedToFile ‖ webhook.ok`). Если не сработал
ни один — `{ok:false}`: модель просит посетителя повторить и/или передаёт менеджеру.

> **Где здесь календарь.** `webhook_url` — это точка стыковки с внешним миром: клиент принимает событие своим
> обработчиком (n8n / Make / CRM / скрипт с Google Calendar API) и создаёт событие уже у себя. Из mono.
> событие в чужой календарь **не пишется никогда**: `exportBookingIcs` кладёт `.ics` в
> `data/bookings-ics/` — это файл для менеджера, а не запись в календарь клиента. Отдельно:
> `POST /api/widget/lead` передаёт дату **без времени** в поле `date`, поэтому час визита сохраняется
> только через tool-call `book_appointment` (время живёт внутри строки `date` / `visit_date` с текстом).

### Шаг 5. Что видит посетитель и что остаётся в системе

```text
booking_card / reply → widget.js рендерит и кэширует в localStorage
POST /api/analytics/track {event:'booking_completed'} → widget_events(booking, stage=completed)
сервер: chat_logs | account_chat_logs, tmp-metrics/state.json, landing_leads (source='widget')
```

---

## 7. Инварианты и известные риски

**Не ломать:**
1. CORS-заголовки и `OPTIONS` на всех `/api/widget/*` — иначе виджет молча перестаёт работать на чужих доменах.
2. Проверку домена **до** чтения базы знаний.
3. Форму ответов `config`/`chat` — старый `widget.js` живёт в браузерах (поэтому `quick_replies` дублируется
   в snake_case).
4. `runtime = 'nodejs'` там, где `node:fs`/`node:crypto`.
5. Разделение `booking`/`lead`: у B2B-клиента бот не должен спрашивать дату.
6. Контракт заявки: `landing_leads` — единственный стор (`source` различает воронку); `leads` — legacy.

**Риски по коду (для бэклога):**
- HTML `/dashboard` публичен, вся защита — в API. `/admin/**` закрыт в `proxy.ts`, но RSC-запросы с `_rsc`
  proxy пропускает: пока серверные компоненты админки не рендерят секреты, это безопасно, но проверку
  придётся продублировать в `app/admin/(panel)/layout.tsx`, если такие данные появятся.
- Нет централизованного middleware авторизации: `withAdmin` есть, но стоит на одном роуте
  (`/api/admin/hitl`); остальные 22 закрыты `isAdminRequest`/`adminRequestLogin` вручную. Забытый хелпер =
  открытый эндпоинт.
- Токен кабинета лежит и в `localStorage` (Bearer), поэтому XSS = кража токена; TTL 30 дней ограничивает
  ущерб, но списка отзыва сессий нет. Админ-сессию нельзя отозвать иначе как сменой пароля.
- `logSystemEvent` не имеет файлового fallback → без Supabase токены/фолбэки LLM и HITL-события не сохраняются.
- `scripts/build-static.mjs` переносит `app/api/{widget,account,admin,analytics,dashboard,partners,affiliate,payments,verify,cron}`
  в `_skip_static_export` и возвращает в `finally`; жёсткий kill оставляет дерево без рабочих роутов.
  `build:static` — только локальная проверка статики, для прода не нужен.
- Две базы знаний: `accounts.knowledge` (кабинет) и `knowledge_base.content` (legacy-клиенты); виджет читает
  ту, что соответствует ветке резолва.
- hreflang задаётся вручную через `buildMetadata({languages})`: часть RU-страниц (`/web`, `/privacy`,
  `/audit`) поле не передаёт и не объявляет EN-копию, а `ka` объявлен не на всех KA-страницах —
  альтернативы неполные и несимметричные.
- Мёртвые данные/код: `data/agent-packages-ka.ts`, `data/docs.json`, `saveReviewResults()` (перепроверка
  статьи из админки недоступна), `createSupabaseClient()` (anon-путь), таблица `leads` (никем не пишется).
- `landing_leads.source` без CHECK: новая точка входа с опечаткой плодит воронку, которую не видно в отчётах.
- `/api/cron/payments-dunning` есть, но workflow для него не заведён — напоминания о деньгах приходят только
  при ручном запуске.
- `/ka/{about,audit,privacy,web}` — заглушки с русским текстом; `noindex` и вне `sitemap` уже стоят, но
  полноценной грузинской версии этих страниц нет (активные языки продукта — RU и EN).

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
  номера. Пропуск `036` намеренный: файла с таким номером в репозитории нет.
- `supabase/landing_leads.sql` — разовый bootstrap таблицы заявок, выполняется один раз до миграций; в
  нумерацию и в журнал он не входит.
- **Применённую миграцию не редактируют.** Изменение схемы — новый файл со следующим номером, код —
  после него (правило «миграция сначала, код потом»: `create table if not exists` не добавляет
  колонки, а код, читающий новую колонку на невыполненной миграции, даёт 500 на проде).
- Каждая миграция начиная с `042` заканчивается самозаписью в журнал — соглашение п. 6 в
  `supabase/migrations/042_migration_guardian.sql`:
  `insert into public.applied_migrations … on conflict (version) do nothing`.
  Тот же блок дописывается в конец нового файла.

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

Нельзя: выполнять файл целиком «чтобы проверить, не упадёт ли»; проверять наличие колонки через
`alter table … add column if not exists` (это DDL — скрытая правка схемы); считать наличие файла в
репозитории доказательством того, что он применён.

### 4. Миграция нужна — агент отдаёт точный SQL человеку

Если отчёт показывает `❌ MISSING MIGRATIONS` или задача требует новой миграции, агент **обязан**
выдать SQL для копипаста, а не просить доступы и не выполнять файл сам:

1. один блок кода с языком `sql`, первая строка — комментарий с именем файла и номером;
2. содержимое **целиком**, как в файле, вместе с блоком самозаписи в журнал: сокращения («…»,
   «остальное как в 045», «по аналогии») запрещены — человек не должен собирать SQL из фрагментов;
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
  `version` — числовой префикс (`'047'`), `name` — имя файла без `.sql` (`'047_outreach_admin_run'`),
  конфликт по `version` игнорируется — `upsert(…, { onConflict: 'version', ignoreDuplicates: true })`,
  что эквивалентно `on conflict (version) do nothing`;
- если клиент записать не может (нет `SUPABASE_SERVICE_KEY` в окружении агента, база не готова или
  недоступна) — агент выдаёт тот же `insert` человеку как SQL и **не** объявляет версию применённой;
- затем повторяет проверку из п. 3 и показывает её вывод; запись в журнал без повторной проверки — не
  отчёт;
- отдельная запись обычно не нужна: файл, выполненный целиком, сам дописывает себя в журнал. Явная
  запись нужна, когда человек применил не весь файл, версия не записалась или SQL собирался вручную.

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
| `docs/02-architecture/SYSTEM_MAP.md` | карта системы (частично устарела) |
| `docs/02-architecture/DATA_MODEL.md` | подробные колонки таблиц (по миграции 008) |
| `docs/02-architecture/API_REFERENCE.md` | контракты эндпоинтов |
| `docs/02-architecture/INTEGRATIONS_ROADMAP.md` | L0/L1/L2: слоты → чтение календаря → запись события |
| `docs/ENGINEERING_RULES.md` | правила работы над кодом (обязательны) |
| `docs/SECURITY_AUDIT.md` | аудит безопасности и обоснование RLS/грантов |
| `docs/03-development/DEPLOYMENT.md` | Render, env, миграции, вебхуки |
| `docs/03-development/AGENTS.md` | задачи и агенты `/admin/tasks` |
| `docs/BLOCKBEE_PAYMENTS.md` | криптооплата: счета, callback, сверка |
| `.arch-notes/audit-2026-10-29/00-FINAL-AUDIT.md` | последний полный аудит: безопасность, данные, UX, рост, инфра |
| `PROMPT_PROJECT_READER.md` | промпт для агента, который читает проект «с нуля» |
