# 02 · Админка, кабинет клиента и три контура авторизации

Ревизия: HEAD `404d786`, только чтение кода. Формат `file:line`. Всё, что не удалось
подтвердить кодом, помечено **(?)** и собрано в §9.

---

## 0. TL;DR (для архитектора)

1. **Четыре независимых контура авторизации**, без общего слоя и без SSO:
   `admin` (HMAC-cookie), `account` (Bearer в localStorage), `partner` (opaque-cookie),
   `cron` (shared secret в заголовке). Кода, который связывает их, нет.
2. **Middleware нет.** `proxy.ts` — это Next-16 `proxy` (преемник `middleware`,
   `proxy.ts:20-23`), но он **ничего не авторизует**: ставит реферальную cookie,
   редиректит `/ru/agents` и пропускает RSC-запросы (`proxy.ts:58-73`).
3. **Страницы /admin и /dashboard не защищены сервером.** `/admin/**` — статический
   каркас с клиентским `AdminGate`; HTML отдаётся любому (проверено: `out/admin/index.html`,
   29 060 байт, внутри только «Проверяем доступ к админке…» + JSON-LD; ни одного аккаунта).
   Реальная защита — только на уровне `/api/admin/**`.
4. **Supabase — основной стор**, файловый fallback почти везде. Без fallback:
   `blog_posts` (503 при отсутствии Supabase, `app/api/admin/blog/route.ts:53-60,85-88`)
   и `education_feedback` (`app/api/admin/education/feedback/route.ts:57-69`).
5. **Сессии клиента бессрочные**: `account_sessions` не имеет `expires_at`
   (`supabase/migrations/003_admin_core.sql:38-42`), `accountByToken` не проверяет возраст
   (`lib/accounts/server.ts:699-722`). Админ — 12 ч, партнёр — 30 дней с серверной проверкой.
6. **Заявки (`leads`) в UI не показываются вовсе** — только счётчики: `countNewLeads(24)`
   (`lib/admin/overview.ts:66`) и `listLeads(10_000)` для KPI (`lib/admin/metrics.ts:361`).
   Вкладка «Лиды» кабинета клиента — мок (`components/dashboard/leads-table.tsx:5`).
7. **Пароли**: админ — plaintext в env (без хеша, HMAC-ключ из пароля); клиент — scrypt+соль;
   партнёр — scrypt `<salt>:<hash>`.
8. Операционный риск: `scripts/build-static.mjs:36,81,120` переносит `app/api/{widget,account,
   admin,analytics,dashboard,partners,affiliate,payments,cron}` в `app/api/_skip_static_export`
   и возвращает в `finally`; при жёстком kill роуты остаются «пропавшими»
   (наблюдалось в этой сессии: 38 записей `D` в `git status`).

---

## 1. `app/admin/**` — разделы и источники данных

### 1.1 Каркас и защита

| Что | Где | Факт |
|---|---|---|
| Метаданные всего раздела | `app/admin/layout.tsx:20-27` | `robots: {index:false, follow:false, nocache:true}` + `LanguageProvider` на весь раздел |
| Защищённая часть | `app/admin/(panel)/layout.tsx:12-14` | оборачивает детей в `AdminGate` (клиентский) |
| Публичный вход | `app/admin/login/page.tsx:6-9` | публичная страница, данных в HTML нет |
| Сама проверка | `components/admin/admin-gate.tsx:32-69` | `POST /api/admin/session`; при `authenticated:false` → `/admin/login?next=…` |
| Один SPA на все вкладки | `components/admin/admin-dashboard.tsx:77-87`, `100-124` | вкладки: overview, leads, clients, partners, analytics, tasks, agents, blog, education |
| Server-обёртка | `components/admin/admin-dashboard-server.tsx:16-20` | для `/admin/education` тянет markdown на этапе сборки, остальным не отдаёт |

Следствие: `GET /admin` без cookie возвращает **200 и HTML каркаса**; никакого
`redirect()` в server component нет. Данные админки появляются только после
`POST /api/admin/overview` с валидной `admin_token`.

### 1.2 Разделы (URL → данные → API)

| URL | Page | Компонент(ы) | Источник данных | API |
|---|---|---|---|---|
| `/admin` | `(panel)/page.tsx:14` | `OverviewPanel` | `accounts`, `leads`(счётчик), `parser_findings`, HITL-сессии | `POST /api/admin/overview` |
| `/admin/leads` | `(panel)/leads/page.tsx:18` | `LeadParser` + `ClientsPanel` (`admin-dashboard.tsx:352,364`) | `parser_findings` (`data/found-chats.json` fallback) + `accounts` | `POST /api/parser`, `POST /api/admin/overview` |
| `/admin/agents` | `(panel)/agents/page.tsx:18` | `AgentsPanel` | `agents`, `tasks`, `task_runs` (`data/agents*.json` fallback) | `GET /api/admin/agents` |
| `/admin/analytics` | `(panel)/analytics/page.tsx:19` | `AnalyticsPanel` | `accounts`, `account_chat_logs`, `leads`, `parser_findings`, `admin_actions`, `widget_events` | `POST /api/admin/metrics` |
| `/admin/blog` | `(panel)/blog/page.tsx:18` | `BlogPanel` | `blog_posts` **только Supabase** | `GET/POST /api/admin/blog`, `POST …/generate`, `POST …/suggest-topics` |
| `/admin/education` | `(panel)/education/page.tsx:26` (`dynamic='force-static'`) | `EducationPanel` | `content/education/*.mdx` (build-time, `lib/education.ts`); оценки — `education_feedback` (Supabase) | `POST /api/admin/education/feedback` |
| `/admin/tasks` | `(panel)/tasks/page.tsx:18` | `TasksPanel` | `tasks`, `agents` (`data/agents-tasks.json` fallback) | `GET/POST /api/admin/tasks`, `PATCH/DELETE /api/admin/tasks/[id]`, `POST …/[id]/run`, `GET …/[id]/runs` |
| (вкладка «Клиенты», своего URL нет) | — | `ClientsPanel` | `accounts` + `account_chat_logs` (уникальные диалоги) | `POST /api/admin/overview`, `POST /api/admin/accounts/plan` |
| (вкладка «Партнёры», своего URL нет) | — | `PartnersPanel` | `partners`, `referrals`, `commissions`, `partner_clicks` | `POST /api/admin/partners`, `POST /api/admin/partners/payout` |

Клиентский слой API — `lib/admin/client.ts:22` (`publicPath('/api/admin')`), все вызовы
с `credentials: 'same-origin'` (`:79,:287`), т.е. cookie едет автоматически.

### 1.3 Файловые сторы (fallback)

| Модуль | Путь | Константа |
|---|---|---|
| Аккаунты/сессии/логи | `data/accounts.json` | `lib/accounts/server.ts:51` (`MONO_ACCOUNT_STORE`) |
| Лиды | `data/leads.json` | `lib/leads/server.ts:18` (`MONO_LEADS_STORE`) |
| Платежи | `data/payments.json` | `lib/admin/payments.ts:17` (`MONO_PAYMENTS_STORE`) |
| Audit | `data/admin-actions.json` | `lib/admin/audit.ts:15` (`MONO_ADMIN_ACTIONS_STORE`) |
| Партнёры | `data/partners.json` | `lib/partners/server.ts:45` (`MONO_PARTNERS_STORE`) |
| Агенты/задачи | `data/agents.json`, `data/agents-tasks.json`, `data/agents-task-runs.json` | `lib/agents/store.ts:27-29` |
| Находки парсера | `data/found-chats.json` | `lib/parser-findings.ts:17-18` (`MONO_FOUND_CHATS_STORE`) |

---

## 2. `app/api/admin/**` и `app/api/cron/**`

Все админские роуты: `runtime='nodejs'`, `dynamic='force-dynamic'`; ответы с
`cache-control: no-store`; CSRF-токенов нет — защита только `SameSite=Lax`
(`app/api/admin/login/route.ts:105-113`), т.е. кросс-сайтовый `<form>` cookie не пришлёт,
но `POST` c JSON и `Origin: *` от самого сайта проходит.

### 2.1 `/api/admin/**`

| Роут | Метод | Auth-хелпер (где) | Что пишет / делает |
|---|---|---|---|
| `/api/admin/login` | POST | публичный, `verifyAdminCredentials` (`lib/admin/auth.ts:59-66`) | ставит cookie `admin_token` (HMAC, 12 ч); rate-limit 10 ошибок/10 мин на IP **в Map процесса** (`route.ts:33-62`) |
| `/api/admin/logout` | POST | — | стирает cookie (`maxAge:0`) |
| `/api/admin/session` | POST | `adminRequestLogin` (не 401, а `authenticated:false`) | ничего не пишет; для AdminGate (`route.ts:16-27`) |
| `/api/admin/overview` | POST | `isAdminRequest` (`route.ts:18`) | read-only срез (`buildAdminOverview`) |
| `/api/admin/metrics` | POST | `isAdminRequest` | read-only агрегаты (`buildAdminMetrics`) |
| `/api/admin/agents` | GET | `isAdminRequest` | read-only: агенты + агрегаты прогонов (`route.ts:11-41`) |
| `/api/admin/tasks` | GET/POST | `isAdminRequest` (`route.ts:14,28`) | создаёт `tasks` (`createdBy:'admin'`), считает `nextRunAt` |
| `/api/admin/tasks/[id]` | PATCH/DELETE | `isAdminRequest` (`route.ts:16,70`) | правит/удаляет задачу и её прогоны |
| `/api/admin/tasks/[id]/run` | POST | `isAdminRequest` | `runTask(id,'manual')`, LLM, `maxDuration=120` |
| `/api/admin/tasks/[id]/runs` | GET | `isAdminRequest` | read-only история прогонов |
| `/api/admin/accounts/plan` | POST | `adminRequestLogin` → `actor` (`route.ts:44-47`) | `updateAccountPlan` → `createPayment` (`payments`) → `logAdminAction('plan_activated')` → `createCommissionForPayment` → Telegram; при ошибке платежа план откатывается (`:86-96`) |
| `/api/admin/partners` | POST | `isAdminRequest` | read-only срез партнёров |
| `/api/admin/partners/payout` | POST | `isAdminRequest` + `actor` (`:25-28`) | `markPartnerPaid` (все `unpaid` → `paid`) + `logAdminAction('partner_paid')` |
| `/api/admin/blog` | GET/POST | `adminRequestLogin` (`route.ts:63,143`) | upsert `blog_posts` + `revalidatePath('/blog','/blog/[slug]')` (`:135-137`); ошибка миграции 011 → 409 с подсказкой (`:116-124`) |
| `/api/admin/blog/generate` | POST | `adminRequestLogin` | только текст (`draftBlogPost`), в БД не пишет |
| `/api/admin/blog/suggest-topics` | POST | `adminRequestLogin` | только 5 тем; `niche`/`lang` — enum'ы (`:22-25`) |
| `/api/admin/education/feedback` | POST | `isAdminRequest` (`:31-33`) | insert `education_feedback` через **другой** helper `utils/supabase/client.createServiceClient` (`:57-77`), `created_by = login` |
| `/api/parser` (не под `/admin`, но админский) | POST | `adminRequestLogin` (`:49-52`) + `checkRateLimit` 30/10 мин на IP (`:34-35,54-57`) | `scanUrls` → `saveFoundChats` (parser_findings) + `logSystemEvent('parser_scan')` (`:102-113`) |

Замечания:
- `isAdminRequest` = «есть валидная cookie», без ролей/скоупов (`lib/admin/auth.ts:138-140`).
- Два способа писать в Supabase: `lib/store/supabase.serviceClient()` (большинство) и
  `utils/supabase/client.createServiceClient()` (blog, education) — дублирование слоя.
- `accounts/plan` принимает `method: bank_transfer|cash|card|other` (`route.ts:31`), хотя
  `PaymentMethod` включает `crypto` (`lib/admin/types.ts:76`); крипта пишется другим путём
  (`lib/payments/activate.ts`), т.е. из модалки крипто-платёж отметить нельзя.

### 2.2 `/api/cron/**` — защита и триггеры

| Роут | Методы | Защита | Что делает |
|---|---|---|---|
| `/api/cron/tasks` | POST | заголовок `x-cron-secret` == `CRON_SECRET`; `sha256`+`timingSafeEqual`; **fail-closed**: без env → 503, неверный секрет → 403 (`route.ts:27-39`) | `runDueTasks(now)` — последовательный запуск задач, `maxDuration=120` |
| `/api/cron/payments-reconcile` | GET и POST (один `handle`, `:171-177`) | тот же секрет/fail-closed (`:55-67`) | счета `open` старше 10 мин (`MIN_AGE_MS`, `:33-37`, батч 25) → BlockBee `/info` → `activatePlan` / `closeIntent`; сводка scan/activated/duplicates/underpaid/expired/pending |

Триггеры:
- `tasks`: GitHub Actions `night-shift.yml` — `cron: '*/15 * * * *'` (`:13-14`), вызов
  `curl -fsS -X POST …/api/cron/tasks/ -H "x-cron-secret: …"` (`:33-34`).
- `payments-reconcile`: описан в `docs/BLOCKBEE_PAYMENTS.md:147-150` как «внешний cron
  (GitHub Actions либо Render)»; **workflow, который его дёргает, в репозитории не найден**
  (grep по `payments-reconcile`: только docs, route, tests) — фактический триггер **(?)**.
- Рядом живёт `keep-alive.yml` (`*/10 * * * *`, `:18-22`) — пингует `/` и
  `/api/widget/metrics/daily/`, к auth не относится.

---

## 3. `lib/admin/*`

### 3.1 `auth.ts` — сессия администратора

- Формат: `<base64url(JSON)>>.<base64url(HMAC-SHA256)>` — **не JWT** (нет header/alg/kid),
  `createAdminToken` `:96-104`, проверка `:110-130`.
- Payload: `{ sub: <ADMIN_LOGIN>, iat, exp }` (`:24-31`), пароля внутри нет.
- Ключ подписи: `` `${ADMIN_LOGIN}::${ADMIN_PASSWORD}::mono-admin-cookie-v1` `` (`:68-70`) —
  **смена пароля инвалидирует все сессии**; отозвать отдельный токен нельзя.
- Cookie: `admin_token`, `httpOnly`, `sameSite=lax`, `secure` при https, `path=/`,
  `maxAge` = `ADMIN_SESSION_TTL_SECONDS` = 12 ч (`lib/admin/auth.ts:19-22`;
  `app/api/admin/login/route.ts:102-113`).
- Креды: `ADMIN_LOGIN`/`ADMIN_PASSWORD` из env, без хеша (`:33-39`); сравнение через
  SHA-256 + `timingSafeEqual`, оба поля всегда (`:52-66`).
- Проверка: **на каждом роуте** (`adminRequestLogin`/`isAdminRequest`), в proxy и в
  server components — нет.

### 3.2 `audit.ts` — журнал действий

| Функция | Куда пишет | Когда |
|---|---|---|
| `logAdminAction` `:143-165` | `admin_actions` (Supabase) **или** `data/admin-actions.json` | действия админа и агентов |
| `logSystemEvent` `:75-92` | **только** `admin_actions`, файл не трогает (осознанно, `:66-74`) | LLM-запросы/ошибки, HITL, парсер |
| `listAdminActions` `:95-141` | чтение Supabase → fallback файл | метрики, обзор |
| `appendFileAction` `:46-64` | JSON-массив, `slice(-5000)`, temp+rename | fallback |

Вызывающие: `lib/widget-agent.ts:1630,1648`, `app/api/widget/chat/route.ts:410`,
`app/api/parser/route.ts:102`, `lib/payments/activate.ts:125`,
`lib/agents/runner.ts:82,104`, `app/api/admin/accounts/plan/route.ts:98`,
`app/api/admin/partners/payout/route.ts:49`.

Наблюдение: файловый append — read-modify-write **без очереди** (`audit.ts:46-64`), в отличие
от `lib/accounts/server.ts:109-119` (`writeQueue`) → при конкурентных записях возможна потеря
строк журнала (журнал не блокирует бизнес-действие, `:161-164`).

### 3.3 `metrics.ts` — из чего считаются MRR/воронка/HITL/LLM

Окно: 30 дней, TZ `Asia/Tbilisi` (`:33-37`), предыдущее окно для delta (`:352-353`).
Источники (`:357-365`):

| Блок | Источник |
|---|---|
| Аккаунты | `listAccountsForAdmin()` → `accounts` (+ `account_chat_logs` для `dialogsUsed`) |
| Журнал диалогов | `listAccountLogsForAnalytics(since)` → `account_chat_logs(client_id,dialog_id,created_at)` |
| Заявки | `listLeads(10_000)` → `leads` |
| Парсер | `listParserFindings()` → `parser_findings` |
| Действия/ошибки/HITL/LLM | `listAdminActions(5000)` → `admin_actions` |
| Виджет-события | `listWidgetEventsSince()` → `widget_events`; иначе файловый `widgetStats()` |
| HITL «сейчас ждут» | `listWaitingSessions()` — in-memory/файловый стор виджет-сессий |

Формулы (проверено):
- **MRR** = `Σ planPrice(account.plan)` по всем аккаунтам (`:377`), цены из
  `ADMIN_PAID_PLANS`: start 49 / growth 99 / enterprise 199 (`lib/admin/types.ts:79-83`,
  `metrics.ts:39-44`). Предыдущее значение — `snapshotAt(accounts, planActions, monthStart)` (`:161-182,378`).
- **Воронка** (`:182-208`): Регистрация (все аккаунты) → Загрузка базы знаний
  (`knowledgeLoaded`) → Первый диалог (`dialogsUsed > 0`) → Оплата (`plan !== 'free'`);
  `sharePct` от регистраций, `lossPct` от предыдущего шага.
- **Планы** (`:210-215`): count × цена.
- **HITL** (`:342`): число `admin_actions` с `action='hitl_escalation'` в окне; `waitingNow` —
  текущая очередь (`:367-374`).
- **LLM** (`:291-346`): `llmRequests` = count `action='llm_request'`; токены — из
  `details.promptTokens/completionTokens/totalTokens`; `fallbacks` — `details.fallback===true`;
  `errors` — `llm_error|api_error|parser_error`; `recentErrors` — 8 последних.
- **Виджет** (`:398-433`): при наличии `widget_events` — open/message/booking(started|completed)
  и конверсии; иначе файловый счётчик + warning.
- Диалоги считаются по **первому** появлению `dialog_id` (`firstSeenDialogs`, `:116-131`).
- Деградации не скрываются: `warnings[]` (`:430-445`) уезжает в ответ.

### 3.4 `overview.ts`

`buildAdminOverview()` (`:61-86`): параллельно `listAccountsForAdmin`, `listParserFindings`,
`storageMode`, `countNewLeads(24)`; HITL — `listWaitingSessions()`. `stats` (`:24-59`):
`totalAccounts/paidAccounts/trialAccounts/limitAccounts/disabledWidgets/dialogsUsed/
foundWidgets/newAccounts24h/waitingManagers/newLeads24h/byPlan`. Статус строки аккаунта:
`disabled` > `active` (платный) > `limit` (free и `dialogsUsed ≥ FREE_DIALOGS`) > `trial`
(`lib/accounts/server.ts:169-198`).

### 3.5 `payments.ts`

`createPayment` (`:56-109`) → `payments` (Supabase) либо `data/payments.json` (очередь
`writeQueue`, `slice(-5000)`). `findPaymentByNote` (`:119-143`) — идемпотентность по `note`
(для крипты `note` = id счёта провайдера). Таблица `payments`: `account_id, plan, amount,
currency, paid_at, method, note, created_by` (`supabase/migrations/003_admin_core.sql:99-110`).

### 3.6 `lib/rate-limit.ts`

- Общий лимит: RPC `consume_rate_limit` через service_role (`:62-108`), таймаут 1.5 с,
  cooldown 60 с при ошибке (`:44-46`).
- Fallback: `Map` процесса, `MAX_BUCKETS=5000` (`:36-42,114-144`).
- Публичный API: `checkRateLimit(key, {windowMs,max})` (`:153-159`).
- Используется: `/api/parser` (30/10 мин), `/api/partners/login` (20/10 мин),
  `/api/partners/register` (10/час), `/api/affiliate/click` (60/мин).
- **Админский login лимитируется отдельно и локально** (`app/api/admin/login/route.ts:33-62`) —
  на нескольких инстансах Render лимит умножается.

---

## 4. Кабинет клиента

### 4.1 Страницы и вкладки

| URL | Файл | Состав |
|---|---|---|
| `/dashboard` | `app/dashboard/page.tsx:22-28` | `LanguageProvider > AuthGate > DashboardShell` |
| `/dashboard/integrations` | `app/dashboard/integrations/page.tsx:25-31` | то же + `initialTab="integrations"` |
| `/login`, `/register` | `app/login/page.tsx:12-19`, `app/register/page.tsx` | `components/auth/auth-screen.tsx` (клиентская форма) |

`AuthGate` — клиентский: `currentSnapshot()` из `lib/accounts/browser.ts`, нет аккаунта →
`/login?next=/dashboard` (`components/dashboard/auth-gate.tsx:28-54`). Серверной проверки нет
(осознанно, `:6-12`).

Вкладки (`components/dashboard/dashboard-shell.tsx:41-48`) и их реальность:

| Вкладка | Данные | Источник |
|---|---|---|
| overview | аккаунт + usage | `AuthSnapshot` (из `/api/account/me`) |
| knowledge | реальные | `saveAccount({knowledge})` → `PATCH /api/account/me` (`knowledge-panel.tsx:85`) |
| dialogs | **мок** | `lib/dashboard-mock` (`dialogs-panel.tsx:5-14,120`) |
| leads | **мок** | `LEADS/STATS/CLIENT` (`leads-table.tsx:5`) |
| integrations | реальные 2 + 4 заглушки | `POST /api/account/integrations` (`integrations-panel.tsx:109`) |
| settings | реальные | `saveAccount`, `regenerateApiKey`, `signOut` (`settings-panel.tsx:10`) |

Оплата: `POST /api/payments/blockbee/create`, затем опрос `GET /api/account/me`
(`components/dashboard/crypto-checkout.tsx:87,154`).

### 4.2 `app/api/account/**`

| Роут | Метод | Auth | Пишет |
|---|---|---|---|
| `/api/account/register` | POST | публичный; zod `email/password≥8/clinicName/ref` | `accounts` + `account_sessions`; партнёрская связка `createReferralForAccount`; одноразовая очистка `mono_ref` (`route.ts:49-78`) |
| `/api/account/login` | POST | публичный; **без rate-limit** | новую строку `account_sessions`; демо-аккаунт создаётся на лету при верном пароле (`lib/accounts/server.ts:656-696`) |
| `/api/account/logout` | POST | Bearer | удаляет сессию |
| `/api/account/me` | GET/PATCH | `Authorization: Bearer` (`route.ts:23-27,70-83`) | PATCH: `accounts` (clinicName, domain, knowledge≤200k, widgetEnabled, webhookUrl, icsUrl, widget appearance) |
| `/api/account/key` | POST | Bearer | `accounts.api_key` (ротация целиком) |
| `/api/account/integrations` | POST | Bearer | ничего: `webhook-test` (POST на сохранённый URL) и `ics-check` (чтение ICS); URL берётся из аккаунта, а не из тела — защита от SSRF (`route.ts:18-20`) |
| `/api/dashboard/knowledge` | POST | **admin ИЛИ владелец** (`:59-63`) | `knowledge_base.content` по `client_id = account.id`; чужой `client_id` → 403 (`:89-100`); текст прогоняется `scanUserInput` с логированием, но без блокировки (`:108-115`) |

Замечание: `/api/dashboard/knowledge` пишет в **legacy** `knowledge_base`, тогда как UI кабинета
пишет в `accounts.knowledge` (`PATCH /api/account/me`). Grep по `components/dashboard` не находит
вызовов `/api/dashboard/knowledge` → два источника базы знаний, UI пользуется `accounts.knowledge` **(?)**.

### 4.3 `lib/accounts/server.ts` — хранение, пароли, сессии, лимит

- Стор: `accounts` + `account_sessions` + `account_chat_logs` (Supabase, service_role) /
  `data/accounts.json` (`:40-51`, схема `supabase/migrations/003_admin_core.sql:16-61`).
- Пароль: `scryptSync(password, salt, 64)` hex, соль 16 байт hex (`:125-134,609`);
  сравнение `timingSafeEqual`; `publicAccount` вырезает `passwordHash/passwordSalt` (`:141-154`).
- Сессия: `randomBytes(32).toString('hex')` (`:136-138`), хранится в `account_sessions`
  (`token PK, account_id, created_at`) / `store.sessions`; **TTL нет**, проверки возраста нет
  (`:699-722`); выход удаляет строку (`:724-736`).
- Токен на клиенте: `localStorage['mono.auth.token.v1']` + кэш аккаунта/режима
  (`lib/accounts/browser.ts:50-56`), передаётся `Authorization: Bearer` — XSS-читаем.
- Лимит: `FREE_DIALOGS = FREE_TRIAL_MESSAGES = 200` (`lib/accounts/types.ts:18`,
  `data/agent-packages.ts:58,105`); расход = число **уникальных** `dialogId`
  (`types.ts:177-203`), у платного тарифа `limit=Infinity` (`:186-203`); фактический расход —
  `usageFor()` (`lib/accounts/server.ts:883-885`).
- Демо-режим: `ensureDemoAccount`/`loginAccount` создают демо-аккаунт по фиксированным
  `DEMO_EMAIL/DEMO_PASSWORD` (`lib/accounts/demo.ts`), логи не более 500 на клиента (`:54,999-1016`).
- Mock-режим (GitHub Pages): аккаунты/сессии в localStorage
  (`mono.auth.mock-accounts.v1`, `mono.auth.mock-logs.v1`), хеш — учебный (`browser.ts:144-147`).

### 4.4 Интеграции кабинета

Реальные: **исходящий webhook** заявок (`account.webhookUrl`, `lib/integrations/webhook.ts`) и
**ICS-календарь** занятости (`account.icsUrl`, `lib/integrations/calendar.ts`).
Заглушки «по запросу»: Bitrix24, amoCRM, WhatsApp Business, 1С
(`components/dashboard/integrations-panel.tsx:40-45`).

---

## 5. Партнёрский контур (кратко)

- Страницы: `/partners` (лендинг + форма регистрации, `app/partners/page.tsx`, 390 строк),
  `/partners/login` (`:23-56`, shell + клиентская форма), `/partners/dashboard` (серверная
  оболочка + клиентская панель, данные из `/api/partners/me`).
- API: `POST /api/partners/register` (rate-limit 10/час на IP), `POST /api/partners/login`
  (20/10 мин), `POST /api/partners/logout`, `GET /api/partners/me`.
- Cookie: `mono_partner`, `httpOnly`, `sameSite=lax`, `path=/`, 30 дней
  (`lib/partners/types.ts:10-13`, `lib/partners/auth.ts:46-60`).
- Токен — **opaque** `randomBytes(32)` hex (`server.ts:188`), серверная сессия
  `partner_sessions(token PK, partner_id, created_at)` (`supabase/migrations/006_affiliate.sql:39-46`)
  или `data/partners.json`; TTL проверяется на чтении: `now - created_at > 30d` → сессия
  удаляется (`server.ts:613-655`).
- Пароль: scrypt, хранится строкой `<salt>:<hash>` (`server.ts:168-185`).
- Таблицы: `partners`, `partner_sessions`, `referrals`, `commissions`, `partner_clicks`
  (миграция 006). Начисление — 20 % (`lib/affiliate.ts:29`), комиссия создаётся при активации
  тарифа (`app/api/admin/accounts/plan/route.ts:119-132`), выплата — из админки
  (`lib/partners/server.ts:1089+`).
- Реферал: `proxy.ts` ставит `mono_ref` на 30 дней (`:35-50`), при регистрации клиента
  создаётся связка (`app/api/account/register/route.ts:54-78`), клики — `POST /api/affiliate/click`.

---

## 6. Сравнение трёх контуров авторизации

| | admin | account (кабинет клиента) | partner |
|---|---|---|---|
| Транспорт | HttpOnly cookie `admin_token` | `Authorization: Bearer <hex>` из localStorage | HttpOnly cookie `mono_partner` |
| Есть ли cookie | да | нет | да |
| TTL | 12 ч (`lib/admin/auth.ts:22`), `maxAge` + `exp` в токене | **нет** (строка живёт до logout) | 30 дней, проверяется на сервере (`lib/partners/server.ts:616-651`) |
| Алгоритм | HMAC-SHA256 по `base64url(JSON{sub,iat,exp})`, ключ = `ADMIN_LOGIN::ADMIN_PASSWORD::mono-admin-cookie-v1` | opaque `randomBytes(32)` в `account_sessions` | opaque `randomBytes(32)` в `partner_sessions` |
| Хранение пароля | plaintext в env (`ADMIN_LOGIN/ADMIN_PASSWORD`) | scrypt + 16-байт соль (`lib/accounts/server.ts:125-134`) | scrypt `<salt>:<hash>` (`lib/partners/server.ts:168-185`) |
| Где проверяется | в каждом route handler: `isAdminRequest`/`adminRequestLogin` | в route handler: `accountByToken` по Bearer | в route handler: `requirePartnerSession` |
| Server component guard | нет (`AdminGate` — клиентский) | нет (`AuthGate` — клиентский) | нет (клиентская панель) |
| middleware | нет | нет | нет |
| CSRF | нет токена; `SameSite=Lax` | не применимо (Bearer руками) | нет токена; `SameSite=Lax` |
| Отзыв сессии | только сменой пароля | logout (удаление строки) | logout (удаление строки) + TTL |
| Rate-limit логина | Map процесса, 10/10 мин | **нет** | Supabase RPC, 20/10 мин |
| Статус HTML страниц | 200 всем, данных в HTML нет | 200 всем, данных в HTML нет | 200 всем, данных в HTML нет |

---

## 7. `proxy.ts` — это middleware или нет

- В Next 16 конвенция `middleware` переименована в `proxy`, экспорт — `function proxy`
  (`proxy.ts:20-21`); файл `middleware.ts` в проекте отсутствует (проверено).
- Что делает (`proxy.ts:58-73`): RSC-запросы (`_rsc`) пропускает без обработки; `/ru/agents*`
  → 301 на `/agents*`; на остальное навешивает реферальную cookie `mono_ref` (30 дней,
  HttpOnly, Lax, Secure в prod; `:35-50`).
- **Авторизации в нём нет вообще**: ни `admin_token`, ни `mono_partner`, ни Bearer не читаются.
- `matcher` исключает `_next/static`, `_next/image`, `favicon.svg` (`:75-78`).
- В статическом экспорте (`STATIC_EXPORT=true`, `next.config.mjs:58`) proxy не работает —
  поэтому `/admin` и `/dashboard` там открываются без всякой проверки, а API-роутов нет.

---

## 8. Риски и наблюдения (по коду)

1. **Единственная защита админки — API.** Любой может открыть HTML `/admin`; это осознанно
   (`components/admin/admin-dashboard.tsx:45-47`), но означает, что любая новая server-side
   выборка в admin-страницу сразу даст утечку.
2. **Нет централизованной проверки**: 20+ роутов, каждый обязан сам вызвать
   `isAdminRequest`/`adminRequestLogin`; забытый вызов = открытый админский эндпоинт.
   Компенсация — соглашение об именах `require*` (`lib/partners/auth.ts:15-16`,
   `app/api/dashboard/knowledge/route.ts:54-58`) для статических анализаторов.
3. **Сессии клиента бессрочны** и живут в localStorage → утечка через XSS = вечный доступ;
   отзыва нет.
4. **Админ-сессию нельзя отозвать** иначе как сменой пароля; logout стирает только cookie
   (`app/api/admin/logout/route.ts:8-10` — прямо это фиксирует).
5. **Rate-limit логина админа — в памяти процесса** (`app/api/admin/login/route.ts:33-62`),
   не разделяется между инстансами, в отличие от партнёрского (Supabase RPC).
6. **`/api/account/login` без rate-limit** — перебор пароля клиента ничем не ограничен
   (проверено: в `route.ts` нет `checkRateLimit`).
7. **Две базы знаний**: `accounts.knowledge` (UI) и `knowledge_base.content`
   (`/api/dashboard/knowledge`); какой из них читает виджет — отдельная проверка **(?)**.
8. **Файловый audit пишет без очереди** (`lib/admin/audit.ts:46-64`) → возможна потеря строк
   при параллельных запросах; сам журнал ограничен 5000 записей.
9. **Заявки не видны в UI** — только счётчики; вкладки «Диалоги»/«Лиды» кабинета — мок-данные.
10. **`/api/cron/payments-reconcile` без workflow** в репозитории — либо дёргается вручную,
    либо внешним сервисом; проверять в инфраструктуре **(?)**.
11. `scripts/build-static.mjs` перемещает `app/api/*`; прерывание сборки оставляет рабочее
    дерево без роутов (наблюдалось). Не сборка — не запускать без нужды.

---

## 9. Не проверено / требует уточнения

- Фактический триггер `/api/cron/payments-reconcile` (в репозитории только docs).
- Какой источник базы знаний читает виджет: `accounts.knowledge` или `knowledge_base.content`.
- Поведение `admin_token` при нескольких инстансах: подпись stateless, значит валидна везде,
  но локальный счётчик неудач — нет.
- Есть ли внешний мониторинг на 401/429 админских роутов (в коде только `console.warn`).
