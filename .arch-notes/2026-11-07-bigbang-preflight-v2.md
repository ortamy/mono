# Big Bang Pre-Flight v2 — Agent OS + AI-агент Маркетплейс

| | |
|---|---|
| **Статус** | план, код не меняется |
| **Дата** | 2026-11-07 |
| **Основание** | [`MANIFESTO.md`](../MANIFESTO.md), аудит [`bigbang-audit/`](bigbang-audit/), [`BIGBANG_REFACTORING_PLAN_2026-11-07.md`](BIGBANG_REFACTORING_PLAN_2026-11-07.md), ответы человека от 2026-11-07 |
| **Детализация** | [`bigbang-v2/01-db.md`](bigbang-v2/01-db.md) · [`bigbang-v2/02-storefront.md`](bigbang-v2/02-storefront.md) · [`bigbang-v2/03-seo.md`](bigbang-v2/03-seo.md) |
| **Автор** | Lead Systems Architect / PM / UX Architect |

> **UPDATE 2026-11-07 — No Clients = No Legacy.** Платящих клиентов нет: все данные старых книг — тесты и демо. Решение человека отменяет бэкфиллы, `grandfathering`, read-only окно и сохранение старых таблиц. Шаг 1 выполнен миграциями **105–108**: легаси DROP, `orders`/`subscriptions`/`entitlements` созданы пустыми, `os-base` — $29/30 дней, 1000 кредитов, unlimited seats, trial 7 дней, grace 3 дня, связки `draft` до Шага 7. Секции §2.3–2.9 (бэкфилл/cutover) и вопрос о `grandfathering` в §8.2 считать **историей**; актуальная схема — в `supabase/migrations/105–108`.

## 0. Решения человека и их архитектурные следствия

| # | Ответ | Что это меняет в системе |
|---|---|---|
| 1 | **Кабинет платный.** Agent OS — базовая подписка **$29/мес** | Появляется обязательный SKU-подписка. Кабинет больше не «бесплатный вход», а продукт. Нужны `subscriptions` + entitlement `os`. |
| 2 | **ОС обязательна.** ОС → кабинет → агенты внутри | Покупка агента без активной ОС запрещена на сервере, а не только в UI. Checkout агента проверяет `os`-entitlement (fail-closed). |
| 3 | **Чат-виджет → «AI-Консьерж»**, один агент каталога; старый биллинг сносим | 7 таблиц виджета не удаляются мгновенно: сначала `clients→accounts`, `knowledge_base→accounts.knowledge`, `chat_logs→account_chat_logs`. Биллинг виджета (`plans`, `addons`, `intelligence_purchases`, `aeo_checkout_sessions`) сливается в `orders` и удаляется. |
| 4 | **Static export не нужен.** 25 заглушек и `build:static` выпиливаем | Удаляются: `scripts/build-static.mjs`, ветка `STATIC_EXPORT` в `next.config.mjs`, meta-refresh заглушки, `output: 'export'`. GitHub Pages больше не цель. |
| 5 | **SEO-страницы трансформируем, не удаляем.** `/ai-search` — лид-магнит, `/pricing` — тарифы ОС, отраслевые — подборки SKU. Мёртвые заглушки → 301 на `/` | Редирект-карта ставится **до** удаления файлов; sitemap/robots/canonical обновляются в том же PR, что и редиректы; тесты-контракты правятся до удаления кода. |

**Правило порядка:** БД → API/доступ → кабинет → каталог и страницы SKU → SEO/навигация → удаление. UI идёт последним: продавать то, чего нет в гейте, нельзя (Манифест §2.5).

**Три шлюза, без которых дальше нельзя:**

- **G0 «Зелёная база»** — `typecheck`, `test`, `build` зелёные на `pre-bigbang`; дамп БД снят.
- **G1 «Доступ»** — ни один запуск агента не проходит без `os` + `product` entitlement; деньги сходятся (`orders` = `payments`).
- **G2 «Витрина»** — каталог, страница агента, связки и checkout работают на новых данных; ни одной «Купить» без работающего гейта.

### 0.1. Что этот Pre-Flight меняет против прошлого аудита

| Прошлый вывод | Проверка | Решение v2 |
|---|---|---|
| «4 мёртвые таблицы: `leads`, `marketplace_waitlist`, `education_feedback`, `parser_findings`» | `education_feedback` и `parser_findings` читаются/пишутся живым кодом админки | Мёртвая ровно одна — `leads`. `marketplace_waitlist` — орфан-роут. Полный снос четырёх: `leads` + `marketplace_waitlist` (P0), `intelligence_purchases` + `aeo_checkout_sessions` (P1, после MERGE). Внутренние таблицы студии не трогаем без удаления фич |
| «Переименовать `marketplace_orders` → `orders`» | Переименование связывает миграцию и код, откат невозможен | **Создать новые таблицы + бэкфилл + cutover**, старые — read-only до сверки (откат = переключить чтение) |
| «`/marketplace` — ядро, 301 запрещён» (`03-seo`) vs «301 на `/`» (`02-storefront`) | Главная становится полноценной витриной с тем же каталогом | **301 на `/` в волне C** с чек-листом и планом Б; окончательное подтверждение — вопрос 9 |
| «`/concierge` → 301 на карточку» | Новый агент должен сохранить freemium-вход | 301 только после паритета контента (демо, форма, FAQ); до этого 200 |
| «`/enterprise` → `/enterprise-os`» | В футере Custom Architecture — отдельный продукт | **Оставляем `/enterprise` 200**, чиним нарратив «трёх ОС», а не URL |
| «UI/витрина — первый шаг» | Продажа без гейта = деньги в никуда | Витрина — волна C, после денег и доступа |

---

## 1. Блок 0. Изоляция: как начать, не потеряв WIP

### 1.1. Фактическое состояние на 2026-11-07 02:49

| Факт | Значение | Следствие |
|---|---|---|
| Ветка | `main`, синхронна с `origin/main` (0 ahead / 0 behind) | База для ветки есть |
| Теги | **0** | `pre-bigbang` будет первым тегом |
| Незакоммиченное | `data/dev-mode-session.json` (runtime-состояние) + неотслеживаемый `.arch-notes/2026-11-07-bigbang-preflight.md` | Код WIP нет: последние агентские коммиты уже в `main` (`adeff622`, `66d1f422`). Риск не в диффе, а в **параллельном писателе** |
| Незамёрженные ветки | `backup/dashboard-split` (старый бэкап); `night-shift/auto`, `fix/funnel-seo-host` — на remote | В рефакторинг не тащим; проверить `git log main..<branch>` перед удалением |
| CI | `.github/workflows/ci.yml` — только `push/PR` в `main` | Ветка `bigbang` **не получит CI**, пока не добавить её в триггер |
| Night-shift | внешний cron-тик `/api/cron/tasks`, не коммитит | Писателей в git не добавляет, но может менять данные БД |
| Runtime-файлы в git | `data/dev-mode-session.json` отслеживается | При коммите «всё подряд» попадёт шум; в `bigbang` — расшить |

> **Поправка к прошлому аудиту.** «WIP от openhands» — это уже влитые коммиты в `main`, а не грязное дерево. Поэтому Шаг 0 — не «спасти дифф», а **зафиксировать точку** и **исключить второго писателя**.

### 1.2. Протокол Шага 0 (8 действий, ~40 минут)

```bash
# 1. Заморозить писателей: остановить openhands/cline/ночные сессии,
#    попросить человека не коммитить до тега. Проверить, что никто не пишет:
git status --porcelain=v1

# 2. Подтянуть remote и убедиться, что main — это правда:
git fetch --all --prune
git rev-list --left-right --count origin/main...main   # ожидаем 0 0

# 3. Снять снимок рабочего дерева ОДНИМ коммитом (включая отчёт аудита):
git add -A
git commit -m "chore(bigbang): snapshot working tree before refactor"

# 4. Поставить аннотированный тег-точку возврата и запушить её:
git tag -a pre-bigbang -m "green baseline before big bang: $(git rev-parse --short HEAD)"
git push origin main
git push origin pre-bigbang

# 5. Создать интеграционную ветку:
git switch -c bigbang
git push -u origin bigbang

# 6. Включить CI для ветки: в .github/workflows/ci.yml
#    on.push.branches: [main, bigbang]  и pull_request.branches: [main, bigbang]

# 7. Защитить main: запретить прямые push, требовать PR + зелёный CI.
#    (GitHub → Settings → Branches → main)

# 8. Зафиксировать базу в docs: SHA тега, версия миграций, результаты прогонов.
```

**Про `data/dev-mode-session.json`.** Это heartbeat демо-режима, а не код. В снимок он попадает один раз (чтобы ничего не потерять), но в `bigbang` его нужно **расшить**:

```bash
git rm --cached data/dev-mode-session.json
printf '\ndata/dev-mode-session.json\n' >> .gitignore
```

**Про untracked отчёт аудита.** `.arch-notes/2026-11-07-bigbang-preflight.md` — ценный документ, он входит в снимок. Дублирующий `reports/BIGBANG_REFACTORING_PLAN_2026-11-07.md` остаётся как есть до Шага 6 (сжатие доков).

### 1.3. Если у openhands всё-таки есть незакоммиченная работа

Порядок, который не теряет ни строки:

1. Дождаться окончания текущей записи (не убивать процесс в середине `write`).
2. Остановить агента и **запретить** новые коммиты в `main`.
3. Снять его дифф в патч **до** любых своих действий: `git diff > .arch-notes/openhands-wip.patch` + `git status --porcelain > .arch-notes/openhands-status.txt`.
4. Закоммитить снимок (п. 3 выше) и поставить тег.
5. Только после тега — `git switch -c bigbang`; патч при необходимости накатывается в `bigbang` (`git apply --3way`), а не в `main`.

**Правило:** `main` после тега `pre-bigbang` — **read-only**. Любой рефакторинг — только в `bigbang` и коротких PR-ветках от неё. Один писатель в единицу времени; при параллельной работе — разные каталоги (см. таблицу ниже).

### 1.4. Разделение записи по зонам (если пишут несколько агентов)

| Зона | Каталоги | Кто может писать |
|---|---|---|
| БД | `supabase/migrations/**` | один DB-агент, только через новую миграцию |
| API/доступ | `app/api/**`, `lib/marketplace/**`, `lib/payments/**` | API-агент |
| Кабинет | `app/dashboard/**`, `components/dashboard/**` | Cabinet-агент |
| Витрина | `app/page.tsx`, `app/marketplace/**`, `app/agents/**`, `app/bundles/**`, `components/marketplace/**` | Storefront-агент |
| SEO/навигация | `next.config.mjs`, `app/sitemap.ts`, `app/robots.ts`, `lib/header-nav.ts`, `components/site-footer.tsx` | SEO-агент |
| Документы | `docs/**`, `reports/**` | Lead, затем финальное ревью |

Пересечение зон — только через PR в `bigbang` с ревью Lead. Git не блокирует конфликт, поэтому дисциплина «один владелец каталога» обязательна.

### 1.5. Снимок БД (делается до первой миграции)

1. `applied_migrations` → максимум **104**; зафиксировать список в `docs/00-architecture/DB_BASELINE.md`.
2. Supabase Dashboard → Database → Backups (или `supabase db dump`), имя снимка: `pre-bigbang-2026-11-07`.
3. Экспортировать только данные, которые нельзя восстановить: `marketplace_products`, `marketplace_tiers`, `marketplace_bundle_items`, `marketplace_orders`, `account_installed_agents`, `accounts` (без секретов), `applied_migrations`.
4. Проверить, что дамп **восстанавливается** на пустой схеме (dry-run), иначе это не снимок, а файл.
5. Записать в тег-аннотацию: `db=104`, `snapshot=pre-bigbang-2026-11-07`.

### 1.6. Базовый прогон и критерий выхода

| Прогон | Команда | Критерий |
|---|---|---|
| Типы | `npm run typecheck` | 0 ошибок |
| Тесты | `npm test` | 100% pass (129 тестов) |
| Дизайн-гейт | `npm run check:design` | pass |
| Сборка | `npm run build` | успех, зафиксировать размер `.next` |
| БД | `select version from applied_migrations order by version desc limit 1` | `104` |

Результаты — в `reports/bigbang-v2/00-baseline.md` (создаётся на Шаге 0). Если baseline уже красный — **сначала чиним baseline**, потом рефакторим; иначе «зелёный тест» перестаёт быть сигналом.

### 1.7. Стратегия слияния и откат

- `bigbang` — интеграционная ветка, деплоится в **preview-окружение** Render (отдельный сервис), не в прод.
- `main` остаётся продом и не меняется до волны A.
- Три волны в `main` (каждая — PR из `bigbang` + тег):
  - **A. Деньги и доступ:** БД, orders/entitlements/subscriptions, гейт, checkout, удаление старого биллинга.
  - **B. Кабинет:** новый shell, 9 экранов, «Мои агенты», биллинг ОС.
  - **C. Витрина, SEO, удаление:** главная-магазин, `/agents/[slug]`, `/bundles/[slug]`, редиректы, футер, снос заглушек/static export.
- Откат волны — `git revert` мерж-коммита + восстановление дампа БД (для A). Для B/C — только revert кода, данные не трогаются.
- Финальный тег: `bigbang-v1` на merge-коммите волны C.

---

## 2. Блок 1. Канон БД: одна книга заказов, одна модель доступа

### 2.1. AS-IS: четыре книги заказов и две модели доступа

| Объект | Роль сегодня | Evidence |
|---|---|---|
| `marketplace_products` | SKU-каталог: `kind ∈ {agent, bundle, service}`, `status ∈ {draft, live, archived}`, `delivery_mode`, `copy jsonb` | `supabase/migrations/079_marketplace_catalog.sql:25-48`, `103:28-45` |
| `marketplace_tiers` | Тарифы SKU: `tier ∈ {standard, mindful, super-smart}`, `price_usd`, `term_days`, `limits jsonb` | `079:70-93` |
| `marketplace_orders` | Книга заказов агентов/связок: `requested → pending_payment → paid → granted` (+cancel/expire/refund), `note unique`, `open uidx`, `grant_expires_at`, `items_snapshot` | `080:61-123`, `103:49-53` |
| `account_installed_agents` | Доступ: одна строка на `(account_id, product_id)`, `status`, `expires_at`, `source`, `bundle_product_id` | `080:31-49`, `103:57-80` |
| `payment_intents` | Счёт BlockBee: провайдерский подобъект оплаты | `017_payment_intents.sql:14` |
| `payments` | Денежная книга (факт поступления) | `003_admin_core.sql:99` |
| `intelligence_purchases` | Легаси-книга аддона «уровень ума» | `072_intelligence_billing.sql` |
| `aeo_checkout_sessions` | Легаси-книга гостевого AEO-чекаута | `095_aeo_checkout.sql` |
| `usage_counters` + `usage_ledger` | Кредиты и идемпотентный журнал | `088_usage_credits.sql:41-98` |
| `accounts.plan`, `accounts.subscription_ends_at` | Легаси-поля тарифа виджета, не кабинет | `003`, `lib/widget-guard.ts:59-65` |
| `orders`, `subscriptions`, `entitlements` | **Не существуют** | grep по `supabase/migrations` |

Итог: **четыре книги заказов** (`marketplace_orders`, `payment_intents`, `intelligence_purchases`, `aeo_checkout_sessions`), **две модели доступа** (`account_installed_agents` и `accounts.plan`), **ноль подписок**. Гейт запуска (`gateMarketplaceRun`) уже fail-closed, но проверяет только продукт-доступ — про ОС он не знает.

### 2.2. Целевая модель (одна ось)

```
accounts ──1:N──< orders ──1:N──< payments
   │                 └──1:1── payment_intents (провайдерский счёт)
   ├──1:N──< subscriptions ──1:N──< entitlements
   └──1:N──< entitlements ──N:1── marketplace_products ──1:N──< marketplace_tiers
                                        └──1:N──< marketplace_bundle_items ──N:1── products
   usage_counters / usage_ledger ──N:1── accounts, products
```

**Три инварианта модели:**

1. `orders` — **единственная** книга заказов. Новый тип продажи = новый `kind`, а не новая таблица.
2. `entitlements` — **единственный** ответ на «что клиент видит и может запускать». Никаких `plan === 'growth'`, `intelligence_level` или `dashboard_tier` в UI.
3. `subscriptions` — единственный источник срока ОС; `entitlements.os` — его проекция, а не второй срок.

### 2.3. `orders` — одна книга заказов

**Решение: создать новый канон `orders` + бэкфилл, а не переименовывать `marketplace_orders`.** Причина — откат: старые четыре книги остаются нетронутыми до шага cutover, любая ошибка лечится переключением чтения обратно. Переименование связало бы миграцию и код в один необратимый шаг.

| Поле | Тип / правило | Комментарий |
|---|---|---|
| `id` | `uuid pk` | — |
| `account_id` | `uuid → accounts`, **nullable** | `NULL` только для гостевых услуг (`kind='service'`, аналог `aeo_checkout_sessions.account_id`) |
| `guest_email`, `guest_token_hash` | `text`, nullable | для гостевой услуги; хеш токена, не токен |
| `kind` | `text not null check (subscription, agent, bundle, service)` | единый тип продажи |
| `sku_id` | `text not null` | канон: `os-base` для подписки, `marketplace_products.slug` для агента/связки, `aeo_*` для услуги |
| `product_id` | `uuid → marketplace_products`, nullable | FK для товарных заказов; `NULL` у гостевых услуг — **добавление к отчёту 01-db**, чтобы не терять ссылочную целостность |
| `tier` | `text check (standard, mindful, super-smart)`, nullable | у услуги/подписки может не быть |
| `status` | `requested, pending_payment, paid, granted, fulfilled, cancelled, expired, refunded` | 7 текущих + `fulfilled` (гостевые услуги) |
| `amount_usd`, `discount_usd` | `numeric(10,2) >= 0` | снапшот цены и скидки |
| `currency` | `text default 'USD' check (USD)` | — |
| `provider` | `manual, blockbee, stripe` | — |
| `provider_ref` | `text` | id у провайдера (BlockBee) |
| `intent_id` | `uuid → payment_intents` | провайдерский счёт |
| `payment_id` | `uuid → payments` | денежный факт (1:1) |
| `items_snapshot` | `jsonb` | состав связки на момент заказа |
| `bundle_product_id` | `uuid → marketplace_products` | из какой связки пришёл заказ |
| `promo_code` | `text` | — |
| `idempotency_key` | `text` | канонический ключ повтора |
| `note` | `text` | **сохранить** как есть: адрес BlockBee / `request:<uuid>` — историческая совместимость |
| `grant_expires_at` | `timestamptz` | фиксируется **до** выдачи; повторный вебхук не продлевает |
| `requested_at`, `paid_at`, `granted_at`, `fulfilled_at`, `closed_at`, `error`, `source`, `created_at`, `updated_at` | — | `source ∈ cabinet/admin/webhook/reconcile` |

**Уникальные индексы, которые обязаны сохраниться:**

1. `orders_note_uidx (note)` — наследник `payments_note_unique` и `marketplace_orders.note unique`: один `note` = один факт оплаты.
2. `orders_open_uidx (account_id, sku_id, tier) WHERE status IN ('requested','pending_payment')` — двойной клик не создаёт два заказа.
3. `orders_idempotency_uidx (idempotency_key) WHERE NOT NULL` и `orders_provider_ref_uidx (provider, provider_ref) WHERE NOT NULL` — ключ вебхука.
4. `orders_guest_token_uidx (guest_token_hash) WHERE kind='service'` — наследник `aeo_checkout_sessions.public_token_hash`.

**Бэкфилл (одна миграция, без изменения старых таблиц):**

| Источник | Куда | Правило |
|---|---|---|
| `marketplace_orders` | `orders` | 1:1, `kind` из `marketplace_products.kind`; `note`/статусы/сроки сохраняются |
| `intelligence_purchases` | `orders` | `kind='agent'`, аддон-тир; `note` уникален — наследует идемпотентность |
| `aeo_checkout_sessions` | `orders` | `kind='service'`, `account_id` может быть `NULL`, `guest_*` заполняются; `status` маппится (`pending→pending_payment`, `paid→fulfilled`) |
| `payments.plan ∈ start/growth/enterprise` | `orders` | `kind='subscription'` (исторические периоды) — либо `legacy_widget` (см. §2.11) |

**Cutover (шаг 110):** код переключается на `orders`/`entitlements`; `marketplace_orders`, `intelligence_purchases`, `aeo_checkout_sessions` остаются read-only до подтверждения сверки (count по каждой книге + суммы `payments`), затем DROP. Окно двойной записи — **не более одного релиза**.

### 2.4. `subscriptions` — подписка Agent OS

**Канон идентификатора один: `os-base`** (он же slug SKU в каталоге; в отчёте `01-db` он назван `agent_os_base` — это одно и то же, дублировать имя нельзя).

**Важно:** в данных сегодня **нет ни одного SKU за $29** — минимальный Standard $49 (`086:140`), Mindful ×3.5, самый дорогой — связка $337.45. `os-base` создаётся миграцией 106 вместе с тарифом; без этого `/pricing` и гейт ссылаются на несуществующий товар.

| Поле | Тип / правило |
|---|---|
| `id` | `uuid pk` |
| `account_id` | `uuid not null → accounts` |
| `plan_id` | `text not null` — `os-base`; легаси — `legacy_widget` (только история) |
| `status` | `trial, active, past_due, expired, revoked` |
| `period_start`, `period_end` | `timestamptz not null` — период 30 дней |
| `seats` | `int default 1 check (>=1)` |
| `trial_ends_at` | `timestamptz` |
| `cancel_at_period_end` | `boolean default false` |
| `provider`, `provider_subscription_id` | провайдер и его id подписки |
| `source_order_id` | `uuid → orders` |
| `created_at`, `updated_at` | — |

**Правила:**

- **Один живой период на аккаунт:** partial unique `(account_id) where status in ('trial','active','past_due')`. Апгрейд — тот же ряд; история — в `orders`.
- Продление: `period_end = max(now, period_end) + 30 дней`; повторный вебхук не продлевает второй раз (`claimGrantExpiry` переносится на `orders`).
- `past_due` → `expired` по крону после grace; `entitlements(kind='os').expires_at` = `period_end`.
- Отмена: `cancel_at_period_end=true`; немедленный `revoked` — только админ/refund.

### 2.5. `entitlements` — кто и к чему имеет доступ

**Решение: создать `entitlements` и бэкфиллить из `account_installed_agents`**, а не переименовывать (та же логика отката). Старая таблица — источник правды до шага 110.

| Поле | Тип / правило |
|---|---|
| `id` | `uuid pk` |
| `account_id` | `uuid not null → accounts` |
| `kind` | `os, product, bundle` |
| `sku_id` | `text not null` — `os-base` / `marketplace_products.slug` |
| `product_id` | `uuid → marketplace_products`, nullable (для `kind='os'` — SKU `os-base`, если он заведён в каталоге; иначе `NULL`) |
| `tier` | `standard, mindful, super-smart`, nullable |
| `status` | `active, suspended, expired, revoked` |
| `source` | `purchase, manual_grant, trial, admin, bundle` |
| `source_order_id` | `uuid → orders` |
| `payment_id` | `uuid → payments`, nullable |
| `bundle_product_id` | `uuid → marketplace_products` — из какой связки пришёл компонент |
| `starts_at`, `expires_at` | `timestamptz`; `NULL` — бессрочно |
| `created_at`, `updated_at` | — |

**Правила:**

- `UNIQUE (account_id, sku_id)` — наследник `(account_id, product_id)`: одна установка на продукт, апгрейд меняет `tier`.
- Покупка связки: **один** `order` + **N** product-entitlements с общим `bundle_product_id` (`bundleInstallPlan`).
- Компонент уже куплен отдельно → дубль не создаётся; `bundle_product_id` заполняется только если `NULL`; повторная покупка связки блокируется (`bundleOwnershipConflict`).
- Отзыв связки не отзывает individually купленный компонент: проверка по `orders`, а не по одному флагу.
- `usable = status='active' AND (expires_at IS NULL OR expires_at > now())` — одна функция на сервер и UI (`installIsUsable`).
- История не удаляется: истёкшая строка остаётся, кабинет показывает срок, гейт отказывает.

### 2.6. Как подписка ОС связана с покупкой агентов

Это главный ответ Блока 1.

**Модель:** ОС — такой же SKU каталога.

```
marketplace_products
  ├─ os-base        kind='subscription'  tier standard  $29 / 30 дней
  ├─ aeo-auditor    kind='agent'
  └─ bundle-ai-visibility kind='bundle'
```

**Цепочка покупки:**

1. Пользователь регистрируется (`accounts`).
2. Покупает `os-base` → `orders (kind='subscription')` → `payments`/`payment_intents` → `subscriptions (active)` + `entitlements (kind='os', sku_id='os-base', expires_at=+30 дней)`.
3. Кабинет открывается только при `entitlements.kind='os'` usable; иначе `/pricing?next=/dashboard`.
4. Покупка агента: checkout **на сервере** проверяет `os`-entitlement + `subscriptions.status`; без них — `409 os_required` (не 403 «нет прав», а понятный код для UI: «Сначала подключите Agent OS»).
5. После оплаты: `orders(kind='agent')` → `entitlements(kind='product')` → доступ в `/dashboard/agents`.
6. Запуск: `requireRunAccess()` = `os usable` **AND** `product entitlement usable` **AND** `tier.limits` **AND** `quota/credits` **AND** `safetyRunsPerDay`. Любая неизвестность → отказ (fail closed).

**Состояния, которые видит клиент:**

| Состояние | Кабинет | Покупка агента | Запуск | Что показываем |
|---|---|---|---|---|
| Нет ОС | Закрыт | Запрещена | Запрещён | «Подключите Agent OS — $29/мес» → `/pricing?next=…` |
| `trialing` | Открыт | Разрешена | Разрешён (лимиты trial) | Бейдж «Пробный период до …» |
| `active` | Открыт | Разрешена | Разрешён | Обычный режим |
| `past_due` | Открыт (read-only) | Разрешена (оплата) | Запрещён | «Платёж не прошёл — обновите оплату» |
| `expired` | Только биллинг | Запрещена | Запрещён | «Подписка истекла» + продлить |
| `revoked` | Только биллинг | Запрещена | Запрещён | Причина + поддержка |

**Почему не «подписка внутри агента»:** иначе каждый агент тащит свой срок и свою цену ОС; клиент не понимает, за что платит $29, а кабинет снова становится набором несвязанных покупок. Одна подписка = один вход = один кабинет.

### 2.7. Квоты: один источник

- **Источник правды — кредиты** (`usage_counters` + `usage_ledger`, RPC `consume_credits`, идемпотентность `usage_ledger_account_key_uidx`).
- `tier.limits.runsPerMonth` остаётся **отображаемым** лимитом (человеку понятнее «12 прогонов»), но вторым гейтом не является. Гейт считает кредиты; `agent_runs` — только для истории/UI.
- Убрать двойную проверку `runsPerMonth + creditsPerMonth` (сейчас обе живут в `limits`); миграция приводит `creditsPerMonth` в соответствие с фактическим расходом и фиксирует правило в комментарии колонки.
- `safetyRunsPerDay` — антифрод, не деньги; считается по `agent_runs` за сутки UTC (как сейчас).

### 2.8. Мёртвые таблицы: проверка аудита и приговор

Прошлый аудит назвал `leads`, `marketplace_waitlist`, `education_feedback`, `parser_findings`. **Проверка по коду это не подтверждает:** мёртвая ровно **одна** — `leads` (0 обращений). `marketplace_waitlist` — **орфан-эндпоинт** (пишет только собственный роут, UI не вызывает). `education_feedback` и `parser_findings` — **живые внутренние таблицы студии**: первая пишется админ-панелью обучения (`app/api/admin/education/feedback/route.ts:71`) и читается агентом `education-sync` (`lib/agents/education-sync.ts:142`), вторая питает админ-метрики (`lib/admin/metrics.ts:8,262,462`) и `/api/parser`.

**Поэтому «четыре мёртвые» трактуем честно: четыре таблицы на снос, но в два эшелона.**

| Эшелон | Таблица | Почему сносим | Условие | Evidence |
|---|---|---|---|---|
| **P0** | `leads` | 0 обращений; воронка давно в `landing_leads` | бэкап строк → `landing_leads`, затем DROP | `lib/leads/server.ts` работает только с `landing_leads`; grep `.from('leads')` = 0 |
| **P0** | `marketplace_waitlist` | лист ожидания удалён со страницы; роут-сирота, в UI только мёртвый `#waitlist` | удалить `app/api/marketplace/waitlist/route.ts`, тест и якорь | `route.ts:72-77`; `catalog-browser.tsx:246` |
| **P1** | `intelligence_purchases` | легаси-книга аддона; после MERGE в `orders` не нужна | код переключён, суммы сверены | `lib/payments/intelligence-purchases.ts:150-285` |
| **P1** | `aeo_checkout_sessions` | гостевой чекаут услуг; после KILL платных AEO-услуг и MERGE в `orders` не нужна | роуты отключены, данные сверены | `lib/payments/checkout.ts:373-803` |

**Не трогать без удаления фичи:** `education_feedback` (админ-панель «Обучение» + `education-sync`) и `parser_findings` (парсер чужих виджетов + админ-метрики). Если Big Bang не убирает эти инструменты — DROP запрещён, иначе «мёртвая» таблица уносит работающий отчёт.

**MERGE, а не DROP (сначала перенос, потом удаление):**

| Дубль | Куда | Правило |
|---|---|---|
| `clients` | `accounts` | `api_key`, `name`, `domain`, срок; `email NOT NULL UNIQUE` и `password_hash/salt NOT NULL` требуют синтетических заглушек — вход по паролю такому аккаунту запрещён |
| `knowledge_base` | `accounts.knowledge` | один документ на аккаунт; сверить длину контента |
| `chat_logs` | `account_chat_logs` | синтезировать `dialog_id`, отфильтровать `role` по CHECK, дедуп по `created_at + session_id` |
| `leads` (строки, если есть) | `landing_leads` | перед DROP; `source='legacy_leads'` |
| `accounts.plan`, `plan_started_at`, `plan_expires_at` | `subscriptions` | семь носителей срока сводятся к одному; `blocked*` остаются как админ-мера |
| `landing_leads`, `bookings`, `widget_events`, `widget_feedback` | остаются | это данные AI-Консьержа как агента, не мёртвый код |

**Главный риск MERGE — `clients`:** у legacy-таблицы нет email, а `accounts` требует `email NOT NULL UNIQUE` и `password_hash/salt NOT NULL`. Значит каждый `clients.id` получает аккаунт-заглушку с явным флагом «вход по паролю запрещён», иначе миграция либо упадёт, либо создаст тысячи аккаунтов с пустым паролем.

### 2.9. Порядок миграций 105+ (девять шагов, каждый — отдельный файл)

| № | Файл | Что делает | Откат |
|---|---|---|---|
| 105 | `105_orders_unified` | создать `orders` + unique-индексы; бэкфилл из `marketplace_orders`, `intelligence_purchases`, `aeo_checkout_sessions`; добавить nullable `order_id` в `payment_intents` и `payments` | `drop table orders` + `drop column order_id`; старые книги не тронуты |
| 106 | `106_subscriptions_os` | `subscriptions` (`plan_id='os-base'`, $29, 30 дней, seats); SKU `os-base` в каталоге; бэкфилл legacy-платных аккаунтов как `legacy_widget` | `drop table subscriptions`; `accounts.plan_expires_at` не меняется до шага 7 |
| 107 | `107_entitlements` | `entitlements` + `kind`/`sku_id`/`bundle_product_id`; бэкфилл `account_installed_agents → kind='product'`; os-entitlement на каждый активный период | `drop table entitlements`; старая таблица — источник правды до cutover |
| 108 | `108_usage_sku` | `sku_id` в `usage_counters`/`usage_ledger`, бэкфилл из `product_id`; выровнять `creditsPerMonth`/`runsPerMonth`; комментарий «один гейт» | `drop column sku_id`; счётчики не пересчитываются |
| 109 | `109_gate_indexes` | индексы под гейт: `entitlements(account_id, kind, status)`, partial unique `subscriptions(account_id) where status in (trial,active,past_due)` | `drop index`; правило в коде выключается флагом |
| 110 | `110_cutover` | код переезжает на `orders`/`entitlements`/`subscriptions`; `claimGrantExpiry` работает по `orders`; двойная запись `payments.order_id`; старые таблицы — read-only | вернуть чтение старой таблицы; данные не удалены |
| 111 | `111_drop_widget_billing` | снять `accounts.plan_started_at/plan_expires_at`; сузить `payments.plan`/`payment_intents.plan` CHECK до `agent|subscription|service` (снимать **по точному имени** констрейнта) | колонки вернуть (данные в `subscriptions`), CHECK — по точному имени |
| 112 | `112_drop_duplicates` | DROP `clients`, `knowledge_base`, `chat_logs` после MERGE; DROP `leads`, `marketplace_waitlist` | только из бэкапа; MERGE-бэкап — шаг 1 раздела 2.8 |
| 113 | `113_drop_legacy_orders` | DROP `intelligence_purchases`, `aeo_checkout_sessions`; DROP `marketplace_orders` после нуля обращений | восстановление из дампа + revert кода |

**Правила каждого шага:** `begin/commit`; идемпотентность (`if not exists`, `add column if not exists`); самозапись в `applied_migrations` в конце; бэкфилл версий в 042, иначе «Сторож миграций» объявит файл неприменённым (`tests/migration-checker.test.mts`).

**Автоматизация:** сейчас миграции применяются вручную в SQL Editor — это R3. В репозитории нет Supabase CLI, нет `pg/psql`, нет `migrate`-скрипта. До Шага 1 нужен один способ: `supabase db push` **или** склеенный `apply_105_113.sql` (по образцу `apply_090_093.sql`, с проверочными `select` после каждого блока). В CI — guard-тест: максимальная версия в репозитории = максимальной в БД. Без этого big bang упадёт на рассинхроне, а не на коде.

**Squash-baseline:** после стабилизации (шаг 7) `000–104` уезжают в `supabase/migrations/archive/` (checker читает только верхний уровень — безопасно), собирается `supabase/baseline/001_baseline.sql`. Критерий: чистая база разворачивается без ошибок, smoke (виджет, кабинет, покупка, запуск) проходит, «Сторож» показывает ✅.

### 2.10. Инварианты, которые нельзя ломать

1. `orders.note` unique — ключ идемпотентности вебхука/заявки; `orders.idempotency_key` и `(provider, provider_ref)` — тоже unique (partial).
2. `orders_open_uidx (account_id, sku_id, tier) WHERE status IN (requested,pending_payment)` — двойной клик не создаёт две заявки.
3. `entitlements (account_id, sku_id) UNIQUE` — одна установка на продукт.
4. `usage_ledger (account_id, idempotency_key) UNIQUE` — replay возвращает ту же запись.
5. `marketplace_bundle_items (bundle_product_id, component_product_id) PK` + запрет self/nested.
6. `grant_expires_at` фиксируется до записи доступа; `claimGrantExpiry` — «первый победитель».
7. `claimInvoiceStart` + lease: один оплачиваемый адрес на заказ, не два.
8. `payments.note` unique (partial) и один платёж на заказ (`payments.order_id` ↔ `orders.payment_id`).
9. RLS deny-all + доступ только `service_role`; браузер в БД не ходит.
10. Гейт fail-closed: неизвестность = отказ; `0`/`null` лимит — закрытый запуск, не безлимит.
11. Админка действует **теми же сервисами** от имени аккаунта, а не в обход гейта.
12. Деньги — `numeric(10,2)`, валюта только USD, время — UTC; период квоты — календарный месяц UTC.

### 2.11. Открытые вопросы по БД

1. **Grandfathering.** Что делаем с действующими платными клиентами виджета ($49/$99/$199, `accounts.plan_expires_at`): переводим на `os-base` $29 с тем же сроком, оставляем `legacy_widget` до конца периода без продления, или закрываем? От ответа зависят шаг 106 и MRR в админ-метриках.
2. Что входит в `os-base` за $29 (места, кредиты, агенты) — от этого `limits` SKU и модель доплат.
3. Триал ОС: 7/14 дней, даёт ли право покупать агентов? Grace при `past_due`: 0/3/7 дней?
4. Гостевые AEO-услуги: остаются вне подписки (`account_id NULL`, `kind='service'`) или после Big Bang AEO — только агент каталога с обязательной ОС?
5. `parser_findings`: сносим вместе с парсером или выгружаем в `data/found-chats.json` и оставляем как источник лид-гена?

---

## 3. Блок 2. Storefront: главная-магазин, поиск, страницы SKU

### 3.1. Целевая информационная архитектура

| URL | Роль | Тип |
|---|---|---|
| `/` | **Маркетплейс.** Hero + каталог сразу под ним + связки + OS + доказательства | SSR/ISR, индексируется |
| `/agents/[slug]` | Страница агента: боль → результат → тарифы → «Купить» | SSG/ISR + JSON-LD Product |
| `/bundles/[slug]` | Страница связки: состав, экономия, один checkout | SSG/ISR + JSON-LD Product |
| `/en/agents/[slug]`, `/en/bundles/[slug]` | EN-двойники (как `/en/marketplace` сегодня) | SSG/ISR |
| `/pricing` | Тарифы: Agent OS $29 + агенты + связки + Custom | индексируется |
| `/ai-search` | Лид-магнит: бесплатный сканер AI-видимости | индексируется |
| `/for-dental`, `/for-hotels`, `/for-legal` | Отраслевые подборки SKU | индексируются |
| `/agent-os` | Лендинг подписки (синхронизирован с кабинетом) | индексируется |
| `/ai-agents` | Разработка агентов под задачу (студия) | индексируется, отдельно от каталога |
| `/concierge` | 301 → `/agents/ai-concierge` (после паритета контента); до этого 200 | 301 |
| `/marketplace` | 301 → `/` (каталог теперь на главной) | 301 |
| `/ka/**` | 301 → `/` (контента нет) | 301 |

Главная больше не «лендинг студии»: она отвечает на вопрос «что можно купить и сколько это стоит» за один экран. Услуги студии остаются на `/ai-agents`, `/enterprise`, `/for-*`.

### 3.2. Hero главной: копирайт и композиция

**Задача hero:** за 3 секунды человек понимает, что это **магазин**, а не агентство; видит **что** продаётся, **сколько** стоит и **что сделать**.

```
МАРКЕТПЛЕЙС AI-АГЕНТОВ                        ← eyebrow, 11px uppercase
Каталог AI-агентов для вашего бизнеса          ← H1 (5 слов), ink
Готовые агенты и связки для продаж, поддержки и маркетинга.
Подключение за один день, оплата картой или криптой.            ← лид, muted

┌──────────────────────────────────────────────┐ ┌──────────┐
│ ⌕  Найти агента: аудит, продажи, HR…         │ │  Найти   │
└──────────────────────────────────────────────┘ └──────────┘
Enter — отфильтрует каталог ниже.
Без регистрации · N агентов · от $49/мес · Agent OS $29/мес

[Смотреть каталог]                    [Agent OS]
```

Правила, которые нельзя нарушать:

- **Одна залитая кнопка на экране.** Она — submit поиска («Найти»). «Смотреть каталог» — вторичная (обводка), «Agent OS» — вторичная ссылка на лендинг подписки.
- **Высота hero ≤ 560 px** на десктопе (`pt-20 pb-16`, H1 `text-h2 sm:text-h1`, без `lg:text-display`), чтобы первая строка карточек попадала в 800–900 px. Контейнер один — **1160 px**, как у каталога (сейчас hero 1100, каталог 1160 — на новой главной выравниваем).
- **Никаких модалок из hero.** Поиск не открывает окно с результатами (см. 3.4).
- **Поиск — единственное поле ввода на экране.** AEO-аудит из старого hero переезжает ниже каталога (секция «Бесплатный сканер»), иначе два поля конкурируют и человек не понимает, что главное.
- **Числа живые.** «N агентов» и «от $49» считаются из того же каталога, что JSON-LD (как в `MarketplaceHero`), а не зашиты в текст.
- **Мобайл:** H1 `text-h2`, поле во всю ширину, факты в две строки, вторичные CTA друг под другом; высота первого экрана ≤ 620 px, чтобы край каталога был виден.

Копирайт EN (обязателен для `/en`): `AI agent marketplace` / `Hire AI agents for your business` / `Ready-made digital employees for sales, support and operations. Start with Agent OS at $29/mo and buy agents one by one.`

### 3.3. Каталог сразу под hero

- Секция `#catalog` — тот же `CatalogBrowser`, что на `/marketplace` сегодня, с `id="catalog"` и `scroll-mt-24` (учёт липкой шапки).
- Разрыв между hero и каталогом — не больше 0–24 px: никакой полосы «как мы работаем» между ними. Первый экран должен заканчиваться началом сетки.
- Чипы: **Все · Агенты · Связки · Услуги**. Это facet по `kind`, а не отдельная вкладка-страница. `?kind=bundle` — ссылка «Связки» из футера и hero-бандла.
- Сортировка: Популярные (featured) · Сначала дешёвые · Сначала дорогие. Категории — из данных, как сейчас (`categoryOptions`).
- Карточка: имя, одна строка боли, «от $X/мес», бейджи ХИТ/NEW/«Связка −15%», `delivery_mode` («Купить и запустить» / «Оставить заявку»), «Уже подключено» для авторизованного владельца.
- Клик по карточке ведёт на `/agents/[slug]` или `/bundles/[slug]` (сейчас открывает модалку). Модалка остаётся только как **быстрый checkout** с детальной страницы; в каталоге она больше не единственный способ узнать о товаре.

### 3.4. Поиск: ввод → URL → скролл → фильтр (без модалок)

**Контракт:** hero и каталог общаются только через `?q=`. Это уже работает на `/marketplace`; переносим на главную без переизобретения.

Последовательность:

1. **Submit** (Enter или кнопка). `preventDefault()`, `query.trim()`.
2. **Сборка URL** из текущих параметров (сохраняем `utm_*`, `ref`, `kind`, `category`): пустой `q` → `params.delete('q')`; непустой → `params.set('q', trimmed)`.
3. **`router.push(`${pathname}?${suffix}`, { scroll: false })`.** Именно `push`, не `replace`: «Назад» возвращает прошлый запрос, ссылку можно переслать. `scroll: false` обязателен — иначе App Router вернёт страницу наверх и перетрёт плавный скролл.
4. **Скролл к каталогу:** `requestAnimationFrame(() => document.getElementById('catalog')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }))`. `prefers-reduced-motion` уважается. Вызов — после обновления URL, но в следующем кадре, когда секция уже на месте.
5. **Каталог читает URL:** `const urlQuery = searchParams.get('q') ?? ''`; при изменении `urlQuery` поле панели синхронизируется **во время рендера** (сравнение с предыдущим значением), без `useEffect` + `setState` — иначе каскадный рендер и правило `react-hooks/set-state-in-effect`.
6. **Фильтрация:** `filterAndSort(products, { query: urlQuery, category }, sort)`; нормализация — `trim().toLowerCase()`, `ё→е`, схлопывание пробелов; ищем по RU/EN имени, summary, категории и slug (латиница тоже находится).
7. **Пустой запрос:** параметр удаляется → `filterProducts` возвращает **все** товары. Стирание текста и Enter = «показать всех», без пустого экрана.
8. **Ничего не найдено:** заголовок «Ничего не найдено по «…»», подсказка, кнопка **«Сбросить»** — удаляет `q` (и категорию), сохраняя `utm/ref`; фокус остаётся в каталоге.
9. **Прямая ссылка `/?q=...`:** при первом рендере с непустым `q` — один скролл к `#catalog` (эффект на монтирование), чтобы получатель ссылки сразу видел результат.
10. **SEO:** canonical всегда `https://…/` без `q`; `?q=` не попадает в sitemap и не индексируется как отдельная страница. Это дубль-фильтр, а не контент.
11. **Доступность:** `aria-live="polite"` на счётчике результатов и на «ничего не найдено»; после submit фокус переводится на заголовок каталога (`tabIndex={-1}`), чтобы клавиатурный пользователь не «терялся» в шапке.
12. **Аналитика:** событие `catalog_search` с `{ q_length, results_count, source: 'hero' | 'panel' }` — без самого текста запроса (PII-риск нулевой, но шум в метриках не нужен).

**Поправки по факту кода (важно для реализации):**

| Миф в ТЗ | Как на самом деле | Что делать |
|---|---|---|
| `router.replace` | `router.push` в submit (`marketplace-hero-search.tsx:146`); `replace` — только в сбросе фильтров (`catalog-browser.tsx:137`) | оставить `push`; не навигировать повторно, если `q` не изменился |
| `encodeURIComponent(q)` | кодирует `URLSearchParams.toString()` | руками не кодировать |
| поиск по «болям» и тегам | в DTO нет полей `pain/tags`; haystack = `copy.name` (ru+en), `copy.summary` (ru+en), `category` (слаг), `slug` (`catalog-ui.ts:49-63`) | «боль» на карточке = `summary`; добавить в haystack **локализованную подпись категории** (`copy.catalog.categories[category]`), иначе `?q=Аудит` даёт пустую выдачу при слаге `audit` |
| дебаунс | фильтрация клиентская, URL меняется только на submit | не нужен; понадобится только при серверном поиске |
| `description`/`features` ищутся | нет | либо не искать, либо расширить haystack осознанно (цена — релевантность, не полнота) |
| Suspense обязателен | главная динамическая из-за `cookies()` в шапке | Suspense не обязателен, но оставить: `<h1>` и поле должны быть в сыром HTML, и это страховка на случай PPR/статики |

**Что происходит с историей:** каждое нажатие Enter добавляет запись; «Назад» возвращает предыдущий запрос и (за счёт синхронизации) предыдущую выдачу. Набор текста в панели URL не меняет — иначе каждое нажатие клавиши тянуло бы RSC-навигацию.

**Прогрессивное улучшение:** форма — `action="/" method="get"`; без JS она делает обычный GET `/?q=…` и показывает страницу. SSR-каталог при этом статичен (клиентский `CatalogBrowser` ещё не смонтирован) — это осознанное ограничение; для SEO названия и цены должны быть в JSON-LD/начальном HTML (P1: передать серверный снимок каталога в `CatalogBrowser` как начальные данные, чтобы сетка была в сыром HTML).

**Последовательность (схема):**

```
Enter ──▶ submit()
          ├─ trim; q ? set : delete
          ├─ router.push(pathname + '?' + params, { scroll:false })
          └─ rAF ──▶ #catalog.scrollIntoView({behavior:'smooth'})
URL ?q=… ──▶ CatalogBrowser (useSearchParams)
          ├─ urlQuery → sync input (render-time)
          └─ filterAndSort(products, {query:urlQuery, category}) → сетка
```

### 3.5. Страница агента `/agents/[slug]`

Порядок блоков (сверху вниз):

| # | Блок | Содержимое | Зачем |
|---|---|---|---|
| 1 | Хлебные крошки | `Главная / Каталог / {имя}` + `BreadcrumbList` | Возврат в магазин, SEO |
| 2 | Hero товара | Иконка, категория, H1, summary, «от $X/мес», бейджи, `delivery_mode` | Решение за 5 секунд |
| 3 | Действие | `Купить` (self-serve) или `Оставить заявку` (assisted); рядом — «Нужна Agent OS?» | Один главный CTA |
| 4 | Боль / «что решает» | **отдельного поля нет** — используем `copy.summary`; 3 пункта собираются из summary и категории | Продажа результата, не технологии |
| 5 | Что делает | `copy.description` + 4–6 пунктов из `copy.features`; список артефактов — из `limits.artifacts`/`modes` с **человеческими подписями** (сейчас печатаются сырые ключи `jsonld`, `llms_txt`) | Понятность объёма |
| 6 | Как работает | 3 шага: подключить ОС → купить агента → первый прогон; срок «в тот же день» | Снимает страх внедрения |
| 7 | Пример результата | Превью артефакта + «Скачать пример»; для агентов без отчёта — скриншот/сэмпл из кейса | Доказательство, не обещание |
| 8 | Тарифы | `orderedTiers`: Standard → Mindful → Super Smart; цена (`tierHasPrice`), «По запросу» при 0, Mindful = Standard × 3.5, Super Smart = Custom; лимиты `tierLimitRows` | Выбор без звонка |
| 9 | Что после оплаты | Реальная цепочка `pending_payment → paid → granted`, доступ в `/dashboard/agents`, логин `?next=/agents/<slug>` | Доверие |
| 10 | FAQ | **источника нет**: либо генерируем 4 вопроса из полей тарифа (KISS), либо добавляем `product.faq` в `copy jsonb` (без миграции) | Снимает возражения |
| 11 | Связка | «Входит в связку X — дешевле на 15%» | Кросс-сейл |
| 12 | Похожие | 3 карточки из той же категории | Удержание в магазине |
| 13 | Финальный CTA + футер | Повтор «Купить» + ссылка в каталог | Конверсия |

**Wireframe (desktop, две колонки + sticky панель покупки):**

```
┌ шапка ───────────────────────────────────────────────────────────────────┐
│ Главная / Каталог / AEO-аудитор                              ← крошки 13px│
│ ┌ левая (720) ─────────────────────────────┐ ┌ правая sticky (360) ──────┐
│ │ [ico] AEO-аудитор          Маркетинг · $49│ │ от $49 / мес             │ │
│ │ H1 · Что решает (summary)                 │ │ [ Купить ]               │ │
│ │ Что делает (description)                  │ │ Standard · 30 дней       │ │
│ │ Что получаете (features + артефакты)      │ │ Прогонов: 12 · страниц: 1│ │
│ │ ── Тарифы: [S] [M] [SS] ──────────────────│ │ «Нужна Agent OS?»        │ │
│ │ Что после оплаты · 3 шага · FAQ           │ └──────────────────────────┘ │
│ └───────────────────────────────────────────┘                              │
│ Похожие: [card] [card] [card]                                             │
└───────────────────────────────────────────────────────────────────────────┘
```

Ключевое: **цена и CTA в первом экране**, справа — sticky-панель; тарифы — до FAQ; гейт ОС — рядом с CTA, не в модалке. На мобиле панель превращается в нижний sticky-bar `[цена] [Купить]` (44 px, safe-area), таблица лимитов — в карточки, а не в горизонтальный скролл.

**Ограничение данных:** отдельного поля «боль», «примеры» и «FAQ» в DTO нет (`lib/marketplace/api-types.ts:43-48`). На первом релизе: боль = summary, пример = артефакты/кейс, FAQ = генерируется из полей; добавление `faq` в `copy jsonb` — без миграции, если нужен ручной контент.

**Гейт ОС на странице:** если у аккаунта нет активного `os`-entitlement, кнопка «Купить» превращается в «Подключить ОС», а под ней — строка «Агент станет доступен после подключения Agent OS». После покупки ОС — возврат на эту же страницу (`returnTo`). Это не модалка и не тупик.

### 3.6. Страница связки `/bundles/[slug]`

| # | Блок | Содержимое |
|---|---|---|
| 1 | Крошки | `Главная / Каталог / Связки / {имя}` |
| 2 | Hero | H1, «N агентов в одном заказе», цена, **«экономия $X (−15%)»**, CTA «Купить связку» |
| 3 | Состав | N карточек компонентов с ценой по отдельности и ссылкой на страницу агента |
| 4 | Что входит | Суммарные лимиты (прогоны/кредиты), общий срок, один счёт |
| 5 | Как выдаётся | После оплаты — N доступов в кабинете с чипом «входит в связку» |
| 6 | Для кого | 2–3 сценария (например, «хочу видимость + конверсию + контракт») |
| 7 | FAQ | «Можно ли купить компонент отдельно?», «Что при отзыве связки?» |
| 8 | Похожие связки / одиночные агенты | Кросс-сейл |

Отличие от страницы агента: на первом экране — **состав и экономия**, а не боль одного агента. Кнопка одна: «Купить связку» (один заказ, N доступов, `items_snapshot` фиксирует состав).

### 3.7. Роутинг и переиспользование

**Целевое дерево:**

```
app/
  page.tsx                     ← Storefront: hero + каталог + секции
  agents/[slug]/page.tsx       ← RU-страница агента
  bundles/[slug]/page.tsx      ← RU-страница связки
  bundles/page.tsx             ← индекс связок (для футера и SEO)
  en/page.tsx                  ← EN-главная (существующая)
  en/agents/[slug]/page.tsx    ← EN-двойник
  en/bundles/[slug]/page.tsx   ← EN-двойник
  market/…                     ← НЕ создаём: /marketplace уходит в 301
```

**Общие компоненты (новые, поверх существующих):**

| Компонент | Ответственность |
|---|---|
| `components/storefront/product-hero.tsx` | H1, summary, цена, бейджи, CTA, хлебные крошки |
| `components/storefront/product-tiers.tsx` | Тарифы и лимиты, «рекомендуем», сравнение |
| `components/storefront/product-sections.tsx` | Боли / что делает / как работает / пример |
| `components/storefront/purchase-panel.tsx` | Кнопка «Купить», гейт ОС, `delivery_mode` |
| `components/storefront/related-products.tsx` | Похожие и «входит в связку» |
| `components/marketplace/catalog-browser.tsx` | **Переиспользуется как есть** (каталог), получает `lang` |
| `components/marketplace/product-card.tsx` | Меняется только цель клика: `href` на детальную |
| `components/marketplace/checkout-modal.tsx` | Быстрый checkout с детальной страницы |

**Данные:** `lib/marketplace/catalog.ts` — единственный источник. Для детальной страницы добавляется `getCatalogProduct(slug)` (live-only) и `listBundles()`; страница вызывает их на сервере для metadata/JSON-LD, клиентский каталог — по-прежнему `GET /api/marketplace/catalog`. Локальный fallback — `data/marketplace.ts`; **в него нужно добавить две связки** (`bundle-ai-visibility`, `bundle-sales-team`), иначе локально и в CI страницы связок будут 404 (сейчас связки есть только в SQL-сиде 104).

**Редирект-конфликт (критично):** сейчас `lib/agents-redirects.mjs` содержит `moved('/agents/:path*', '/ai-agents/:path*')`. После появления `/agents/[slug]` это правило **нельзя** оставлять: оно уведёт все карточки на студийный лендинг. Замена:

```js
moved('/agents', '/'),          // бывший раздел
moved('/agents/', '/'),
moved('/agents/work/:path*', '/ai-agents/work/:path*'),  // только легаси-кейсы
// '/agents/:path*' и '/agents/*' — УДАЛИТЬ
```

`/agents/work/*` объявляется **до** продуктовых маршрутов (в Next редиректы выполняются раньше файлового роутинга, но правило должно быть специфичнее). Если появится агент со slug `work` — зарезервировать его нельзя; проверка в `lib/marketplace/schema.ts` (slug ≠ `work`, `new`, `pipeline`).

**metadata:** `generateMetadata` из `product.copy[lang]`; `alternates.canonical` + `hreflang` ru/en; `robots: index` только для `status='live'`; `draft/archived` → `notFound()` (404, не 301: товара нет, а не переехал).

**JSON-LD:** `Product` + `Offer` (price, priceCurrency, availability, `url` — страница товара, не `#slug`), `BreadcrumbList`; для связки — `Product` + `ItemList` состава / `AggregateOffer`. Без `AggregateRating` (нет отзывов). Ноль не публиковать как цену.

**Карточка → Link:** по `kind`: `agent`/`service` → `/agents/{slug}`, `bundle` → `/bundles/{slug}`. Модалка по клику больше не открывается; `MarketplaceCheckoutModal` переиспользуется **только** как checkout с детальной страницы (props `product/copy/lang/methods/onClose`), плюс `login?next=/agents/<slug>` вместо `login?next=/marketplace/`.

**Один loader/DTO:** маппинг `MarketplaceCatalogItem → CatalogProductDto` сейчас живёт только в route handler (`app/api/marketplace/catalog/route.ts:30-95`). Вынести в `lib/marketplace/dto.ts` (`toCatalogProductDto`), чтобы API, страница и JSON-LD собирались из одного источника. Чтение — `getCatalogItemBySlug` (`lib/marketplace/catalog.ts:279-287`) + seed-fallback, как у витрины.

**Статические параметры:** `generateStaticParams()` из `listCatalog()` (live) + `revalidate = 300`; при недоступной БД на билде — fallback на файловый сид, как на `/marketplace`. `dynamicParams = true`: новый товар из БД открывается без пересборки, неизвестный slug → `notFound()`. Зарезервировать slug `work`, `new`, `pipeline`, `os-base` (не должны быть агентами).

**EN-двойники:** `/en/agents/[slug]` и `/en/bundles/[slug]` тем же компонентом с `lang="en"` — иначе ломаются hreflang и паритет `tests/en-pages.test.mts`. Если решено стартовать только с RU — не объявлять hreflang и не ставить EN-ссылки; `/en/marketplace` 301 → `/en`.

**Что обновить после переезда каталога:**
`site-header.tsx:220-221`, `lib/header-nav.ts:141,263`, `components/site-footer.tsx:62,106`, `app/sitemap.ts:71`, `lib/sections.ts:112-116`, `public/llms.txt:3,9-18` (сейчас `/marketplace/#slug`), `marketplace-json-ld.tsx:31-34,50`, `lib/announcement.ts:108-125`, тесты `tests/marketplace.test.mts:189-232`, `tests/marketplace-ui.test.mts:593-607`, `tests/locale.test.mts:148-149`, `tests/announcement-banner.test.mts:98-109`.

---

## 4. Блок 3. SEO и роутинг

### 4.1. AS-IS: что уже есть

| Метрика | Значение | Источник |
|---|---:|---|
| `page.tsx` | 140 | дерево `app/` |
| Заглушек-редиректов | 25 | meta refresh (24) + `router.replace` (1) |
| «Красных» URL | 26 групп | sitemap + JSON-LD + сквозные ссылки |
| Правил редиректа | 74 | `lib/agents-redirects.mjs:19-197` + `next.config.mjs:158-166` |
| Ответов 410 | 0 | нигде |
| `trailingSlash` | `true` | `next.config.mjs:90` |

**Уже сломано (чинить в первую очередь):**

1. `/ka/blog` → `/ru/blog` → **404** (`lib/agents-redirects.mjs:59-60`).
2. `/solutions/:path*` → `/for-small-business/:path*` → 404 (у цели нет детей, `:193`).
3. `/lead-gen/:path*`, `/agents/:path*` → `:path*`-цели, которых нет → 404 для не-детей (`:185`, `:158`).
4. Голый `/mid-market` → 404 (нет индексной страницы).
5. `/ai-audience` в sitemap (0.8) и одновременно `noindex` (`app/ai-audience/page.tsx:28`).
6. `/enterprise` → `/enterprise-os` нельзя делать через `:path*`: убьёт живой `/enterprise/argus`.

### 4.2. Карта редиректов (ключевое; полная — в [`03-seo.md`](bigbang-v2/03-seo.md) §2.2)

| Старый URL | Новый URL | Код | Решение |
|---|---|---|---|
| `/agents`, `/agents/` | `/` | **301 NEW** | бывший раздел; **`/agents/:path*` удалить** (конфликт с `/agents/[slug]`) |
| `/agents/work/:path*`, `/agents/pipeline` | `/ai-agents/:path*` | 301 (сузить) | легаси-кейсы практики |
| `/en/agents*` | `/en/` + `/en/ai-agents/*` | 301 | EN-зеркало |
| `/ka/agents*`, `/ka/*` | `/` (смысловые: `/about`, `/contact`, `/privacy`, `/for-small-business`, `/ai-search`, `/ai-agents`) | **301 NEW** | KA выводится целиком |
| `/ka/blog` | `/blog/` | **301 FIX** | сейчас ведёт в 404 |
| `/marketplace`, `/en/marketplace` | `/`, `/en` | **301 NEW, волна C** | каталог переезжает на главную; условия — §4.4 |
| `/concierge`, `/en/concierge` | `/agents/ai-concierge`, `/en/agents/ai-concierge` | **301 NEW, после паритета контента** | старый биллинг снесён, продукт — агент; до паритета 200 |
| `/mid-market`, `/mid-market/` | `/for-mid-market/` | **301 NEW** | сейчас 404 |
| `/mid-market/:path*` (после точных правил) | `/for-mid-market/` | **301 NEW** | страховка от 404 |
| `/enterprise`, `/en/enterprise` | **остаётся 200** | — | это **Custom Architecture**, отдельный пункт футера; ломать нельзя. Убрать «третью ОС» из текста, а не URL |
| `/web`, `/en/web` | `/for-small-business/`, `/en/for-small-business/` | **301 NEW** | дубль SMB-оффера; обновить sitemap/тесты одновременно |
| `/developer` | `/for-hotels/` | **301 NEW** | дубль отраслевого оффера |
| `/audit` | `/ai-search/` | **301 NEW** | дубль лид-магнита; форму и атрибуцию перенести **до** 301 |
| `/robots` | `/admin/agents/` | **301 NEW** | внутренний экран; не путать с `/robots.txt` |
| `/ka/**` (остальное) | `/` | 301 последним правилом | fallback для внешних ссылок |
| `/en/register` | `/register/` | **308** | метод формы сохраняется |
| `/education`, `/en/under-construction` | — | **410** | сироты без преемника; альтернатива — 301 на `/about` |
| 25 заглушек | их цели | файлы удалить | после того как правила в конфиге и тесты зелёные |

**Остальные правила (существующие 74 сохраняются, кроме перечисленных):**

| Старый URL | Новый URL | Код |
|---|---|---|
| `/ru/ai-agents`, `/ru/ai-agents/*` | `/ai-agents/*` | 301 (есть) |
| `/wbdesign`, `/e-commerce`, `/brand`, `/mono` (+`/en`, `/ka`) | `/`, `/en`, `/ka` | 301 (есть) |
| `/demo/dentist` | `/demo/dental-house` | 301 (есть) |
| `/mid-market/growth-ai-team` → `/revenue-engine`; `/customer-ai-team` → `/omnichannel-ai`; `/agentic-system` → `/agent-os` | (+EN-двойники) | 301 (есть) |
| `/agentic` | `/ai-agents/clinics-hotels` | 301 (есть) |
| `/lead-gen*` | `/ai-search*` | 301 (есть, починить `:path*`) |
| `/solutions*` | `/for-small-business*` | 301 (есть, починить `:path*`) |
| `/product`, `/system` (+`/en/system`) | `/for-small-business` | 301 (есть) |
| `/en/agents*` | `/en/ai-agents*` (кроме `/en/agents/[slug]` — его не будет) | 301 (сузить) |
| `/en/lead-gen*`, `/en/solutions*`, `/en/agentic` | EN-двойники | 301 (есть) |
| `/en/ai-agents/pipeline` | `/en/ai-agents/` | **301 NEW** (сейчас заглушка без правила) |
| `/ka/agents*`, `/ka/ai-agents*` | `/ai-agents/*` (финальный RU-адрес, без цепочки) | **301 NEW** |
| `/ka/about`, `/ka/contact`, `/ka/privacy`, `/ka/web`, `/ka/audit` | смысловые двойники | **301 NEW** |
| `/ka/under-construction`, остальное `/ka/**` | `/` | **301 NEW** (последним) |
| `/robots` | `/admin/agents/` | **301 NEW** |
| `/docs`, `/docs/*` | `/admin/docs/` | 301 (proxy, есть) |

### 4.3. Жёсткие правила карты

1. **Один хоп:** цель не является источником (тест `agents-redirects`).
2. **Две формы пути:** `source` и `source/` из-за `trailingSlash`.
3. **Язык не понижается:** `/en/*` → только `/en/*`.
4. **`:path*` — только если у цели есть дети**; иначе подпуть даёт 404.
5. Специфичные правила — **до** общих (`positioningRedirects()` идёт первой).
6. **Редирект — до удаления файла; тест — до удаления кода.**

### 4.4. Спор о `/marketplace`: решение Lead

`03-seo.md` рекомендует оставить `/marketplace` 200 (priority 0.9, единственный коммерческий вход). `02-storefront.md` рекомендует 301 на `/`. **Решение: 301 на `/` в волне C**, потому что главная становится полноценной витриной с тем же каталогом, и две копии одной витрины — дубли и расхождение цен. Но 301 ставится только после чек-листа:

- [ ] главная отдаёт **полный** каталог (все live-SKU) и серверный `ItemList/Product` JSON-LD;
- [ ] названия и цены первой строки — в сыром HTML (SSR-снимок или preload данных), а не только после `fetch`;
- [ ] sitemap: `/` (1.0), `/marketplace` удалён, `/agents/*` добавлены — **в том же деплое**;
- [ ] шапка, футер, меню, `llms.txt`, `announcement`, JSON-LD и 4 теста обновлены;
- [ ] `curl -I /marketplace/` → 301 с сохранением query; `/?q=…` работает.

**План Б**, если GSC покажет просадку за 4 недели: вернуть `/marketplace` 200 и поставить `canonical` на `/` (мягкая склейка), не откатывая главную.

### 4.5. `/concierge`: почему 301, а не «оставить»

Пользователь: «чат-виджет → AI-Консьерж, один агент каталога; старый биллинг сносим». Значит канонический URL продукта — `/agents/ai-concierge` (единый шаблон карточки, hreflang, JSON-LD, «Купить»). `/concierge` (0.9) отдаёт 301 **после** того, как новая страница содержит: демо-виджет, форму заявки, freemium/trial CTA, FAQ, тарифы агента и ссылку на встраивание. До этого `/concierge` живёт 200, а карточка каталога временно ведёт на него. Это сохраняет и SEO, и конверсию.

### 4.6. Sitemap, robots, canonical, hreflang

**Sitemap (`app/sitemap.ts`):**

- **Убрать:** `/marketplace` (после 301), `/concierge` (после 301), `/web`, `/audit`, `/ai-audience` (noindex-конфликт — либо снять noindex, либо убрать из карты; рекомендация — убрать), `/developer`. **`/enterprise` оставить** (Custom Architecture).
- Добавить: `/agents/[slug]` (priority 0.8, weekly) и `/bundles/[slug]` (0.8, weekly) — **только для `status='live'`**; `/bundles` индекс.
- Поднять `/pricing` с 0.5 до **0.9**; `/` — 1.0 weekly; каталог-главная — daily при изменении цен.
- Не добавлять: `/docs` (`Disallow` + `noindex` + админ-сессия), `/dashboard`, `/login`, `/admin`, демо-сайты, KA.
- hreflang: сохранить 25 пар RU↔EN; убрать пары удалённых страниц; для товаров — пары `/agents ↔ /en/agents`; **KA-локаль удалить целиком** (`KA_BASE_ROUTES` в `lib/locale.ts:94-108`, ветка `switchLocalePath:250-259`, `LANG_INIT_SCRIPT:281`, ложная пара `app/ka/page.tsx:27`).

**Canonical:** уже правильно — `buildMetadata` всегда без query (`lib/meta.ts:48-58`). Зафиксировать тестом «canonical не содержит `?`». `?q=`, `?category=`, `?sort=`, `?plan=` — состояния страницы, не отдельные URL.

**robots.txt:** добавить `Disallow: /dashboard` (сейчас кабинет держится только `metadata.noindex`, невидимой на RSC-ответах); не добавлять `Disallow: /robots` (зацепит `/robots.txt`); `/api/` уже закрыт.

**Заголовки:** `X-Robots-Tag: noindex` для `/dashboard/:path*` — по аналогии с `/admin`, `/docs` (`next.config.mjs:95-121`).

### 4.7. `/pricing` — единственный прайс

Сейчас страница продаёт **четыре** несогласованные лестницы: виджет `$49/$99/$199`, офферы `$1,000+$300 → $5,000 → $100,000`, AEO-услуги `$199/$499/$999`, каталог `$49…$299`. Новая страница:

| # | Блок | Содержимое | CTA |
|---|---|---|---|
| 1 | Hero | «Agent OS — $29/мес. Кабинет, из которого работают агенты» | «Начать» → `/register` |
| 2 | Agent OS | $29/мес: кабинет, места, кредиты, отмена; **состав — решение человека** (см. §8) | «Оформить» |
| 3 | Агенты | 3–4 реальные карточки: AEO-аудитор $49, Контент-агент $79, Support Quality $99, AI Financial Analyst $299 | «В каталог» → `/` |
| 4 | Связки | «−15%» — только когда связки в `live` | «Смотреть связки» → `/bundles` |
| 5 | Как работает | 3 шага: подписка → выбор агента → запуск | — |
| 6 | Тарифы агента | Standard / Mindful (×3.5) / Super Smart (Custom), лимиты из `lib/marketplace/pricing.ts:22-53` | «Купить» |
| 7 | Внедрение под ключ | **одна строка** + ссылка на `/contact`; не вторая лестница | «Обсудить» |
| 8 | FAQ | 5 вопросов: обязательна ли ОС, можно ли без агентов, как отменить, что с кредитами, как платить | — |
| 9 | Футер | `SiteFooter` (сейчас на `/pricing` его **нет** — единственная публичная страница без подвала) | — |

SEO: title «Тарифы Agent OS — $29/мес и агенты от $49», canonical `/pricing/`, hreflang ru/en, `Product`+`Offer` на ОС, `ItemList` на агентов, priority 0.9. **Не выпускать** `$29` в hero/футере, пока `data/offers.ts:94` и `components/agent-os/copy.ts` не синхронизированы (сейчас там `$5,000`).

### 4.8. Отраслевые лендинги `/for-dental`, `/for-hotels`, `/for-legal`

URL не меняются (priority 0.9, FAQ-LD, входящие ссылки). Переписываем содержимое на месте:

1. Hero — боль ниши («пациент пишет в 23:40 — клиника отвечает утром»).
2. **Подборка SKU из каталога** (3–4 карточки с ценами Standard), а не «внедрение за 5–7 дней».
3. Подписка ОС $29 — блок «работает внутри Agent OS».
4. «Как за 3 шага» вместо «внедрение под ключ».
5. Кейс/демо (`/demo/dental-house`) как proof.
6. FAQ + CTA «Смотреть каталог» / «Купить Agent OS».

**Честность подборки:** в каталоге нет ни одного отраслевого агента — есть `aeo-auditor`, `content-agent`, `support-quality`, `legal-compliance` $199, `research-agent` $149, `sales-outreach` $149. Пока нет привязки SKU к отрасли, заголовок блока — «Агенты, которые решают задачи клиники», а **не** «Агенты для стоматологии». Каждая карточка ссылается на реальный slug; тест `industry-uses-catalog-skus` ловит выдуманные.

Сегментные хабы `/for-small-business`, `/for-mid-market`, `/for-enterprise` сохраняются: первый блок — новый оффер (каталог + ОС), лестница внедрения — ниже. Контент синхронизируется с `data/offers.ts`; тест `solutions.test.mts` правится вместе с ценой.

EN-копии отраслевых — фаза 2: создать `/en/for-dental|hotels|legal` + hreflang; до этого EN-подвал ведёт на RU с ярлыком-исключением (как сейчас).

### 4.9. `/ai-search` как лид-магнит

- Оставить бесплатный AEO-скан (`POST /api/ai-search/audit`, без LLM) — это tripwire: даёт лид, ведёт в каталог, не требует аккаунта и биллинга.
- Убрать платные тарифы-услуги `$199/$499/$999` и гостевой checkout (`AEO_SERVICE_PLANS`, `aeo_checkout_sessions`) — синхронно с сервером и `tests/checkout.test.mts:62-79`.
- CTA: «Смотреть AEO-аудитора $49» → `/agents/aeo-auditor`, «Подключить Agent OS» → `/pricing`, блок «нашли проблему → починим консьержем» → `/agents/ai-concierge`.
- Сохранить JSON-LD (`AiSearchService` + `FAQ`), пару RU↔EN, priority 0.9.

### 4.10. Static export: чек-лист удаления

| Что | Где |
|---|---|
| `build:static` | `package.json:8` |
| Скрипт сборки | `scripts/build-static.mjs` (целиком) |
| `STATIC_EXPORT`/`output: 'export'` | `next.config.mjs:64,92` (и комментарии про Pages) |
| 25 meta-refresh заглушек | `app/agents/page.tsx`, `app/agentic`, `app/lead-gen`, `app/solutions`, `app/system`, `app/product`, `app/mid-market/*`, `app/robots`, `app/ka/**`, EN-двойники |
| Тесты заглушек | `tests/solutions.test.mts:319-328`, `tests/robots-page.test.mts`, `tests/site-header.test.mts:489-506`, `tests/web-offer.test.mts:44-52` |
| `basePath`/`assetPrefix` от Pages | `next.config.mjs:85-88` — проверить, не используются ли для другого хоста; если нет — удалить |

**Порядок:** сначала 301 в конфиге → затем удаление файлов → затем тесты. Обратный порядок даёт 404 на живом трафике.

### 4.11. Тесты-контракты

**Упадут (ожидаемо) и правятся в этом порядке:** `agents-redirects` → `solutions` → `industry-landings` → `locale` → `en-pages` → `site-header` (самый широкий, последним) → `robots-page` / `web-offer` (вместе с файлами) → `marketplace` / `marketplace-ui` / `checkout`.

**Добавить:**

1. `redirects-snapshot` — source→destination→code, нет дублей/цепочек/self, EN→EN.
2. `sitemap-routes-parity` — каждый URL карты существует, не редиректит, не `noindex`; каждый indexable-роут в карте.
3. `no-dead-links` — все ссылки шапки/футера/CTA ведут на существующий роут или source редиректа.
4. `removed-pages-have-redirects` — список удалённых `page.tsx` ⊆ source-ов.
5. `canonical-has-no-query`.
6. `hreflang-symmetry`.
7. `industry-uses-catalog-skus` — slug и цена в подборке существуют в каталоге.

---

## 5. Блок 4. UI и навигация: футер и меню

### 5.1. Принцип

Футер — **карта магазина**, а не свалка ссылок. Четыре колонки = четыре вопроса клиента: «что купить», «на чём это работает», «подходит ли моей нише», «кто вы и как с вами работать». Всё остальное (тарифы, статус, язык, соцсети, юридика) — в нижнюю утилитарную панель. Текущие 4 колонки уже близки, но смешивают входы: «Решения» дублирует отрасли и размеры бизнеса, в «Компании» лежат цены и контакты.

### 5.2. Структура (ровно 4 колонки)

| Колонка | Ссылки | Продающий текст под заголовком (≤ 2 строки) |
|---|---|---|
| **Маркетплейс** | Все AI-агенты → `/` · Связки → `/bundles` · AI-Консьерж → `/agents/ai-concierge` · Бесплатный сканер → `/ai-search` | «Готовые AI-сотрудники: продажи, поддержка, маркетинг. Подключите Agent OS — и нанимайте по одному.» |
| **Платформа** | Agent OS → `/agent-os` · Enterprise OS → `/enterprise-os` · Custom Architecture → `/enterprise` | «Один кабинет, один счёт, один контур доступа. Enterprise и Custom — когда нужен свой контур.» |
| **Отрасли** | Стоматологии → `/for-dental` · Отели → `/for-hotels` · Юристы → `/for-legal` | «Сценарии под вашу нишу: стоматология, отели, юристы. Без внедрения с нуля.» |
| **Компания** | Обо мне → `/about` · Кейсы → `/cases` · Блог → `/blog` · Партнёрам → `/partners` | «Кто строит mono., что уже сделано и как с нами заработать.» |

EN-версия (паритет 1:1, обязательна для `/en`):

| Column | Copy |
|---|---|
| Marketplace | «Ready-made AI employees for sales, support and marketing. Start with Agent OS and hire one by one.» |
| Platform | «One dashboard, one invoice, one access perimeter. Enterprise and Custom — when you need your own perimeter.» |
| Industries | «Scenarios for your niche: dental, hotels, law firms. No build-from-scratch project.» |
| Company | «Who builds mono., what we have shipped, and how to earn with us.» |

**Брендовая строка над колонками:** логотип + `Маркетплейс AI-агентов и Agent OS: нанимайте цифровых сотрудников и управляйте ими из одного кабинета.` + подписка «Письма mono.» (существующая форма).

**Нижняя панель:** `© {year} mono.` · Политика · Условия · **Тарифы** · Статус систем (точка + `/api/health`) · Язык RU/EN · Telegram/WhatsApp/Email.

**Правила:**

- Ровно 4 колонки на `lg`; `sm` — 2×2; mobile — нативный `<details>`-аккордеон (как сейчас), **все ссылки остаются в SSR-HTML**.
- Заголовок колонки — 11 px uppercase, как в меню; подпись — 12 px muted, максимум одна строка (перенос на 2 строки допустим, но не более).
- Никаких бейджей и счётчиков в футере.
- Только токены `agentos.*`; без градиентов и теней; глубина — линией.
- EN-футер повторяет структуру 1:1 (Marketplace / Platform / Industries / Company), ссылки — на EN-двойники; для отраслевых и `/bundles` допустимо вести на RU-страницы, если EN-копии ещё нет (узкое исключение, как в меню).
- Ссылка «Все AI-агенты» ведёт на `/` (каталог), а не на удалённый `/marketplace`.
- «Тарифы» живут в нижней панели, потому что это утилита, а не раздел магазина; в шапке они остаются отдельным табом.

### 5.3. Меню: привести к той же IA

Сейчас шапка — три колонки по размеру бизнеса + «Компания», а футер — «Маркетплейс/Решения/Платформа/Компания». Два разных языка навигации. Целевое:

**Верхний бар (desktop):** `Каталог` · `Agent OS` · `Отрасли` · `Компания` + `Войти` + одна CTA (`Обсудить проект` → Telegram; на продуктовых страницах — `Купить`).

**Выпадающее меню** повторяет 4 колонки футера; внутри «Каталога»:

- Все AI-агенты → `/`
- Связки → `/bundles`
- AI-Консьерж → `/agents/ai-concierge`
- По размеру бизнеса → `/for-small-business` · `/for-mid-market` · `/for-enterprise`

Сегментные хабы (`/for-small-business`, `/for-mid-market`, `/for-enterprise`) не удаляются: они остаются в «Каталоге» как «подобрать по размеру» и в отраслевых лендингах. Это сохраняет SEO и текущие тесты `industry-landings`/`solutions`.

**Правки в коде навигации:** `lib/header-nav.ts` → `GROUPS` (4 группы), `INDUSTRY_LINKS` (3 отрасли + демо), `TOP_LINKS` (4 таба), `headerCopy` (`marketplace: 'Каталог'`, `agentOs: 'Agent OS'`). Тест `tests/site-header.test.mts` обновляется **вместе** с контентом, иначе он поймает расхождение (и правильно сделает).

### 5.4. Что выкидываем из навигации

| Ссылка | Куда | Причина |
|---|---|---|
| `/marketplace` | 301 → `/` | Каталог теперь на главной; два входа в один магазин — дубль |
| `/concierge` | 301 → `/agents/ai-concierge` | Старый биллинг виджета снесён, продукт стал агентом |
| `/voice`, `/revenue-engine`, `/omnichannel-ai` | остаются как лендинги assisted-офферов | Трафик и контент; в каталог добавляется SKU или «заявка» |
| `/ai-audience` | остаётся в отраслевых/лид-магнитах | Бесплатный тариф SMB |
| `/education`, `/robots` | убрать из навигации, оставить по прямой ссылке + `noindex` | Внутренние инструменты, не витрина |
| `/ka/**` | 301 → `/` | Ноль контента |
| 25 заглушек | удалить файлы; 301 в конфиге | Static export больше не цель |

---

## 6. Wireframes новых страниц (сводка)

### 6.1. Главная `/` — desktop

```
┌──────────────────────────────────────────────────────────────┐
│ mono.   Каталог  Agent OS  Отрасли  Компания     ☾  Войти  CTA│
├──────────────────────────────────────────────────────────────┤
│                    МАРКЕТПЛЕЙС AI-АГЕНТОВ                    │
│                                                              │
│              Каталог AI-агентов для бизнеса                  │
│      Готовые цифровые сотрудники: продажи, поддержка, ops.   │
│      Подключите Agent OS за $29/мес — агенты по одному.      │
│                                                              │
│      ┌───────────────────────────────────────┐ ┌────────┐    │
│      │ ⌕ Что должен делать агент?            │ │ Найти  │    │
│      └───────────────────────────────────────┘ └────────┘    │
│      N агентов · от $49/мес · ОС $29/мес · запуск за 1 день │
│      [Подключить ОС]                [Смотреть каталог ↓]     │
├──────────────────────────────────────────────────────────────┤
│ #catalog                                                      │
│ Каталог AI-агентов                             14 товаров    │
│ [Все] [Агенты] [Связки] [Услуги]      [поиск] [сортировка]    │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐                       │
│ │ карточка │ │ карточка │ │ карточка │                       │
│ └──────────┘ └──────────┘ └──────────┘                       │
├──────────────────────────────────────────────────────────────┤
│ 3 цифры: агентов · прогонов · средний срок запуска            │
├──────────────────────────────────────────────────────────────┤
│ Связки: 2 карточки «−15%»                                     │
├──────────────────────────────────────────────────────────────┤
│ Agent OS $29/мес: что входит в кабинет                        │
├──────────────────────────────────────────────────────────────┤
│ Бесплатный сканер: проверьте, видит ли AI ваш сайт            │
├──────────────────────────────────────────────────────────────┤
│ Кейсы (3) · FAQ · финальный CTA                               │
└──────────────────────────────────────────────────────────────┘
```

### 6.2. Главная — mobile (390 px)

```
┌────────────────────────────┐
│ mono.              ☰   CTA │
├────────────────────────────┤
│ МАРКЕТПЛЕЙС AI-АГЕНТОВ     │
│ Каталог AI-агентов         │
│ для бизнеса                │
│ Готовые сотрудники: …      │
│ ┌────────────────────────┐ │
│ │ ⌕ Что сделать?         │ │
│ ├────────────────────────┤ │
│ │        Найти           │ │
│ └────────────────────────┘ │
│ N агентов · от $49/мес    │
│ [Подключить ОС]            │
│────────────────────────────│
│ #catalog                   │
│ [Все][Агенты][Связки]      │
│ ┌────────────────────────┐ │
│ │ карточка               │ │
│ └────────────────────────┘ │
└────────────────────────────┘
```

### 6.3. `/agents/[slug]` — desktop

См. 3.5. Ключевое: цена и CTA в первом экране; тарифы — до FAQ; гейт ОС — рядом с CTA, не в модалке.

### 6.4. `/pricing` — desktop

```
┌ Тарифы ─────────────────────────────────────────────────────┐
│ Одна подписка. Любые агенты.                                │
│ Agent OS — доступ к кабинету, агенты — по мере задач.       │
├─────────────────────────────────────────────────────────────┤
│ ┌───────────────────────────┐  ┌──────────────────────────┐ │
│ │ AGENT OS                  │  │ АГЕНТЫ                   │ │
│ │ $29/мес                   │  │ от $49/мес               │ │
│ │ Кабинет, 1 место,         │  │ 14 SKU, связки −15%      │ │
│ │ N кредитов, поддержка     │  │ [Смотреть каталог]       │ │
│ │ [Подключить ОС]           │  │                          │ │
│ └───────────────────────────┘  └──────────────────────────┘ │
├─────────────────────────────────────────────────────────────┤
│ Связки −15% · Enterprise OS · Custom Architecture           │
├─────────────────────────────────────────────────────────────┤
│ FAQ: «Можно без ОС?», «Что с отменой?», «Как оплатить?»      │
└─────────────────────────────────────────────────────────────┘
```

### 6.5. Отраслевой лендинг `/for-dental` — desktop

```
H1: AI-администратор для стоматологии
Подзаголовок: отвечает 24/7, записывает на приём, возвращает пациентов.
[Смотреть агентов для клиник]  [Подключить Agent OS]
3 боли → 3 агента (карточки с ценой) → «первый день» → цифры/кейс → FAQ → CTA
```

### 6.6. Футер — desktop

```
┌ mono.  Маркетплейс AI-агентов и Agent OS…        Письма mono. [email] ┐
├────────────────┬────────────────┬────────────────┬───────────────────┤
│ МАРКЕТПЛЕЙС    │ ПЛАТФОРМА      │ ОТРАСЛИ        │ КОМПАНИЯ          │
│ Цифровые…      │ Один кабинет…  │ Готовые…       │ Кто строит…       │
│ Все AI-агенты  │ Agent OS       │ Стоматологии   │ Обо мне           │
│ Связки         │ Enterprise OS  │ Отели          │ Кейсы             │
│ AI-Консьерж    │ Custom Arch.   │ Юристы         │ Блог              │
│ Бесплатный ск. │                │                │ Партнёрам         │
├────────────────┴────────────────┴────────────────┴───────────────────┤
│ © 2026 mono. · Политика · Условия · Тарифы · ● Все системы работают   │
│                                                    RU/EN · TG WA Email│
└───────────────────────────────────────────────────────────────────────┘
```

---

## 7. План выполнения по шагам (с DoD)

| Шаг | Работа | DoD | Риск отката |
|---|---|---|---|
| 0 | Изоляция: снимок, тег, ветка, CI, дамп | `pre-bigbang` на remote; `bigbang` собирается; baseline зелёный | нулевой |
| 1 | БД: `orders` + `subscriptions` + `entitlements` + usage, MERGE/DROP | миграции 105–113 применены на копии; данные сверены; уникальные индексы на месте | дамп |
| 2 | API и гейт: один `requireRunAccess`, checkout с проверкой ОС, fail-closed | E2E: без ОС агент не покупается и не запускается; с ОС — покупается | revert волны A |
| 3 | Кабинет: shell + «Мои агенты» + «Биллинг» + «Магазин» | все 9 экранов на `/api/v1`; нет моков | revert |
| 4 | Витрина: главная, `/agents/[slug]`, `/bundles/[slug]`, `/bundles` | каталог, поиск, карточка, покупка; JSON-LD; EN-двойники | revert волны C |
| 5 | SEO: редиректы, sitemap, canonical, `/pricing`, `/for-*`, `/ai-search` | ни одного 404 на «красных» URL; sitemap ↔ routes parity | revert |
| 6 | Удаление: 25 заглушек, `build:static`, `/ka`, мёртвые таблицы/файлы, старый биллинг | `grep` не находит ссылок; тесты зелёные; bundle не тянет playwright | revert + дамп |
| 7 | Стабилизация: E2E 6 сценариев, нагрузка на прогон, security-проход, бэкапы | 6/6 E2E; p95 запуска < N; отчёт | — |

Оценка: **~22–30 рабочих дней** одного сильного разработчика; из них ~10–12 — деньги/доступ, ~5–6 — кабинет, ~5–7 — витрина и SEO, ~2–3 — удаление. Витрина — не первый шаг: сначала гейт, иначе магазин продаёт то, что не выдаётся.

### Первые 48 часов (буквально)

1. **Freeze:** остановить openhands/cline/ночные сессии; `git status` до и после каждого действия.
2. `git fetch --all --prune` → `git add -A` → snapshot-коммит → аннотированный тег `pre-bigbang` → `git push origin main pre-bigbang`.
3. `git switch -c bigbang` → push → добавить `bigbang` в `ci.yml` → защитить `main` (PR + CI).
4. Снять дамп БД (`pre-bigbang-2026-11-07`), зафиксировать `applied_migrations = 104`, проверить восстановление на пустой схеме.
5. Прогнать baseline: `typecheck`, `test`, `check:design`, `build`; результат — в `reports/bigbang-v2/00-baseline.md`.
6. Создать preview-окружение Render из `bigbang` (прод не трогаем).
7. Свести §0–2 этого плана в `docs/00-architecture/TARGET_MODEL.md` — единственный документ, который читают все агенты перед кодом.
8. Ответить на 9 открытых вопросов §8.2 — без них нельзя писать `/pricing` и `os-base`.
9. Начать миграцию **105** только на копии БД; в прод — после ревью и сверки count по каждой книге.

**Критерий, что Шаг 0 закрыт:** тег и ветка на remote, baseline зелёный, дамп восстановлен, `main` защищён, второй писатель остановлен. Только после этого — первая строка SQL.

---

## 8. Риски и открытые вопросы

### 8.1. Риски

| # | Риск | Вероятность | Удар | Мера |
|---|---|---|---|---|
| R1 | Второй писатель коммитит в `main` во время big bang | Средняя | Высокий | Freeze-протокол, защита `main`, один писатель на зону |
| R2 | Новый код пишет в `orders`, а старый — в `marketplace_orders` (окно двойной записи) | Высокая | Высокий (деньги) | Cutover-шаг 110 + `grep`-гейт в CI + сверка `payments` до DROP старой таблицы |
| R3 | Миграции применяются вручную и расходятся с кодом | Высокая | Высокий | Автоматизировать (Supabase CLI / склеенный `apply_105_113.sql`), guard-тест сверки `applied_migrations` |
| R4 | `/agents/[slug]` конфликтует с редиректом `/agents/:path*` | Уже в коде | Высокий (все карточки 301) | Удалить wildcard до появления маршрута; тест на 200 для live-агента |
| R5 | Связки в `draft` → `/bundles/[slug]` 404 при запуске | Высокая | Средний | До `live` — флаг «скоро»/скрыть из футера; включать после E2E выдачи N доступов |
| R6 | Старый биллинг удалён раньше, чем клиенты переведены | Средняя | Высокий (деньги) | Волна A с двойной записью/сверкой; удаление только после 2 недель нулевых обращений |
| R7 | SEO: массовые 301 и слияние `/marketplace` → потеря трафика | Средняя | Средний | Редиректы до удаления, sitemap в том же PR, мониторинг GSC 4 недели, план Б (§4.4) |
| R8 | Два источника правды в каталоге (файловый сид vs БД) | Средняя | Средний | Единственный источник — API/БД; сид — только fallback и в тестах |
| R9 | Демо-автологин и секреты в проде | Средняя | Высокий | Ротация, удаление автологина, security-проход на шаге 7 |
| R10 | 129 тестов как единственный оракул | Высокая | Средний | Разбить на unit/api/e2e; CI-матрица; новые тесты на редиректы и sitemap |
| R11 | **Grandfathering:** текущие платные клиенты виджета ($49/$99/$199) теряют доступ при $29 | Высокая | Высокий (MRR, отток) | `legacy_widget` до конца оплаченного периода; решение — вопрос 1 |
| R12 | Гостевые AEO-заказы без аккаунта не влезают в `orders` | Средняя | Средний | `account_id NULL` + `guest_email/guest_token_hash`; либо закрыть гостевые услуги |
| R13 | `/concierge` 301 до паритета контента теряет freemium-вход | Средняя | Средний | 301 только после демо-виджета, формы и FAQ на `/agents/ai-concierge` |

### 8.2. Открытые вопросы к человеку (нужны до Шага 1)

1. **Grandfathering.** Что делаем с текущими платными клиентами виджета ($49/$99/$199, `accounts.plan_expires_at`): переводим на `os-base` $29 с тем же сроком, оставляем `legacy_widget` до конца периода без продления, или закрываем доступ? От ответа зависят шаг 106 и MRR.
2. **Что входит в $29/мес** — только кабинет + 1 место, или ещё N кредитов/агентов? От этого зависит `limits` у SKU `os-base` и модель доплат.
3. **Триал ОС** — есть ли 7/14 дней, даёт ли право покупать агентов? **Grace `past_due`** — 0/3/7 дней?
4. **Связки на старте** — включаем `bundle-ai-visibility` и `bundle-sales-team` в `live` или держим `draft` до E2E? От этого зависит, будет ли `/bundles` в футере и sitemap.
5. **EN-двойники SKU** — делаем `/en/agents/[slug]` сразу или на старте только RU (тогда `/en/marketplace` 301 → `/en` и потеря EN-трафика)?
6. **Гостевые AEO-услуги** — остаются вне ОС (`account_id NULL`) или AEO становится агентом каталога с обязательной подпиской?
7. **Судьба `/voice`, `/revenue-engine`, `/omnichannel-ai`** — оставляем как assisted-офферы (нужен SKU или «заявка») или 301 в каталог?
8. **Админка/студия** — остаётся в том же деплое (рекомендуем) или выносится? От этого зависит, можно ли удалять `education_feedback`/`parser_findings`.
9. **`/marketplace`** — подтверждаете слияние в `/` (рекомендация Lead, §4.4) или оставляем отдельным каталогом 200? Это единственное решение, где мнения трёх отчётов разошлись.

---

## 9. Итог одной фразой

Big Bang — это не «переписать всё», а **сменить ось**: одна подписка на кабинет ($29), одна книга заказов (`orders`), одна модель доступа (`entitlements`), один каталог SKU (агенты + связки + ОС), один поиск из hero в каталог через `?q=`, одна IA сайта (магазин) и один футер. Всё, что не обслуживает этот контур, либо становится внутренней студией, либо уходит по 301, либо удаляется — в этом порядке.
