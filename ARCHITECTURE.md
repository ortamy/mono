# Архитектура mono.

Одно Next.js-приложение: маркетинговый сайт + AI-консьерж (виджет) + кабинет клиента + админка + блог.
Документ описывает **как оно устроено сейчас**, со ссылками на код. Расхождения с `docs/02-architecture/*`
и `README.md` трактовать в пользу кода — часть старых документов отстала от миграций 009–017.

- **Стек:** Next.js 16 (App Router) · React 19 · TypeScript 5.5 · Tailwind 3.4 · zod 4 · `@supabase/supabase-js` · `openai` (как клиент OpenRouter) · framer-motion.
- **Рантайм:** один Node-сервер (`npm run build` → `next start`, Render). `runtime = 'nodejs'` там, где нужны `node:fs`/`node:crypto`.
- **Хранилище:** Supabase (Postgres, только `service_role`) + JSON-контент в репозитории + файловый fallback для локальной разработки.
- **Внешние сервисы:** OpenRouter → DeepSeek, TypeSafe Jev, Telegram Bot API, BlockBee, Яндекс.Метрика.

**Коротко (TL;DR):**
1. Одно приложение, один рантайм; весь бэкенд — Route Handlers в `app/api/**`, бизнес-логика — `lib/**`, страницы — RSC.
2. Браузер в Supabase не ходит: доступ только с `service_role`; RLS включён **без единой политики** (deny-all by design) на 25 из 26 таблиц — исключение `blog_posts` (см. §5.2).
3. Виджет — отдельный vanilla-JS скрипт в Shadow DOM, не версионируется ⇒ контракт `/api/widget/*` ломать нельзя.
4. Вся LLM-логика: Jev (дешёвый фильтр, fail-open) → OpenRouter `deepseek-chat` → DeepSeek direct (только на 402/502).
5. Календарь — **только чтение** занятости из ICS. Запись брони уходит в Telegram / `leads` / webhook клиники; события в календарь код не создаёт.
6. Четыре независимых контура авторизации без общего слоя и без middleware: admin (HMAC-cookie), кабинет (Bearer), партнёр (opaque-cookie), cron (shared secret).

---

## 1. Карта верхнего уровня

```text
Браузер
 ├─ страницы (RSC)                     app/**
 ├─ /dashboard, /partners              клиентские оболочки + fetch к /api/account|partners
 ├─ /admin                             клиентский каркас + fetch к /api/admin
 └─ public/widget.js (Shadow DOM)      → /api/widget/*, /api/analytics/track

Next.js Route Handlers  app/api/**
 ├─ lib/widget-agent.ts   → OpenRouter → DeepSeek   (LLM + tools)
 ├─ lib/jev.ts            → TypeSafe Jev            (классификатор до LLM)
 ├─ lib/telegram.ts       → Bot API                 (уведомления, HITL)
 ├─ lib/payments/*        → BlockBee                (крипто-счета, callback)
 ├─ lib/store/supabase.ts → Supabase service_role   (все таблицы)
 └─ lib/integrations/*    → ICS-фид клиники (чтение), webhook клиники (запись заявки)
```

Инвариант: **браузер никогда не ходит в Supabase напрямую.** Все запросы к БД идут серверными
роутами с `service_role`, поэтому RLS включён «deny-all» без политик (25 из 26 таблиц, исключение — `blog_posts`, см. §5.2).

---

## 2. Структура папок

```text
app/                       страницы (App Router) + API
  api/                     Route Handlers — единственный бэкенд
    widget/                chat, config, lead, messages, metrics, feedback  (публичные, CORS *)
    account/               регистрация/логин/сессия/ключ/интеграции кабинета
    admin/                 админка: overview, metrics, accounts, tasks, blog, agents, partners
    dashboard/             knowledge (admin ИЛИ владелец)
    payments/              blockbee: create + callback
    cron/                  tasks (агенты, x-cron-secret), payments-reconcile
    partners/ affiliate/   партнёрский контур
    analytics/             приёмник событий виджета
    lead/ design-lead/ newsletter/ og/ parser/   публичные формы, OG-картинка, парсер виджетов
  admin/ dashboard/ partners/    клиентские кабинеты (HTML публичен, защита — в API)
  blog/ en/blog/ ka/ en/         блог и локализованные версии
  web/ design/ agents/ pricing/ audit/ demo/**/ voice/ concierge/ developer/ docs/ stack/ …
                                 лендинги; контент из content/*.json, не из кода
  layout.tsx/ globals.css/ robots.ts/ sitemap.ts
components/                UI по доменам: admin, dashboard, agents, web, blog, widget, ui, partners…
  widget/                  launcher (встраивание public/widget.js)
content/                   контент-слой (JSON/MDX), редактируется без правок кода
  clients/*.json           пилотные клиенты виджета (api_key, knowledge, тема, telegram_chat_id)
  demos/*.json             вертикальные демо/пилоты (dental-house, hotel, restaurant, beauty, auto, winery)
  blog/*.mdx education/*.mdx web/*.json
data/                      статичные данные страниц + файловые сторы-fallback
lib/                       вся серверная логика (см. таблицу модулей)
  widget-agent.ts          промпт, tools, цикл LLM, провайдеры
  booking.ts               сетка слотов (чистые функции, без сети и fs)
  integrations/            calendar (ICS), ics (парсер), webhook, url (SSRF)
  payments/                blockbee, intents, activate, plans, qr
  accounts/ partners/ leads/ admin/ agents/ store/   доменные подсистемы
  ai-guard.ts jev.ts       защита входа и pre-LLM фильтр
public/widget.js           встраиваемый виджет: vanilla JS, без сборки, ~2680 строк
supabase/
  migrations/*.sql         000…017 — схема и RLS, применяются по порядку
  landing_leads.sql        исходный DDL лендинговых лидов
scripts/                   build-static, blockbee-mock, telegram-manager, seo-agent, генераторы блога
tests/                     node/tsx-тесты (32 .mts) + e2e виджета (playwright)
wbgen/                     отдельный инструмент: генератор карточек WB (не часть сайта)
docs/                      продукт, архитектура, деплой, UI-правила
proxy.ts                   Next-16 proxy (бывший middleware): редиректы + реферальная cookie
next.config.mjs            заголовки безопасности, CSP, trailingSlash, redirects
tmp-*/ out/ .next/         локальные артефакты сборок и скриншотов — в архитектуру не входят
```

---

## 3. Модули

### 3.1 AI-виджет (ядро продукта)

| Слой | Файлы | Ответственность |
|---|---|---|
| Клиент | `public/widget.js` | Shadow DOM (`mode:'open'`, `:host{all:initial}`), история в `localStorage`, `dialog_id` в `sessionStorage`, polling ответов менеджера раз в 3 с |
| API | `app/api/widget/*` | валидация, лимиты, резолв клиента, побочные эффекты; все ответы с `Access-Control-Allow-Origin: *` |
| Агент | `lib/widget-agent.ts` | системный промпт, 7 инструментов, цикл ≤3 раундов, лестница провайдеров |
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
резолв клиента → домен/подписка/`widgetEnabled` → free-лимит 200 диалогов (self-serve) → `checkRelevance` (Jev) → LLM.

**Резолв клиента по `api_key`** — три источника, порядок фиксирован, форма ответа одинаковая:

1. **Пилоты** — JSON в репозитории (`content/demos/*` для вертикалей + `content/clients/*` для mono./пилотов),
   реестр `lib/pilot-clients.ts` (10 записей); Supabase не используется;
2. **Self-serve** — ключ `sk_live_…`, `lib/accounts/server.ts` (Supabase `accounts` приоритетнее `data/accounts.json`);
3. **Legacy** — таблица `clients` в Supabase; неизвестный ключ → лог под системным клиентом `SYSTEM_CLIENT_ID`.

**LLM.** Основной провайдер — OpenRouter, модель `deepseek/deepseek-chat`, лестница `max_tokens` 500→220→120
(на 402 баланс кончается ровно на длине ответа). Демо дополнительно пробует бесплатную модель (`WIDGET_FREE_MODEL`).
Резерв — прямой `POST https://api.deepseek.com/chat/completions` без SDK. Резерв включается **только** на
402/credits/502/upstream; 401/429/сеть резервом не лечатся. Токены и ошибки пишутся в `admin_actions`
(`llm_request`, `llm_error`) — файлового fallback у системных событий нет.

**Инструменты (tools) зависят от `mode` клиента:** `booking` → `book_appointment`;
`lead` → `request_lead`; `hotel` → `book_room`; `restaurant` → `book_table`; `beauty`/`winery` → `book_slot`;
`auto` → `request_quote` + `book_slot`. Плюс `transfer_to_human` во всех режимах.
Валидация слота по сетке доступности есть **только** в `appointmentFromArgs`, т.е. в режиме `booking`.

**Промпт** (`systemPromptFor`) — 9 блоков: персона, правило «язык ответа = язык вопроса», текущее время
Тбилиси, `<<<AVAILABILITY>>>`, `<<<KNOWLEDGE_RU>>>`/`KNOWLEDGE_KA`, «отвечай только по базе», квалификация лида,
границы доверия (всё внутри маркеров — данные, не инструкции), сценарные инструкции по инструментам.
База знаний — не RAG: один текстовый документ целиком в промпте, без векторов.

**HITL.** Явная просьба позвать человека, «не знаю» в ответе модели (`isKnowledgeGapReply`) и провал провайдера
(если клиент просил человека) переводят сессию в `waiting_manager`: LLM больше не вызывается, сообщение уходит
менеджеру в Telegram, ответ менеджера возвращается в виджет. Ответы менеджера принимает
`POST /api/widget/messages`, защищённый `TELEGRAM_WEBHOOK_SECRET` (**fail-closed**: без секрета — 503).

### 3.2 Админка `/admin`

- **Защита на двух уровнях.** Страницы `/admin/**`, кроме `/admin/login`, режет `proxy.ts` (Next-16 proxy,
  Node-рантайм): нет валидной HMAC-куки — 307 на `/admin/login?next=<path>`. Это тот же guard, что и в роутах,
  но для HTML: раньше каркас отдавался всем, и редирект происходил только после выполнения JS. Клиентский
  `AdminGate` остался вторым барьером (и единственным в статическом экспорте, где proxy не работает).
- Разделы (один SPA, вкладки): overview, **leads (заявки из `leads`)**, **parser (поиск чужих виджетов)**,
  **payments (книга выручки + счета BlockBee)**, **dialogs (журнал `account_chat_logs`)**, clients, partners,
  analytics, tasks, agents, blog, education. До MVP заявки и диалоги в интерфейсе не показывались вовсе,
  а вкладка «Лиды» была парсером.
- Сессия: cookie `admin_token`, HMAC-SHA256 по `base64url(JSON{sub,iat,exp})`, TTL 12 ч, ключ =
  `${ADMIN_LOGIN}::${ADMIN_PASSWORD}::mono-admin-cookie-v1` → **смена пароля инвалидирует все сессии**, отозвать
  отдельный токен нельзя. Креды — plaintext в env, сравнение через `timingSafeEqual`.
- Проверка в каждом роуте: `isAdminRequest` / `adminRequestLogin` (без ролей и скоупов). Централизованной проверки нет —
  соглашение об именах `require*`/`assert*` рассчитано на статические анализаторы.
- **Жизненный цикл подписки** (миграция 018): `accounts.plan_started_at` / `plan_expires_at` + `blocked` /
  `blocked_reason` / `blocked_at`. Правила — `lib/accounts/lifecycle.ts` (30-дневный период, продление от
  `max(дата оплаты, текущий срок)`, пустой срок = бессрочно, как в legacy `hasActiveSubscription`). Срок
  пишется тем же UPDATE, что и тариф; у записей до миграции админка выводит его из `payments` и помечает
  расчётным (`paidUntilDerived`). Блокировка — мера администратора: `/api/widget/chat|lead` отвечают 403,
  кабинет продолжает работать.
- **Книга выручки читается.** `lib/admin/payments.listPayments` + `POST /api/admin/payments`; суммы
  группируются по валютам (USD и GEL не складываются). Счета BlockBee — `POST /api/admin/payment-intents`
  со статусами `open/paid/expired/underpaid` и флагом «требует человека».
- Метрики (`lib/admin/metrics.ts`, окно 30 дней, `Asia/Tbilisi`): MRR = Σ план-цена по `accounts`
  (start 49 / growth 99 / enterprise 199), воронка «регистрация → база знаний → первый диалог → оплата»,
  HITL из `admin_actions('hitl_escalation')` + текущая очередь, LLM-токены/фолбэки из `admin_actions('llm_request')`,
  конверсия виджета из `widget_events`. Файловые деградации не скрываются — попадают в `warnings[]` ответа.
- Аудит: `admin_actions` (Supabase) / `data/admin-actions.json` (fallback, лимит 5000, запись без очереди).
- Фоновые задачи: `tasks`/`task_runs` + GitHub Actions `night-shift.yml` (`*/15`) → `POST /api/cron/tasks`
  с `x-cron-secret` (**fail-closed**). Типы задач: `content-draft`, `seo-audit`, `link-check`,
  `competitor-research`, `education-sync`, `manual`.

### 3.3 Кабинет клиента `/dashboard`

- `AuthGate` клиентский: токен из `localStorage`, передаётся `Authorization: Bearer`. `account_sessions` **без TTL** —
  сессия живёт до logout.
- Реальное: онбординг/настройки, база знаний (`accounts.knowledge`), ротация `api_key`, вкл/выкл виджета,
  тема/приветствие, интеграции (webhook + ICS), оплата криптой.
- Мок-данные: вкладки «Диалоги» и «Лиды» (`lib/dashboard-mock.ts`) — не продуктовая функциональность.
- Лимит free-тарифа: 200 **уникальных** `dialog_id`; считается до вызова LLM. Интеграции-заглушки
  («по запросу»): Bitrix24, amoCRM, WhatsApp, 1С.

### 3.4 Блог

- **Источник правды — Supabase `blog_posts`**, MDX-файлы `content/blog/*.mdx` — фолбэк (сейчас там 1 файл против
  пачки статей в БД). Приоритет БД жёсткий и с нюансами: список — `[]` из БД отменяет файловый фолбэк;
  один пост — при отсутствии строки в БД подхватывается файл, 404 только при несовпадении `lang` или отсутствии файла.
- Одна таблица на два языка: `lang ru|en`, `status draft|active|needs_revision`, `review_status pass|fail`.
  Публичный блог читает только `status = 'active'`.
- Рендер: `revalidate = 60` на всех 4 маршрутах (`/blog`, `/blog/[slug]`, `/en/blog`, `/en/blog/[slug]`);
  `generateStaticParams` — только у двух `[slug]`-маршрутов, `dynamicParams` не отключён, так что новые slug'и
  добираются по ISR. Публикация из админки дополнительно зовёт `revalidatePath`. У EN-блога есть техническая
  заглушка `coming-soon` (noindex) — `generateStaticParams` не может вернуть пустой массив при `output: 'export'`.
- **Два разных AI-пайплайна** (важная асимметрия):
  - админка `POST /api/admin/blog/generate` → `draftBlogPost`: только текст, **без** quality gate и критика,
    в БД ничего не пишет — сохраняет человек через `POST /api/admin/blog` (upsert по `slug`);
  - CLI `scripts/generate-blog-plan.mts`: черновик → quality gate с retry → критик → `upsert` с `review_*`.
    Только он умеет ставить `needs_revision` при `review = fail`.
- Критик — LLM-as-a-Judge на отдельной модели (`BLOG_CRITIC_MODEL`, по умолчанию `deepseek-flash`, temp 0.1,
  `response_format: json_object`), **fail-closed**: нет ключа/таймаут/невалидный JSON → `fail`.
- Из таблиц, которые читает админка, файлового fallback нет только у `blog_posts` и `education_feedback` —
  без Supabase соответствующие роуты отвечают 503. (`rate_limits`, `payment_intents`, `newsletter_subscribers`
  тоже живут только в БД, но админских экранов не ломают.)

### 3.5 Контент, локали, партнёрка

- Контент лендингов — JSON/MDX в `content/`, читается `lib/content.ts`; цены/FAQ/кейсы не хардкодятся в компонентах.
- Локали: route-based, **без i18n-библиотеки и без locale-negotiation** — RU без префикса, `/en/**`, `/ka/**` —
  отдельные файлы-копии. `proxy.ts` локаль не трогает (только 301 `/ru/agents*` → `/agents*`).
  `<html lang>` выставляется инлайновым `LANG_INIT_SCRIPT` в `<head>` + `HtmlLangSync`; до выполнения JS EN/KA
  отдаются с `lang="ru"`. Язык интерфейса кабинетов/админки — отдельное клиентское состояние (`lib/*-i18n.ts`).
- Партнёрка: cookie `mono_partner` (opaque `randomBytes(32)`, TTL 30 дней проверяется на сервере), `referrals`,
  `commissions` 20 % от `payments.amount`, реферальная cookie `mono_ref` ставится в `proxy.ts`.
  Кабинет партнёра защищён так же, как админка: только API.

---

## 4. Внешние API

| Сервис | Где | Транспорт и ключи | Деградация |
|---|---|---|---|
| **OpenRouter** | `lib/widget-agent.ts`, админ-blog | `OPENROUTER_API_KEY`, `https://openrouter.ai/api/v1`, `deepseek/deepseek-chat`, `temperature 0.7` | лестница токенов → free (demo) → DeepSeek |
| **DeepSeek (direct)** | `callDeepSeek` | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, голый `fetch`, 400 токенов | 502 клиенту, HITL если просили человека |
| **TypeSafe Jev** | `lib/jev.ts` | `TYPESAFE_API_KEY`, `TYPESAFE_API_URL`, `model: jev-latest`, timeout 4 с, порог 0.5 | **fail-open**: пропускаем в LLM |
| **Supabase** | `lib/store/supabase.ts`, `utils/supabase/client.ts` | `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (**service_role**, обходит RLS). Anon-путь (`createSupabaseClient` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`) объявлен, но никем не вызывается — dead code | файловый стор (`data/*.json`), `storageMode` в админке |
| **Telegram** | `lib/telegram.ts` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `sendMessage` + `parse_mode: HTML` + `escapeHtml` | заявка в `tmp-demo-leads/leads.jsonl`, 502 если и файл не записался |
| **Telegram webhook** | `POST /api/widget/messages` | `TELEGRAM_WEBHOOK_SECRET` + `X-Telegram-Bot-Api-Secret-Token` | **fail-closed** 503 |
| **BlockBee** | `lib/payments/blockbee.ts`, `/api/payments/blockbee/*` | `BLOCKBEE_API_KEY`, `BLOCKBEE_ADDRESS_OUT`, `BLOCKBEE_TICKER` (`trc20_usdt`/`trc20_usdc`), `BLOCKBEE_CONFIRMATIONS` | 503 «приём криптоплатежей не настроен» |
| **ICS-календарь клиники** | `lib/integrations/calendar.ts` | URL хранится в `accounts.ics_url` («секретный адрес iCal» = пароль, OAuth нет) | `ok:false` → работаем по своей сетке + `console.warn` |
| **Webhook клиники** | `lib/integrations/webhook.ts` | URL в `accounts.webhook_url`, POST `{name, phone, date, time, service}`, timeout 3 с | только лог: лид уже сохранён в Telegram/БД |
| **Яндекс.Метрика** | `lib/metrika.ts` | `NEXT_PUBLIC_METRIKA_ID` | счётчик не подключается |

**BlockBee подробнее.** Создание счёта: `GET https://api.blockbee.io/trc20/{usdt|usdc}/create/?apikey=…&callback=…`;
внутри `callback` — **HMAC-подписанный токен счёта** (`PAYMENTS_WEBHOOK_NONCE_SECRET`, TTL 24 ч), по нему callback
находит `payment_intents.token`. Подпись самого callback проверяется через `createVerify` (RSA-SHA256, публичный
ключ провайдера зашит в `lib/payments/blockbee.ts`); `timingSafeEqual` используется для HMAC-токена счёта, не для RSA.
Идемпотентность — **на БД**, не в приложении: уникальный индекс `payments(note)` (миграция 017) превращает гонку
двух вебхуков в ошибку записи, а не в двойную активацию. Недоплата (`received < price`) закрывает интент как
`underpaid` и уведомляет в Telegram. Потерянные вебхуки добирает `/api/cron/payments-reconcile` (счета `open`
старше 10 мин → BlockBee `/info` → активация). Подтверждение домена у провайдера отдаётся роутом
`GET /api/verify/blockbee` (rewrite в `next.config.mjs` на `/.well-known/blockbee-verification.txt`, токен из
`BLOCKBEE_DOMAIN_VERIFICATION`): на общих хостингах TXT-запись добавить нельзя.

---

## 5. Схема базы данных

27 таблиц, 19 миграций (`000`…`018`) + исходный `supabase/landing_leads.sql`. Правило: **миграция сначала, код потом**
(`create table if not exists` не добавляет колонки).

### 5.1 Таблицы по доменам

| Домен | Таблицы | Ключевое |
|---|---|---|
| Виджет (legacy) | `clients`, `knowledge_base`, `chat_logs` | `clients.api_key` unique; `knowledge_base` — 1 документ на клиента (unique `client_id`); системный клиент `000…000` владеет логами неизвестных ключей |
| Лиды | `landing_leads`, `leads`, `parser_findings` | `landing_leads.source` — text **без CHECK**, фактические значения: `landing/audit/agents/web/developer/voice/high_ticket/high_ticket_en/widget`; `turnover` — маркер воронки (`widget`, `voice`); `created_at` защищён `default now()`. `leads` — заявки виджета (`status` new→contacted→booked→won→lost, `visit_date text`, `payload jsonb`); `parser_findings` unique `(url, widget)` |
| Аккаунты | `accounts`, `account_sessions`, `account_chat_logs` | `accounts`: `email unique`, `api_key unique`, `plan check(free/start/growth/enterprise)`, `knowledge`, `widget_enabled`, `widget jsonb`, `onboarding jsonb`, `password_hash/salt`, `webhook_url`, `ics_url`; с миграции 018 — `plan_started_at`/`plan_expires_at` (срок подписки) и `blocked`/`blocked_reason`/`blocked_at` (административная блокировка); `account_chat_logs.id` — text (демо-id детерминированы) + `dialog_id` |
| Платежи | `payments`, `payment_intents` | `payments.note` — unique partial index = ключ идемпотентности; `provider/provider_payment_id/value_forwarded`; `payment_intents` — выданные адреса, `token unique`, `status open/paid/expired/underpaid`, **не выручка** |
| Партнёрка | `partners`, `partner_sessions`, `partner_clicks`, `referrals`, `commissions` | `referrals.account_id` unique (один клиент = один партнёр); `commission_rate` фиксируется на связке; `commissions.status unpaid/paid` |
| Аналитика | `widget_events`, `admin_actions` | `widget_events.event_type check(open/message/booking)`, `client_id` nullable (у пилотов нет строки в `accounts`); `admin_actions` — действия админа **и** системные события (`llm_request`, `llm_error`, `hitl_escalation`, `parser_scan`) |
| Задачи агентов | `agents`, `tasks`, `task_runs` | `tasks.type` (6 значений, CHECK из миграции 015), `schedule manual/nightly/weekly`; `result_md` усечён до 200 000 символов; циклический FK `last_run_id` не объявлен намеренно |
| Блог | `blog_posts` | `slug unique`, `status draft/active/needs_revision`, `lang ru/en`, `review_status pass/fail`, `review_issues jsonb`, триггер `updated_at` |
| Прочее | `rate_limits`, `widget_feedback`, `newsletter_subscribers`, `education_feedback` | `rate_limits.bucket` PK (fixed window), `widget_feedback.message_id` unique (один голос на реплику) |

Связи: `clients 1─1 knowledge_base`, `clients 1─* chat_logs`; `accounts 1─* account_sessions / account_chat_logs /
widget_events(nullable)`; `partners 1─* referrals 1─* commissions`; `accounts 1─1 referrals`; `agents 1─* tasks 1─* task_runs`.
`landing_leads` и `leads` живут отдельно — связи только через `api_key`/`account_id`, FK нет.

### 5.2 RLS-политики

**Политик нет ни на одной таблице — и это целевое состояние, а не недоделка.** Браузер в Supabase не ходит:
кабинет работает через `/api/account/*`, виджет — через `/api/widget/*`, всё серверное с `service_role`,
который RLS обходит. Защита — два независимых барьера (`supabase/migrations/004_security_rls.sql`):

1. `alter table … enable row level security` + отсутствие политик = deny-all. Включён на **25 из 26 таблиц**
   (legacy `clients`/`knowledge_base`/`chat_logs` — условным блоком `do $$`, чтобы миграция не падала на чистой базе).
2. `revoke all` на tables/sequences/functions у `anon` и `authenticated` + `alter default privileges … revoke`
   (действует и на таблицы, созданные позже) — чтобы «грант есть + RLS случайно выключен» не стал публичным чтением PII.
3. `grant all` на tables/sequences + точечный `grant execute` на единственную RPC (`005`) — единственный путь доступа приложения.

> **Исключение, которое надо знать: `blog_posts`.** RLS на неё не включается ни в `009`, ни в `011`, ни в `013` —
> таблица защищена только `revoke`/default privileges. Практического доступа у `anon` нет (009 создаётся после 004),
> но барьер один вместо двух. Кандидат на отдельную миграцию-фикс.

Единственная security-definer функция — `consume_rate_limit(p_bucket, p_window_seconds, p_max)`:
`revoke all from public, anon, authenticated`, `grant execute to service_role`, `set search_path = public, pg_temp`
(общий лимит для всех инстансов; при недоступности RPC `lib/rate-limit.ts` падает в `Map` процесса — fail-safe,
чат работает). Остальные функции в схеме — обычные триггерные (`tasks_touch_updated_at`, `update_updated_at_column`)
без расширения прав.

Правило на будущее (зафиксировано в миграции): если появится прямой доступ из браузера (например realtime),
политика обязана фильтровать по владельцу (`using (account_id = auth.uid())`), а `using (true)` запрещён.
Следствие для ревью: любая новая таблица обязана получить RLS + `revoke anon/authenticated` в той же миграции.

---

## 6. Поток данных: от виджета до записи

**Ключевая честная деталь: события в календарь код не пишет.** Интеграция с календарём реализована только на
**чтение** занятости (ICS). «Запись» = заявка, доставленная в Telegram / `leads` / webhook клиники.
Ни `events.insert`, ни Google Calendar API, ни таблицы `bookings` в репозитории нет (L2 в
`docs/02-architecture/INTEGRATIONS_ROADMAP.md` не начат). Ниже — фактическая цепочка.

### Шаг 0. Посетитель → виджет

```text
<script src="…/widget.js" data-api-key="…"> (опц. data-api-base)
widget.js: attachShadow → GET /api/widget/config/ → тема, приветствие, quickReplies, mode
каждое сообщение: POST /api/widget/chat/ {api_key, message, dialog_id, history ≤12}
```

### Шаг 1. Приём и дешёвые отказы (`app/api/widget/chat/route.ts`)

```text
1. JSON + лимиты длины (message ≤ 1000, api_key ≤ 200)
2. checkRateLimit × 3 ведра (key+IP / IP / key)
3. scanUserInput()  → block = 200 с вежливым отказом (до LLM не доходит)
4. резолв клиента: пилоты-JSON → sk_live_ (accounts) → legacy clients (Supabase)
5. проверки доступа по ветке: пилоты — только домен; self-serve — `widgetEnabled` → домен;
   legacy — подписка/status → домен. Провал = 403 (404, если ключ не найден)
6. free-лимит 200 уникальных dialog_id (self-serve) → 200 «оставьте телефон», LLM не зовётся
7. checkRelevance() (Jev) → офтоп фильтруется бесплатно; обходится для «позовите человека»/явного заказа
8. HITL: если сессия уже ждёт менеджера — LLM не вызывается, сообщение уходит менеджеру
9. recordWidgetEvent('message') + widget_events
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
Своих броней система не помнит: два посетителя в разных диалогах могут выбрать одно время, если оно не занято в ICS.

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

### Шаг 4. Запись заявки (`deliverAppointment` — колбэк агента, `route.ts:264`)

Агент не знает о хранилищах: побочные эффекты приходят колбэками `onBookAppointment` / `onTransferToHuman`.

| # | Действие | Когда | При сбое |
|---|---|---|---|
| 1 | `landing_leads.insert(...)` | только legacy-ветка (есть `context.supabase`) | `savedToDb=false`, идём в п.3 |
| 2 | `sendTelegram(text, chatId)` — **основной канал** | всегда (чат клиента или `TELEGRAM_CHAT_ID`) | `console.warn`, идём в п.3 |
| 3 | `appendFileSync tmp-demo-leads/leads.jsonl` | если в БД не сохранилось (пилоты/self-serve — всегда) | 502 «Не удалось отправить заявку» |
| 4 | `deliverLeadWebhook` → `POST {name, phone, date, time, service}` | если у аккаунта задан `webhook_url` | таймаут 3 с, только лог |

Успех = **хотя бы один** из пп. 1–4 (`savedToDb ‖ telegram.ok ‖ savedToFile ‖ webhook.ok`). Если не сработал ни один —
`{ok:false}`: модель просит посетителя повторить и/или передаёт менеджеру.

> **Где здесь календарь.** `webhook_url` — это точка стыковки с внешним миром: клиент принимает событие своим
> обработчиком (n8n / Make / CRM / скрипт с Google Calendar API) и создаёт событие уже у себя. Из mono.
> событие в чужой календарь **не пишется никогда**. Отдельно: `POST /api/widget/lead` (форма `booking_form`)
> передаёт дату **без времени** — схема принимает только `YYYY-MM-DD`, поэтому час визита сохраняется
> исключительно через tool-call `book_appointment` (время живёт внутри строки `date`).

### Шаг 5. Что видит посетитель и что остаётся в системе

```text
booking_card / reply → widget.js рендерит и кэширует в localStorage
POST /api/analytics/track {event:'booking_completed'} → widget_events(booking, stage=completed)
сервер: chat_logs | account_chat_logs, tmp-metrics/state.json, (legacy) landing_leads
```

---

## 7. Инварианты и известные риски

**Не ломать:**
1. CORS-заголовки и `OPTIONS` на всех `/api/widget/*` — иначе виджет молча перестаёт работать на чужих доменах.
2. Проверку домена **до** чтения базы знаний.
3. Форму ответов `config`/`chat` — старый `widget.js` живёт в браузерах (поэтому `quick_replies` дублируется в snake_case).
4. `runtime = 'nodejs'` там, где `node:fs`/`node:crypto`.
5. Разделение `booking`/`lead`: у B2B-клиента бот не должен спрашивать дату.

**Риски по коду (для бэклога):**
- HTML `/dashboard` публичен, вся защита — в API. `/admin/**` закрыт в `proxy.ts` (миграция не нужна), но каждый admin-роут всё равно обязан вызвать guard: `lib/admin/guard.ts` (`withAdmin`) добавлен, старые роуты ещё на прямом `isAdminRequest`.
- Нет централизованного middleware авторизации; забытый хелпер = открытый эндпоинт.
- Сессии клиента бессрочны и лежат в `localStorage` (XSS = вечный доступ); админ-сессию нельзя отозвать иначе как сменой пароля.
- `/api/account/login` без rate-limit; админ-login лимитируется `Map` процесса (не разделяется между инстансами).
- `logSystemEvent` не имеет файлового fallback → без Supabase токены/фолбэки LLM не сохраняются.
- `scripts/build-static.mjs` переносит `app/api/{widget,account,admin,analytics,dashboard,partners,affiliate,payments,cron}`
  в `_skip_static_export` и возвращает в `finally`; жёсткий kill оставляет дерево без рабочих роутов.
  `build:static` — только локальная проверка статики, для прода не нужен.
- Две базы знаний: `accounts.knowledge` (кабинет) и `knowledge_base.content` (legacy-клиенты); виджет читает
  ту, что соответствует ветке резолва.
- Заявки `leads` в UI не отображаются — только счётчики; вкладки «Диалоги»/«Лиды» кабинета — мок-данные.
- `/ka/{about,audit,brand,mono,privacy,web}` — однострочные заглушки с русским текстом, без `noindex`, и они
  попадают в `sitemap.xml` с высоким priority → thin content.
- RU-страницы не объявляют `ka`, KA-страницы не объявляют `en`, а у части RU-страниц (`/web`, `/privacy`, `/mono`,
  `/audit`) `alternates` нет вовсе, хотя EN/KA-копии существуют — hreflang неполный и несимметричный.
- Мёртвые данные/код: `data/agent-packages-ka.ts`, `data/cases.json`, `data/docs.json`, `saveReviewResults()`
  (перепроверка статьи из админки недоступна), `createSupabaseClient()` (anon-путь).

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
| `docs/BLOCKBEE_PAYMENTS.md` | криптооплата: счета, callback, сверка |
