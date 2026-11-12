# Текущая архитектура `mono.` (как есть)

> **Это единственный канонический документ архитектуры.** Сверен с кодом
> **12.11.2026**, ветка `main`, HEAD `e3c61a5c`. Если текст расходится с кодом —
> верьте коду и поправьте этот файл.
>
> Исторические и детальные документы (`02-architecture/SYSTEM_MAP.md`,
> `DATA_MODEL.md`, `API_REFERENCE.md`, `../BLOCKBEE_PAYMENTS.md`,
> `../00-handoff/NEW_CHAT_CONTEXT.md`, `HANDOFF.md`, `PROJECT_PROMPT.md`)
> сохраняют ценность как справка, но **не являются источником истины**.

---

## 1. Что это

Одно Next.js-приложение, один сервер, один репозиторий. Продукт продаёт
AI-агентов и Agent OS: маркетинговые лендинги → AI-консьерж (виджет) → кабинет
клиента → админка → внутренняя агентская платформа → marketplace разовых
аудитов и агентов.

- **Стек:** Next.js 16.3 (App Router), React 19, TypeScript 5.5.4, Tailwind 3.4.7,
  zod 4.6, `@supabase/supabase-js` 2.117, `openai` 7 (как OpenAI-совместимый клиент).
- **Рантайм:** один Node-сервер (`npm run build` → `next start`), Render Starter,
  Frankfurt. `runtime = 'nodejs'` там, где нужны `node:fs`/`node:crypto`/Playwright.
- **Пакетный менеджер:** **только npm** (`package-lock.json`, `npm ci` в CI и Render).
- **Middleware:** `proxy.ts` (в Next 16 конвенция `middleware` переименована в `proxy`).
- **`trailingSlash: true`:** канонический URL страницы — со слэшем.

## 2. Масштаб (проверено по дереву)

| Артефакт | Количество |
|---|---|
| Миграции | 123 (`000`…`123`) |
| Route Handlers | 137 (136 `route.ts` + 1 `route.tsx`) |
| Страницы (`page.tsx`) | 143 |
| Модули `lib/**/*.ts` | 358 |
| Компоненты `components/**/*.tsx` | 383 |
| Тесты `.mts` | 156 |
| Таблицы в миграциях | 64 |

## 3. Frontend

```
app/
  page.tsx, pricing, product, solutions, industries, demo/*    — RU-лендинги
  en/** (40 страниц), ka/** (9)                                — локали
  agents/[slug], bundles/[slug], ai-search, audit, ai-audience  — витрина и сканер
  blog/[slug], education, cases, design, developer              — контент
  dashboard/** (6)                                              — кабинет клиента
  partners/**, login, register                                  — партнёрка, вход
  admin/** (24)                                                 — админка
components/    — RSC-секции и клиентские панели по домену
content/       — MDX/JSON-контент: blog, clients, demos, education, en, social, web
data/          — типизированный контент страниц и витрины (*.ts), файловые сторы
```

- Страницы — Server Components; контент читается из `content/` и `data/` на сборке.
- Клиентские панели — `/admin` и `/dashboard`: статический каркас + `fetch` к API.
- Виджет — **отдельный vanilla-JS скрипт** `public/widget.js` в Shadow DOM, живёт на
  сайтах клиентов. Контракт `/api/widget/*` закэширован в браузерах → изменения
  только аддитивные.
- Документация `/admin/docs` собирается из `docs/**/*.md` на этапе сборки
  (`lib/docs.ts`, `force-static`); новый файл появляется в меню только после
  пересборки и записи в `ORDER`/`TITLES`.

## 4. API: 137 роутов, 20 семейств

```
admin 78 · dashboard 13 · account 8 · marketplace 8 · widget 7
partners 4 · aeo-agent 4 · cron 3 · ai-search 1 · payments 1
verify 1 · affiliate 1 · analytics 1 · lead 1 · design-lead 1
newsletter 1 · parser 1 · og 1 · telegram 1 · health 1
```

- Роуты тонкие: валидация (zod) → вызов `lib/**` → JSON. Бизнес-логика в `lib`.
- Формат ошибок — `{ ok: false, error }`; успех — `{ ok: true, ... }`.
- `/api/health` отвечает 200 без БД и сети (healthcheck Render).

## 5. Данные: Supabase + файловый fallback

- **Supabase (Postgres) — прод-хранилище.** Сервер ходит **только** `service_role`
  (`lib/store/supabase.ts`). Браузер в Supabase не обращается вообще.
- **RLS включён на 77 объектах, политик — 1** (deny-all by design) + `revoke all` у
  `anon`/`authenticated`. Доступ только через сервер.
- **Файловый fallback** в `data/*.json` для локальной разработки и деградации БД;
  переключение автоматическое, статус стора виден в шапке админки.
- **Правило миграций:** миграция сначала, код потом. Применённую миграцию не
  редактируют; каждая новая (с `042`) сама дописывает себя в `applied_migrations`.
  Агент **не** применяет DDL к проду — отдаёт SQL человеку.
- Ключевые группы таблиц:
  - деньги/доступ: `orders`, `subscriptions`, `entitlements`, `retainers`;
  - агенты: `agents`, `tasks`, `task_runs`, `agent_runs`, `agent_lessons`,
    `action_queue`, `agent_artifacts`, `orchestrator_sessions`, `promptbooks`,
    `promptbook_files`, `agent_trace_events`;
  - сканер: `aeo_reports`, `competitors`, `competitor_reports`;
  - аккаунты: `accounts`, `account_sessions`, `account_chat_logs`,
    `account_installed_agents`, `account_intelligence`;
  - партнёрка: `partners`, `partner_sessions`, `partner_clicks`, `referrals`,
    `commissions`;
  - прочее: `clients`, `knowledge_base`, `chat_logs`, `leads`, `landing_leads`,
    `widget_events`, `site_analytics`, `content_items`, `content_schedule`,
    `admin_actions`, `admin_chat_threads`, `admin_chat_messages`, `rate_limits`.
- **Удалено в `105_drop_legacy.sql`:** `payments`, `payment_intents`,
  `aeo_checkout_sessions`, `aeo_competitor_reports`. Единая книга денег — `orders`.

## 6. Авторизация: четыре независимых контура

Общего слоя и middleware-сессии нет — каждый контур самодостаточен.

| Контур | Механизм | Реализация |
|---|---|---|
| Админка | HMAC-cookie `admin_token`, TTL 12 ч, HttpOnly | `lib/admin/auth.ts`; обёртка `withAdmin`/`withAdminPost`/`withAdminParams` в `lib/admin/guard.ts`; гейт всего `/admin` в `proxy.ts` |
| Кабинет | Bearer + HttpOnly `mono_account`, TTL 30 дней | `lib/accounts/request-session.ts`, `accountByToken` |
| Партнёр | opaque-cookie сессии в `partner_sessions` | `lib/partners/auth.ts`, `requirePartnerSession` |
| Cron | `x-cron-secret`, fail-closed | `app/api/cron/*` |

Правила: **все** `/api/admin/**` (кроме `login`/`logout`) закрыты guard'ом;
`/api/dashboard/**` и `/api/marketplace/**` берут `accountId` **только из сессии**.
Публичными осознанно остаются: `/api/widget/*`, `/api/lead`, `/api/ai-search/audit`,
`/api/affiliate/click`, `/api/telegram/client/webhook` (свой секрет),
`/api/verify/blockbee` (подтверждение домена), `/api/health`.
Cookie `mono_ref` — реферальный трекинг, не сессия.

## 7. AI-консьерж (виджет)

```
public/widget.js (Shadow DOM)
  → GET  /api/widget/config      конфиг, тема, база знаний, white-label
  → POST /api/widget/chat        ответ агента
  → POST /api/widget/lead        заявка
  → GET  /api/widget/messages    ответы менеджера (polling)
  → POST /api/widget/metrics     счётчики
```

- Резолвинг клиента: пилоты (`content/clients/*.json`) → self-serve
  (`data/accounts.json`) → Supabase (`clients`). Форма ответа одинаковая для всех.
- LLM-лестница виджета: Jev (дешёвый фильтр, fail-open) → OpenRouter
  `deepseek/deepseek-chat` (ступени `max_tokens`) → бесплатная модель (демо) →
  DeepSeek direct на 402/502.
- Домен и подписка проверяются **до** чтения базы знаний.
- Календарь — только чтение занятости (ICS); подтверждённая бронь пишется в
  `bookings`, событие в чужом календаре код не создаёт.

## 8. Агентская платформа (второй продукт внутри админки)

- **Реестр ролей — три источника, синхронизируются вручную:**
  таблица `agents` (сиды в 34 миграциях), `SEED_AGENTS` — **51 роль**
  (`lib/agents/store.ts`), `ROLE_SEEDS` — **13 core-ролей** с промптами и бюджетами
  (`lib/agents/prompts/index.ts`). Тексты дублируются в SQL и проверяются тестом на
  дрейф.
- **Задачи:** `tasks` (`type` ∈ `content-draft`, `seo-audit`, `link-check`,
  `competitor-research`, `education-sync`, `manual`; расписания `manual|nightly|weekly`
  в UTC) → `runner.ts` → `HANDLERS` → `task_runs`.
- **Отчёт агента:** `/api/admin/agents/run` → `runAgentReport` → сборка промпта
  (live-данные, promptbook-файлы, уроки, skill-guides) → лестница LLM
  (OpenRouter → DeepSeek → Vibecode) → `agent_runs` + `admin_actions` + trace.
- **Оркестратор:** план + прогноз по истории `agent_runs`; сессия **всегда**
  `awaiting_approval`; после `approve` исполнение идёт фоном, прогресс — через
  `/status` и SSE `/api/admin/dev-mode/stream`.
- **HITL-инвариант:** единственный внешний выход агента — черновик в `action_queue`
  (`pending → approved|rejected`), исполняет детерминированный `executeAction`.
  Ни один агент не отправляет наружу сам.
- **Cron:** GitHub Actions (`night-shift.yml` каждые 15 мин) → `/api/cron/tasks`
  (`x-cron-secret`). Своего планировщика на Render нет.

## 9. AEO-сканер (и Web3 Trust на нём же)

Два независимых входа к одному движку:

| Вход | Анонимность | Что делает |
|---|---|---|
| `POST /api/ai-search/audit` | публичный, rate-limit 5/10 мин и 40/сутки на IP | бесплатный скан, **ничего не пишет в БД** (только in-process кэши) |
| `POST /api/aeo-agent/run` | только админ | платный прогон по заказу → `aeo_reports` |

- **24 детерминированные проверки** в 7 категориях, веса 18/8/18/20/14/14/8 = 100
  (`lib/aeo-audit/rubric.ts`). Балл считается по фактам сайта; **LLM в скоринге не
  участвует**.
- Снимок сайта: 4 GET на origin (`/`, `robots.txt`, `llms.txt`, `sitemap.xml`) с
  SSRF-политикой (только публичные адреса), потолками байт и хопов
  (`lib/site-facts/*`).
- LLM используется только для «пробы видимости» в AI-поиске
  (`lib/ai-visibility/*`): генерация запросов + ответы модели, Share of Voice.
- Cap 49 при блокировке AI-ботов или `noindex`.
- **Профиль отчёта** (`aeo_reports.profile`) переставляет топ-3 и план, но **не
  меняет балл**: `aeo` (AEO-аудитор), `web3-trust` (Web3 Trust Audit),
  `b2a-readiness` (B2A Readiness Audit).
- **Web3 Trust Audit** — второй товар на том же сканере (миграция `120`), не новый
  рантайм: приоритет Organization → sameAs → FAQ → llms.txt, trust-блок про
  инвестора.
- **B2A Readiness Audit** — третий товар на том же сканере (миграция `123`): путь
  автономного покупателя Offer → Organization → Contact; в карточке честно
  сказано, что цена и API-эндпоинты не проверяются.
- Хранение отчётов — JSONB в `aeo_reports` (`client_report`, `tech_report`), файлового
  стора нет. Выдача: `/dashboard/aeo/[id]`, PDF `/admin/print/aeo/[id]`, письмо Resend.

## 10. Платежи

- **Единственный автоматический приём — BlockBee (USDT/USDC TRC20).** Отдельного
  роута создания счёта нет: счёт создаётся внутри checkout
  (`lib/marketplace/checkout.ts`).
- **Callback** `/api/payments/blockbee/callback` (GET+POST): RSA-подпись
  проверяется до разбора тела → подписанный токен (HMAC, TTL 24 ч) находит заказ →
  сверяются аккаунт, товар, тариф, адрес и сумма (порог 95%) → `status='paid'` →
  `grantMarketplaceOrder`.
- **Ручной путь:** банковский счёт `MKT-xxxxxxxx`; доступ выдаёт админ.
- **Доступ** выдаётся только через `subscriptions` + `entitlements`
  (unique по `account_id, sku_id`). Статусы заказа:
  `requested → pending_payment → paid → granted`, плюс `fulfilled`,
  `cancelled`, `expired`, `refunded`.
- **Партнёрские комиссии:** `commissions` (unique по `payment_id`), ставка из
  `PARTNER_OFFERS` или `referrals.commission_rate`; выплаты — **вручную** одной
  кнопкой в админке, таблицы выплат нет.
- **Stripe не подключён** (есть только в типе провайдера).

## 11. Marketplace

- 17 товаров: подписка Agent OS (`os-base`), агенты, связки, разовые аудиты
  (`aeo-auditor` $49, `web3-trust-audit` $149, `b2a-readiness-audit` $149).
- Каталог в БД (`marketplace_products`, `marketplace_tiers`,
  `marketplace_bundles`, `marketplace_bundle_items`), файловый сид —
  `data/marketplace.ts`.
- **Цена и срок — снапшот тарифа на момент заказа**. Клиент не присылает сумму.
  Промокоды считаются на сервере.
- Связки разворачиваются в `product`-entitlements компонентов; сама связка — строка
  витрины.
- Покупка агента требует живого OS-доступа; разовый аудит — не требует.

## 12. Admin chat

`admin_chat_threads` + `admin_chat_messages` (миграции `121`, `122`). Роуты:
`/api/admin/chat/threads`, `/threads/[id]`, `/threads/[id]/messages`, `/turn`.
История на аккаунт администратора, под общим `withAdmin`. Свежая зона — менять
только осознанно.

## 13. Фоновое и наблюдаемость

- Фоновой очереди и отдельного воркера **нет**: всё живёт внутри процесса
  (фоновые промисы, `after()`), поэтому рестарт/деплой обрывает исполнение.
- Внешний cron — GitHub Actions: `night-shift` (задачи), `watchdog` (суточный дайджест),
  `watchdog-incidents` (инциденты), `analytics-retention`, `keep-alive`.
- Watchdog: просроченные задачи, застоявшаяся очередь, ошибки LLM-провайдеров →
  Telegram с идемпотентностью по `admin_actions`.
- Аудит действий — `admin_actions`; телеметрия агентов — `agent_trace_events`;
  просмотры — `site_analytics`; `/api/health` — healthcheck.

## 14. Ключевые ограничения (не ломать)

1. **Контракт `/api/widget/*` заморожен**: старый виджет живёт в браузерах клиентов.
   Только аддитивные поля.
2. **CORS на всех `/api/widget/*`** — иначе виджет молча не работает на чужом домене.
3. **Проверка домена до базы знаний** — иначе база утекает на чужой сайт.
4. **HITL-инвариант:** внешние действия агентов — только через `action_queue`.
5. **Миграция сначала, код потом**; применённую миграцию не редактируют; агент не
   применяет DDL к проду.
6. **Деньги — `orders` + `entitlements`**, других книг денег нет (старые удалены в 105).
7. **Цена приходит из каталога**, не от клиента.
8. **`runtime = 'nodejs'`** там, где файлы/крипта/Playwright.
9. **Supabase — только `service_role`**, RLS deny-all по умолчанию.
10. **Документация собирается на сборке**: правка `docs/` видна только после rebuild.

## 15. Связанные документы

- Детальные справочники (сверять с кодом): [DATA_MODEL.md](DATA_MODEL.md),
  [API_REFERENCE.md](API_REFERENCE.md)
- Процесс и правила: [../ENGINEERING_RULES.md](../ENGINEERING_RULES.md),
  [../03-development/SETUP.md](../03-development/SETUP.md),
  [../03-development/DEPLOYMENT.md](../03-development/DEPLOYMENT.md)
- Задачи и агенты (историческое): [../03-development/AGENTS.md](../03-development/AGENTS.md)
- Спецификация консьержа: [../01-product/AI_AGENT_SPEC.md](../01-product/AI_AGENT_SPEC.md)
