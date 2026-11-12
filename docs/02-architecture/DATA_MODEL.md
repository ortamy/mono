# Модель данных

> **Частично устарело** (сверено 12.11.2026). Канон текущей архитектуры —
> [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md). Фактический состав таблиц
> смотрите в `supabase/migrations/` (122 миграции) и в каноне; при расхождении
> верьте коду.

## Общая картина

В проекте сосуществуют три слоя хранения:

1. **Supabase** — основной стор (`clients`, `knowledge_base`, `chat_logs`,
   `accounts`, `account_sessions`, `account_chat_logs`, `leads`, `payments`,
   `parser_findings`, `admin_actions`, `widget_events`, `landing_leads`,
   `marketplace_waitlist`, `partners`, `referrals`, `commissions`).
2. **JSON в репозитории** — пилотные клиенты (`content/clients/*.json`).
3. **Файлы на диске инстанса** — fallback для self-serve/HITL/метрик, если
   Supabase недоступен (`data/accounts.json`, `tmp-*`).

На Render диск **эфемерный**: файлы переживают перезапуск процесса, но не
переезд на другой инстанс. Для пилота это допустимо; для боевых отчётов нужна
база.

## Supabase: таблицы

### `clients`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `name` | text | Имя клиники в ответах и заявках |
| `domain` | text | Обязателен для боевого ключа; пусто — домен не проверяется |
| `api_key` | text | Публичный ключ из сниппета |
| `status` | text | `active`, иначе подписка неактивна |
| `subscription_ends_at` | timestamptz | Пусто = бессрочно |
| `created_at` | timestamptz | |

Системный клиент `00000000-0000-0000-0000-000000000000` (`api_key =
system_internal`) — владелец логов неизвестных ключей. Создаётся миграцией
`002_system_client.sql`; без него вставка в `chat_logs` падает.

### `knowledge_base`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `client_id` | UUID FK → `clients.id` | Один активный документ на клиента (`maybeSingle`) |
| `content` | text | Весь текст базы; уходит в системный промпт |
| `updated_at` | timestamptz | |

Векторных чанков нет. «RAG» = вставка `content` в промпт.

### `chat_logs`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `client_id` | UUID FK → `clients.id` | Nullable; неизвестные ключи пишутся на системного клиента |
| `role` | text | `user` или `assistant` |
| `message` | text | Текст реплики |
| `created_at` | timestamptz | |

Пишется в Supabase-ветке и в self-serve-журнал (`data/accounts.json`).
Само-серв считает лимит по уникальным `dialog_id`, но в таблице `chat_logs`
колонки `dialog_id` нет — там лимит не считается.

### `rate_limits`

| Колонка | Тип | Заметки |
|---|---|---|
| `bucket` | text PK | `chat:pair:api_key:ip`, `chat:ip:…`, `lead:…` |
| `window_start` | timestamptz | начало fixed window |
| `count` | integer | запросов в окне |

Пишется только через RPC `consume_rate_limit(bucket, window_seconds, max)`:
security definer, execute только у `service_role`. Возвращает `limited`,
`remaining`, `retry_after`, `reset_at`. Миграция `005_rate_limits.sql`.
Если RPC недоступна, `lib/rate-limit.ts` падает в память процесса.

### `landing_leads`

DDL: `supabase/landing_leads.sql`; миграция `source`:
`001_add_source.sql`.

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `name` | varchar(255) | |
| `phone` | varchar(50) | |
| `email` | varchar(255) | Может быть null |
| `telegram` | varchar(100) | |
| `turnover` | varchar(50) | Для виджета — `'widget'`, для `/voice` — `'voice'`, для high-ticket — `''` |
| `marketplaces` | jsonb | Для виджета — `[]` |
| `product` | text | Услуга/цель + дата: `"чистка · 2026-10-25"`; у `/voice` — клиника и тариф; у high-ticket — `"Внедрение под ключ"` (RU) / `"Turnkey implementation"` (EN) |
| `calculated_savings` | int | Только лендинг; у `/audit`, `/agents`, `/web`, `/voice`, `/demo`, high-ticket — NULL |
| `source` | text | `landing`, `audit`, `agents`, `web`, `developer`, `voice`, `high_ticket`, `high_ticket_en`, `widget` |
| `status` | varchar(50) | По умолчанию `new` |
| `account_id` | uuid | `021`; связь с `accounts`, FK нет |
| `client_name` | varchar(255) | `021`; имя клиента для админки |
| `service` | varchar(255) | `021`; услуга/цель виджетной заявки |
| `visit_date` | varchar(40) | `021`; дата/время визита текстом |
| `notes` | text | `021`; заметка администратора |
| `payload` | jsonb | `021`; consent/UTM, а с `023` — `reference`, `idempotency_key`, `dialog_id` |
| `created_at` | timestamptz | `now()`, защищён от подделки |

Индексы: `created_at desc`, `status`, `source`. RLS включён; сервер пишет
`service_role`, который RLS обходит. Anon-политик нет — таблица недоступна
снаружи.

Миграция `021` добавила админские поля (`account_id`, `client_name`, `service`,
`visit_date`, `notes`, `payload jsonb`). Миграция `023` добавила unique-индексы
по `payload->>'reference'` и `payload->>'idempotency_key'`: повторный confirm
Booking Canvas не создаёт второй лид, а короткий reference остаётся
единственным. `payload->>'dialog_id'` индексируется для поиска заявки по
диалогу.

### `marketplace_waitlist` (`061_marketplace_waitlist.sql`)

Лист ожидания Agent Marketplace (smoke test): форма `/marketplace` и
`/en/marketplace` собирает только email, поэтому заявка не пишется ни в
`landing_leads` (там обязательны `name`/`phone`), ни в
`newsletter_subscribers` (это воронка рассылки).

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `email` | text | not null, unique; ≤ 254 символа, роут приводит к нижнему регистру |
| `locale` | text | `ru` / `en`, по умолчанию `ru` |
| `source` | text | по умолчанию `marketplace_landing` |
| `created_at` | timestamptz | `now()` |

RLS включён без политик: читает и пишет только `service_role` через
`app/api/marketplace/waitlist`. Индекс — `created_at desc`. Страница закрыта
`robots: { index: false, follow: true }` до запуска каталога, в `app/sitemap.ts`
не входит.

### Промптбуки и файлы контекста (`050_promptbooks.sql`, `060_promptbook_files.sql`)

Библиотека статических системных промптов админки. Отдельная сущность, а не
`tasks`: у промптбука нет исполнителя, расписания и истории запусков. Второй
потолок — файлы контекста: документ, который читают агенты, но который не
должен занимать место инструкции.

#### `promptbooks`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `title` | text | Unique по `lower(title)` — дубль даёт 409, а не вторую карточку |
| `category` | text | Свободный текст без CHECK: новая категория не требует миграции |
| `content` | text | Системный промпт, ≤ 20 000 символов |
| `agent_slugs` | text[] (`060`) | Роли, которым доступны файлы карточки; пусто — только ручной запуск |
| `created_by` | text | `admin` или `seed` |
| `created_at`, `updated_at` | timestamptz | `updated_at` двигает триггер |

#### `promptbook_files` (`060`)

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `promptbook_id` | UUID FK → `promptbooks.id` | `on delete cascade` |
| `name` | text | Базовое имя без пути, ≤ 200; unique по `(promptbook_id, lower(name))` |
| `mime` | text | `text/plain`, `text/markdown`, `text/csv`, `application/json`, `application/yaml` |
| `size_bytes` | integer | Исходный файл, 1 … 4 194 304 (4 МБ) |
| `content` | text | Извлечённый текст, 1 … 300 000 символов |
| `chars` | integer generated | `char_length(content)`, stored: UI показывает длину без чтения текста |
| `created_by`, `created_at` | text / timestamptz | |

Пишутся только сервером с `service_role` (`/api/admin/promptbooks/[id]/files`),
RLS включён, гранты `anon`/`authenticated` отозваны. В промпт попадает не файл,
а выборка до 6 000 символов (`lib/promptbooks/context.ts`): текст обёрнут в
`wrapUntrusted`, поэтому документ остаётся данными, а не инструкцией. Пока
миграция не применена, список работает на `data/promptbook-files.json`, а
панель честно показывает режим «файл».

### Партнёрская программа (`006_affiliate.sql`)

#### `partners`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `name` | text | Имя партнёра из формы |
| `email` | text unique | Логин кабинета |
| `password_hash` | text | scrypt в формате `<salt>:<hash>` |
| `referral_code` | text unique | 8 символов `A-Z0-9`, без похожих букв |
| `balance` | numeric(10,2) | Кэш суммы к выплате; источник правды — `commissions` |
| `created_at` | timestamptz | |

#### `partner_sessions`

| Колонка | Тип | Заметки |
|---|---|---|
| `token` | text PK | 32 байта hex, HttpOnly-cookie `mono_partner` |
| `partner_id` | UUID FK → `partners.id` | `on delete cascade` |
| `created_at` | timestamptz | Срок жизни — 30 дней (проверяется приложением) |

#### `partner_clicks`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `partner_id` | UUID FK → `partners.id` | |
| `referral_code` | text | Код из ссылки |
| `path` | text | Путь перехода, ≤ 200 |
| `created_at` | timestamptz | Счётчик кликов, на деньги не влияет |

#### `referrals`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `partner_id` | UUID FK → `partners.id` | |
| `account_id` | UUID FK → `accounts.id` | **unique** — один клиент = один партнёр |
| `status` | text | `active` при регистрации; `pending` — резерв |
| `commission_rate` | numeric(5,2) | 20.00 по умолчанию; фиксируется на связке |
| `created_at` | timestamptz | |

#### `commissions`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | |
| `partner_id` | UUID FK → `partners.id` | |
| `referral_id` | UUID FK → `referrals.id` | |
| `amount` | numeric(10,2) | 20% от `payments.amount`, ≥ 0 |
| `status` | text | `unpaid` / `paid` |
| `created_at` | timestamptz | |

RLS включён на всех пяти таблицах, политик нет (доступ только `service_role`),
гранты `anon`/`authenticated` отозваны. Комиссия создаётся в
`app/api/admin/accounts/plan/route.ts` после записи платежа; выплата — в
`app/api/admin/partners/payout/route.ts`.

### Аналитика (`007_analytics.sql`)

#### `widget_events`

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `client_id` | UUID FK → `accounts.id` | Nullable: у пилотов нет строки в `accounts` |
| `event_type` | text | `open`, `message`, `booking` |
| `session_id` | text | `dialog_id` из виджета, ≤ 120 |
| `metadata` | jsonb | `event` (granular-имя), `stage: started \| completed`, `service`/`goal`, `block`, `action`, `reference` без PII |
| `created_at` | timestamptz | |

Пишется из `/api/analytics/track/` (новый `widget.js`) и
`/api/widget/metrics/` (закэшированные старые версии). Если таблицы нет,
аналитика падает в файловый `tmp-metrics/state.json` и честно пишет об этом в
`warnings`; чат и заявки не ломаются.

#### `site_analytics` (`059_site_analytics.sql`)

Собственный счётчик просмотров страниц сайта: внешние счётчики для вопроса
«сколько людей пришло и откуда» не нужны, а чужой скрипт — это лишняя нагрузка
и передача данных наружу.

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | bigint identity PK | Строки не адресуются по id |
| `path` | text | Путь без query и хвостового слэша, ≤ 200 |
| `referrer_host` | text | Хост реферера, `null` — прямой заход; ≤ 100 |
| `source` | text | `direct`, `google`, `yandex`, `telegram`, `linkedin`, `facebook`, `instagram`, `email`, `other` |
| `device_type` | text | `desktop`, `mobile`, `tablet` |
| `created_at` | timestamptz | |

Пишет только `proxy.ts` → `lib/site-analytics.ts` (service_role, INSERT уходит
в `event.waitUntil`, поэтому ответ не задерживается). Тот же фильтр отсекает
ботов, prefetch и RSC-навигации, `/admin`, `/docs`, кабинет и `/api`; визит
администратора с cookie `admin_token` не считается. `source` хранится готовым:
`referrer_host` не восстанавливает `utm_source`, потому что Telegram и LinkedIn
обрезают referer. Строка ~90 байт с индексом: 200 просмотров в день ≈ 0.8 МБ в
месяц, а строки старше 180 дней удаляет `POST /api/cron/analytics-retention/`
(`.github/workflows/analytics-retention.yml`). Пока миграции нет, `/admin/analytics`
показывает одну строку с номером миграции, а не нули.

#### `bookings` (`024_bookings.sql`)

| Колонка | Тип | Заметки |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `account_id` | UUID | NULL у пилотов |
| `owner_key` | text | `account:<id>` или `pilot:<sha256(api_key)>`; ключ необратим |
| `client_name` | text | Название компании/клиники |
| `phone` | text | Телефон клиента |
| `service` | text | Услуга |
| `start_time` | timestamptz | UTC; Тбилиси = UTC+4 |
| `end_time` | timestamptz | `> start_time` |
| `status` | text | `confirmed` / `cancelled` |
| `created_at` | timestamptz | |

`bookings_active_slot_uidx` — unique по `(owner_key, start_time)` только для
`confirmed`: гонка двух подтверждений одного слота даёт `23505`, второй
посетитель получает 409 и свежий canvas. Локальный fallback —
`data/bookings.json`; ICS-экспорт — `data/bookings-ics/<id>.ics`.

#### `admin_actions` — системные события

Кроме действий администратора (`plan_activated`), туда пишутся
`logSystemEvent`:

| `action` | `details` | Кто пишет |
|---|---|---|
| `llm_request` | `provider`, `model`, `promptTokens`, `completionTokens`, `totalTokens`, `fallback` | `lib/widget-agent.ts` |
| `llm_error` | `provider`, `model`, `kind`, `status`, `message`, `channel`, `attempt` | `lib/widget-agent.ts`, `lib/llm/telemetry.ts` |
| `llm_fallback` | `from`, `to`, `fromModel`, `toModel`, `reason`, `attempt` | `lib/llm/telemetry.ts` |
| `llm_provider_recovered` | `provider`, `model`, `channel` | `lib/llm/telemetry.ts` |
| `hitl_escalation` | `client`, `reason`, `message` | `app/api/widget/chat/route.ts` |
| `parser_scan` | `sites`, `widgets`, `foundSites`, `saved`, `failed` | `app/api/parser/route.ts` |

Это источник для нижнего ряда `/admin/analytics`: HITL, фолбэки OpenRouter →
DeepSeek, токены и последние ошибки. Файловый audit-лог намеренно не пополняется
высокочастотными системными событиями.

### Связи

```text
clients 1 ──── 1 knowledge_base
clients 1 ──── * chat_logs
landing_leads — отдельно, связь только через api_key/имя (FK нет)
accounts 1 ──── 1 referrals * ──── 1 partners
accounts 1 ──── * widget_events (nullable)
referrals 1 ──── * commissions
partners 1 ──── * partner_sessions / partner_clicks
```

### `agents`, `tasks`, `task_runs`, `agent_runs` — задачи агентов

Миграции: `008_tasks_agents.sql` (таблицы), `015_education_sync.sql` (тип
`education-sync`), `025_csuite_agents.sql` (C-suite агенты и их задачи по
умолчанию), `026_agent_runs.sql` (отчёты из карточки агента). Нужны для
`/admin/tasks` и `/admin/agents`; без них разделы работают на файловом fallback
(`data/agents*.json`, `data/agent-runs.json`).

| Таблица | Колонки | Заметки |
|---|---|---|
| `agents` | `id`, `slug`, `name`, `description`, `status`, `created_at` | Сиды: `night-shift`, `seo-auditor`, `link-keeper`, `competitor-scout`, `knowledge-keeper`, `operator`, `ceo-strategist`, `cto-architect`, `sales-closer`, `qa-inspector`, `finance-controller` |
| `tasks` | `id`, `name`, `agent_id`, `type`, `schedule`, `enabled`, `config`, `last_run_id`, `next_run_at`, `created_by`, `created_at`, `updated_at` | `type`: `content-draft`, `seo-audit`, `link-check`, `competitor-research`, `education-sync`, `manual`; `schedule`: `manual`, `nightly`, `weekly` |
| `task_runs` | `id`, `task_id`, `agent_id`, `status`, `triggered_by`, `started_at`, `finished_at`, `summary`, `result_md`, `error`, `created_at` | Результат — markdown в `result_md` (≤ 200 КБ), файлы не используются |
| `agent_runs` | `id`, `agent_id`, `status`, `output_text`, `value_generated`, `error`, `created_at` | Отчёт модели из карточки; «ценность» — число строк с `value_generated = true` |

`last_run_id` без FK: `tasks` и `task_runs` ссылаются друг на друга, а
циклический FK усложняет идемпотентную миграцию. Целостность держит приложение.

## Файловые сторы

### `content/clients/*.json` — пилот

Тип `PilotClient` (`lib/pilot-clients.ts`):

```json
{
  "api_key": "sk_live_<slug>",
  "name": "Dental House",
  "domain": "dentalhouse.ge",
  "domains": ["localhost", "127.0.0.1"],
  "lang": "ka",
  "mode": "booking",
  "theme": { "primaryColor": "#0d9488", "bgColor": "#ffffff", "textColor": "#0f172a" },
  "avatarUrl": "/demo/logos/dental-house.svg",
  "welcomeMessage": "…",
  "quickReplies": ["ფასები", "ჩაწერა", "მისამართი"],
  "leadButton": { "label": "Оставить заявку", "goalLabel": "Цель", "goalPlaceholder": "…" },
  "greeting": "…",
  "knowledge": "…",
  "knowledge_ka": "…",
  "telegram_chat_id": "-100…",
  "demo": true
}
```

`demo: true` — публичный ключ: домен не проверяется, вместо ошибки при сбое
LLM показывается заглушка. Такой ключ не должен иметь доступ к реальным данным.

### `data/accounts.json` — self-serve

```json
{
  "accounts": [
    {
      "id": "uuid",
      "email": "clinic@example.com",
      "clinicName": "Dental House Tbilisi",
      "domain": "dentalhouse.ge",
      "apiKey": "sk_live_<32 base36>",
      "knowledge": "…",
      "plan": "free | start | growth | enterprise",
      "createdAt": "ISO",
      "onboarding": { "clinicName": true, "knowledge": true, "snippet": false },
      "widgetEnabled": true,
      "widget": { "theme": {}, "avatarUrl": "", "welcomeMessage": "", "quickReplies": [], "lang": "ru" }
    }
  ]
}
```

Пароли хранятся как `passwordHash` + `passwordSalt` (scrypt), не в открытом
виде. `ChatLogEntry` — `id`, `clientId`, `dialogId`, `role`, `message`,
`createdAt`; лимит 200 считается по уникальным `dialogId`.

### `data/agents*.json` — задачи агентов (fallback)

| Файл | Что |
|---|---|
| `data/agents.json` | Агенты; при первом чтении сидируются пять исполнителей |
| `data/agents-tasks.json` | Задачи (`Task`) |
| `data/agents-task-runs.json` | История запусков (`TaskRun`) |

Используются, пока `SUPABASE_URL`/`SUPABASE_SERVICE_KEY` не заданы или миграция
`008` не выполнена. На Render файлы эфемерны — это режим локальной разработки,
а не бэкап.

### `tmp-*` — эфемерные файлы

| Путь | Что | Проблема |
|---|---|---|
| `tmp-chat/sessions.json` | сессии HITL и сообщения менеджера | теряются при рестарте Render |
| `tmp-metrics/state.json` | open/message/lead по ключам | то же; сводка идемпотентна маркером |
| `tmp-metrics/summary-<date>.sent` | маркер отправки сводки | — |
| `tmp-demo-leads/leads.jsonl` | резерв заявок при недоступном Telegram | не git, но и не бэкап |

Все `tmp-*` в `.gitignore`. Телефон пациента — персональные данные: не
публиковать, не коммитить, чистить по запросу.

## Миграции и порядок применения

1. `supabase/landing_leads.sql` — полный DDL, выполнить один раз.
2. `000_legacy_tables.sql` — `clients`, `knowledge_base`, `chat_logs`.
   **Первым:** без него `002` не найдёт таблицу `clients`.
3. `001_add_source.sql` — колонка `source` + индекс. **До** деплоя кода,
   который пишет `source`, иначе insert падает (заявка уйдёт в Telegram, но не
   в БД).
4. `002_system_client.sql` — системный клиент для логов неизвестных ключей.
5. `003_admin_core.sql` — аккаунты, сессии, лиды, платежи, audit.
6. `004_security_rls.sql` — RLS, revoke для `anon`/`authenticated`, гранты
   `service_role`.
7. `005_rate_limits.sql` — `rate_limits` + RPC `consume_rate_limit` для общего
   лимита между инстансами.
8. `006_affiliate.sql` — партнёрская программа: `partners`, `partner_sessions`,
   `partner_clicks`, `referrals`, `commissions`. Без неё приложение работает на
   файловом fallback `data/partners.json`, а не падает.
9. `007_analytics.sql` — `widget_events` для конверсии виджета. Без неё
   `/admin/analytics` показывает файловый счётчик с пометкой «нужна миграция»,
   а остальные метрики (MRR, воронка, HITL, LLM, парсер) работают.
10. `008_tasks_agents.sql` — `agents`, `tasks`, `task_runs` для раздела
    `/admin/tasks`. Без неё задачи живут в `data/agents*.json` (локально), а на
    проде список будет пустым: файловая ФС Render не переживает деплой.

Правило: миграция сначала, код потом. `create table if not exists` на
существующей таблице не добавляет колонки — для этого нужен `ALTER`.

## Как добавить клиента

- **Пилот:** JSON в `content/clients/`, строка в `PILOT_CLIENTS`, деплой.
  Подробно — [onboarding-client.md](../onboarding-client.md).
- **Self-serve:** регистрация на `/register`; аккаунт в `data/accounts.json`.
  Домен и white-label правятся в кабинете.
- **Supabase:** строка в `clients`, строка в `knowledge_base`; ключ `api_key`.

## Что улучшить

- Перенести аккаунты, сессии и метрики в БД (или KV) вместо `tmp-*`.
- Добавить `dialog_id` в `chat_logs`, чтобы лимит считался и в Supabase-ветке.
- Хранить историю white-label-полей в `clients` (сейчас у Supabase-клиентов
  берутся дефолты).
- Ретеншен: удалять `tmp-demo-leads` и `chat_logs` по расписанию.

## Связанные документы

- [Карта системы](SYSTEM_MAP.md)
- [API](API_REFERENCE.md)
- [Онбординг клиента](../onboarding-client.md)
