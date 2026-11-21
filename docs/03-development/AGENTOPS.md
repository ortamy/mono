# AgentOps: приём событий, Agent Identity и дашборд

AgentOps — контур B2A: клиент видит, кто из AI-агентов вызывает его API, где
запросы ломаются и сколько приносят. Phase 0 — фундамент (схема, ingest,
tenant-API, догфуд); Phase 1 — дашборд в админке.

Исходные решения и границы фаз — `.arch-notes/2026-11-19-agentops-phase0.md`.

## Что уже работает

- `POST /api/agentops/v1/events` — публичный приём событий по ключу ingest.
- `GET /api/agentops/v1/config` — лимиты, список заголовков и проект ключа.
- `GET|POST /api/agentops/projects` — проекты аккаунта (сессия, не ключ).
- `POST /api/agentops/projects/[id]/keys`, `DELETE .../keys/[keyId]` — выдача
  и отзыв ключей.
- Догфуд: `POST /api/ai-search/audit/paid` пишет событие в проект `mono-main`.
- Вкладка **AgentOps** в `/admin` (`/admin/agentops/`) — дашборд поверх
  `agentops_events`; данные отдаёт `POST /api/admin/agentops`.
- Миграции `130_agentops_foundation.sql` и `131_agentops_mono_project.sql`.

## Дашборд в админке

Вкладка стоит сразу после «Платежей» и открывается по прямому адресу
`/admin/agentops/`. Пока вкладка не открыта, запрос не уходит: агрегат дорогой.

Что на экране:

- **KPI**: вызовы, success rate, ошибки, p95, settled USDC, число агентов
  (в подписи — identity coverage).
- **График по дням**: вызовы и ошибки за окно; дни — календарь Тбилиси.
- **Топ-5 агентов**: имя, бейдж доверия (Проверен / Заявлен / Неизвестен),
  доля вызовов, ошибки, p95, settled USDC. «Unknown agent» всегда в списке,
  чтобы доли складывались в 100%.
- **Причины отказов**: нормализованные `decline_code`, доля считается от
  ошибок окна, а не от всех вызовов.
- **Последние запросы**: маршрут, статус, агент, latency, оплата.

Правила цифр:

| Метрика | Формула |
|---|---|
| Вызовы | события проекта в окне |
| Success rate | 2xx / вызовы |
| p95 | перцентиль по `latency_ms`; `—`, если latency не пишется |
| Settled USDC | `sum(amount_usd)` только при `payment_status='settled'` |
| 402 | `payment_status='required'`, в выручку не входит |
| Identity coverage | вызовы с `identity_tier ≥ 1` / вызовы |
| Verified coverage | `identity_tier ≥ 2` / вызовы (сейчас 0 до Phase 4) |

Состояния честные, а не нулевые: «событий пока нет», «хранилище недоступно»
(503 с номером миграции) и «выборка урезана» (`truncated` при 20 000 строк).
Окно — закрытый список 7/30/90, «за всё время» намеренно нет: это полный скан.

Реализация: `lib/admin/agentops.ts` (чистый агрегат + чтение),
`components/admin/agentops-panel.tsx`, `app/api/admin/agentops/route.ts`,
словари `lib/admin-agentops-i18n.ts`. Тест — `tests/admin-agentops.test.mts`.

## Phase 2: запросы, паспорт агента и CSV

Внутри вкладки два подраздела: **Обзор** и **Запросы**.

### Запросы

- файлы `components/admin/agentops/requests.tsx`, API `POST /api/admin/agentops/requests`;
- фильтры: агент, класс статуса, класс отказа, поиск по маршруту; фацеты приходят
  вместе со строками — в выпадающем списке нет значений, которых нет в окне;
- пагинация `offset/limit` по 25: браузер не получает 20 000 строк ради экрана;
- клик по агенту открывает его паспорт.

### Паспорт агента

`POST /api/admin/agentops/agent` → `buildAgentOpsAgentDetail`:

- доказательства identity: `identity_key`, tier, источник, заявленные поля
  (`raw_claims` из событий), первый и последний визит;
- KPI: вызовы, success rate, ошибки, p95, settled USDC, доля в трафике;
- маршруты (calls/errors/p95), Pareto отказов, последние запросы;
- `agentKey = __unknown__` — трафик без заголовков; экран честно пишет, что
  доказательств нет.

### CSV

`GET /api/admin/agentops/export?days=30&scope=summary|events` под той же
админской кукой. Синхронно: сводка — сотни строк, события ограничены чтением
20 000 (потолок `MAX_EXPORT_ROWS`). Правила формата — `lib/admin/agentops-csv.ts`:

- BOM + CRLF, чтобы Excel открыл кириллицу;
- формулы (`= + - @`) нейтрализуются апострофом — CSV injection не проходит;
- имя файла санитизируется (`agentops-<slug>-<days>d-<date>-<scope>.csv`);
- `summary` — дни и итоги, `events` — строки с текущими фильтрами, включая агента.

PDF с рендером остаётся на Phase 3: это отдельная фоновая задача и отдельный
воркер, клиент не должен ждать Chromium.

### PDF-отчёт (печать браузера)

`/admin/print/agentops/?days=30&project=mono-main` — A4-документ: KPI, график по
дням, топ агентов, причины отказов, последние запросы и методика. Кнопка
«Печать» вызывает `window.print()`, дальше браузер сохраняет PDF.

Почему так, а не серверный `pdf-lib`/Chromium: в прод-образе нет браузера
(512 МБ), а pure-JS PDF-библиотеки без встроенного шрифта не рендерят
кириллицу. Когда появится отдельный воркер с Chromium, этот роут станет его
шаблоном. Ссылка на отчёт стоит в шапке вкладки AgentOps.

## Тарифы и квоты (Phase 3)

Каталог — `marketplace_products` + `marketplace_tiers` (миграция
`132_agentops_plans.sql`), по одному продукту на план с единственным tier
`standard`. `limits` — единственный источник правды по квотам; в нём поля
`eventsPerMonth`, `projects`, `retentionDays`, `seats`, `statusPages`,
`pdfExportsPerMonth`. Названия продуктов: AgentOps Free, AgentOps Starter,
AgentOps Growth, AgentOps Scale.

| План | Цена | Событий/мес | Проекты | Хранение | Status Page |
|---|---|---|---|---|---|
| Free | $0 | 100 000 | 1 | 7 дн. | — |
| Starter | $99 | 1 000 000 | 2 | 30 дн. | да |
| Growth | $299 | 5 000 000 | 5 | 90 дн. | да |
| Scale | $999 | 25 000 000 | 20 | 365 дн. | да |

- Действующий план — `entitlements(status='active', sku_id LIKE 'agentops-%')`;
  берётся максимальный из активных. Просроченный entitlement уступает Free.
- Нет entitlement — Free: консоль работает, но с лимитами free.
- Доступ по-прежнему требует сессии и разрешения (`/admin` или
  `AGENTOPS_ALLOWLIST`): публичной регистрации в Phase 3a нет, Free выдаётся
  вручную/allowlist.
- Квота считается за календарный месяц UTC. Ingest:
  - квота исчерпана → `429` с `x-agentops-limit` / `x-agentops-used`;
  - батч больше остатка → принимается ровно остаток, остальное честно в
    `quotaSkipped` (события не теряются молча);
  - успешный ответ тоже несёт `x-agentops-limit` / `x-agentops-used` и блок
    `quota`.
- Число проектов и `retention_days` ограничены тарифом: клиент не может создать
  проект с хранением дольше плана.
- `GET /api/agentops/usage` (сессия) отдаёт план, лимиты, `monthStart` и расход
  по проектам. Студия (`/admin`) — без лимита, но с расходом.

### Checkout

Покупка идёт общим marketplace-checkout. В `lib/marketplace/activate.ts`
`grantSubscription` распознаёт `agentops-*` и выдаёт **product-entitlement**
(`kind='product'`, `sku_id='agentops-…'`, `source='purchase'`) со сроком 30 дней;
период Agent OS при этом не создаётся. Продление считается от текущего
`expires_at`, поэтому досрочная оплата не срезает уже оплаченные дни. Выдача
идемпотентна по `(account_id, sku_id)` и пишет аудит
`marketplace.agentops.granted`.

Заказ на `agentops-*` создаётся **без Agent OS**: в
`app/api/marketplace/orders/route.ts` такие SKU исключены из OS-гейта
(`standalonePlan`). Это самостоятельная подписка на телеметрию, а не вход в
кабинет Agent OS.

Витрина — компонент `AgentOpsPlans` (`components/pricing/agentops-plans.tsx`) на
`/pricing` и `/en/pricing` (три платных тарифа). Цены и лимиты берутся из
`AGENTOPS_PLANS`, сам checkout — из общего каталога по `slug`; если миграция 132
не применена, секция не рендерится, а не показывает пустые карточки.

### Консоль клиента `/agentops`

`app/agentops/page.tsx` — первый клиентский экран AgentOps (Phase 4). Серверный,
требует сессии аккаунта (`redirect('/login?next=/agentops')`), закрыт `noindex`.

Что показывает:

- план (`agentOpsPlanForAccount`), срок действия и источник (entitlement/Free);
- расход месячной квоты (`monthlyEventUsage`) с полосой; `quotaPercent` — чистая
  функция в `lib/agentops/plans.ts`;
- проекты аккаунта и их расход;
- мастер первого проекта `components/agentops/create-project.tsx`: название и
  slug → `POST /api/agentops/projects`, после успеха ключ ingest показывается
  **один раз** (в состоянии компонента, без localStorage), список обновляется
  `router.refresh()`;
- управление ключами `components/agentops/project-keys.tsx`: список (только
  префиксы — `GET` не отдаёт секрет), выпуск нового и отзыв старого;
  `DELETE /api/agentops/keys/[keyId]` ставит `revoked_at`, строка остаётся в
  истории; после отзыва приложения с ключом получают 401;
- инструкция подключения: endpoint, `Authorization: Bearer aops_live_…`,
  `X-Agent-Id`/`X-Agent-Name`.

Free-план без allowlist форму не показывает — доступ выдаётся вручную. Ссылка на
консоль стоит в секции AgentOps на `/pricing`.

Ручная выдача (для пилотов и тестов):

```sql
insert into public.entitlements
  (account_id, kind, sku_id, product_id, status, source, starts_at, expires_at)
select a.id, 'product', 'agentops-starter', p.id, 'active', 'manual_grant',
       now(), now() + interval '30 days'
  from public.accounts a
  join public.marketplace_products p on p.slug = 'agentops-starter'
 where a.email = 'client@example.com'
on conflict (account_id, sku_id) do update
  set status = 'active', expires_at = excluded.expires_at;
```

## Публичный Status Page

`/status/mono` — живая страница для пользователей API; `/status/demo` —
синтетическая витрина для продаж. Обе серверные: без клиентского JS.

| Источник | Что даёт |
|---|---|
| `service_checks` | uptime по компонентам за 90 дней (paid API, health, OpenAPI, x402 discovery) |
| `agentops_events` (mono-main) | вызовы/ошибки/оплаты по дням, p95, число агентов |
| `lib/status/agentops-status.ts` | сборка безопасного DTO (`buildLiveAgentOpsStatus`, `buildDemoAgentOpsStatus`) |

Правила:

- **только агрегаты** — ни `payer`, ни `tx_hash`, ни `account_id`, ни маршрутов,
  ни IP; это проверяет `tests/agentops-status.test.mts`;
- нет проб → `unknown`, а не «100%»: пустой знаменатель не измерение;
- пороги: ≥99,5 % — `operational`, ≥99 % — `degraded`, ≥95 % —
  `partial_outage`, ниже — `major_outage`;
- общий статус — худший известный компонент;
- `/status/demo` закрыт `noindex` и `robots.txt`, данные детерминированы
  (seeded), поэтому витрина не мигает цифрами;
- `GET /api/status/[slug]` отдаёт тот же DTO с `s-maxage=30,
  stale-while-revalidate=300`; неизвестный слаг — 404;
- инцидентов в live-режиме пока нет: таблицы инцидентов ещё нет, и врать
  «инцидентов не было» страница не берётся — блок просто не рендерится.

## Доступ

Два входа, один контракт (`lib/agentops/tenant.ts`):

| Вход | Кто | Скоуп | Что видит |
|---|---|---|---|
| **Админка** — HMAC-кука `admin_token` | владелец студии | `studio` | проекты `first_party` (`mono-main`) и создание новых |
| **Сессия аккаунта** — `Authorization: Bearer` или HttpOnly `mono_account` | клиент | `account` | только свои проекты; нужен активный `entitlements(agentops-*)`, `role='admin'` или `AGENTOPS_ALLOWLIST` |

Приоритет у админки: это самый сильный креденшл, и владелец не должен «терять»
студийные проекты, случайно оставшись в клиентской сессии.

**Платящий клиент не ждёт allowlist:** активный entitlement `agentops-*`
открывает tenant-контур сам (проверка в `lib/agentops/tenant.ts`, только если
других оснований нет). Allowlist остаётся для пилотов без оплаты, а Free-план
выдаётся вручную.

### Студия: доступ через админку

Почта и allowlist **не нужны** — вход тем же паролем, что и в панель.

1. Открыть `/admin` и войти (`ADMIN_LOGIN` / `ADMIN_PASSWORD`).
2. В том же браузере открыть `https://getmono.site/api/agentops/projects/`.
3. Ожидаемый ответ: `{"ok":true,"scope":"studio","projects":[{"slug":"mono-main",…}]}`.

Новый собственный проект — `POST /api/agentops/projects/` с JSON
`{"name":"Acme API","slug":"acme-api"}`; он создастся как `first_party`
(`account_id = null`). Ключ ingest выдаётся тем же входом:
`POST /api/agentops/projects/<id>/keys/`.

### Клиент: сессия аккаунта

Клиенту нужен вход в свой аккаунт (`/login`) и разрешение: `role='admin'` в
`public.accounts` либо почта в `AGENTOPS_ALLOWLIST`. Это временный механизм до
биллинга (Phase 3), поэтому по умолчанию список пуст.

`AGENTOPS_ALLOWLIST` — серверная переменная без `NEXT_PUBLIC_`; Next читает
`.env*` при старте процесса.

| Окружение | Куда |
|---|---|
| Локально | `.env.local`: `AGENTOPS_ALLOWLIST=client@acme.com`, затем перезапуск `npm run dev` |
| Прод (Fly) | `flyctl secrets set AGENTOPS_ALLOWLIST="client@acme.com"` — не `fly.toml [env]`: почта не должна попасть в репозиторий |
| Не нужен | `flyctl secrets unset AGENTOPS_ALLOWLIST` — студийный вход от него не зависит |

Несколько почт — через запятую, регистр не важен.

### Ответы

| Ответ | Что значит |
|---|---|
| `200 {"ok":true,"scope":…}` | доступ есть |
| `403` | сессия аккаунта есть, но AgentOps аккаунту не открыт; для студии — протухла кука `/admin` |
| `401` | сессии нет: войти в `/admin` или в аккаунт |
| `503` | миграции 130/131 не применены |

Чужой проект отвечает **404**, а не 403: ответ не подтверждает существование.

## Ключ ingest

```text
aops_live_<32 символа>
```

В БД хранится только SHA-256 и публичный префикс (`aops_live_ab12cd`). Секрет
показывается один раз при выдаче; восстановить его нельзя, можно только
выпустить новый и отозвать старый. Отзыв — `revoked_at`, строка не удаляется.

Если Supabase не настроен, ingest отвечает 503, а не «принято»: потерянные
события хуже честной ошибки.

## Событие

```json
{
  "id": "evt_01H...",
  "occurredAt": "2026-11-19T12:00:00.000Z",
  "route": "/v1/search",
  "method": "POST",
  "status": 200,
  "latencyMs": 120,
  "requestId": "req_123",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "sessionId": "run_abc",
  "country": "GE",
  "userAgent": "acme-agent/1.2",
  "identity": {
    "id": "urn:agent:acme:support-bot",
    "name": "Support Bot",
    "version": "2.3.1",
    "operator": "acme.com",
    "framework": "langgraph/0.3",
    "runId": "run_abc"
  },
  "payment": {
    "rail": "x402",
    "status": "settled",
    "amountUsd": 0.01,
    "asset": "USDC",
    "network": "eip155:8453",
    "txHash": "0x…",
    "payer": "0x…"
  },
  "error": { "class": "rate_limited", "detail": "limit 60/min" },
  "costUsd": 0.002,
  "meta": { "model": "gpt-5-mini" }
}
```

Батч: `{ "events": [ … ] }`, до 100 событий, до 256 КБ, одно событие до 16 КБ.
`occurredAt` — не старше 7 дней и не позже +5 минут. `status` по умолчанию 200,
`method` — `POST`.

Ответ `202`:

```json
{ "ok": true, "accepted": 10, "inserted": 9, "sampled": 0,
  "rejected": [{ "index": 4, "reason": "occurred_at_in_future" }],
  "rejectedCount": 1 }
```

`inserted < accepted` — дедупликация: повтор того же `event_id` в проекте
ничего не создаёт. Это не ошибка.

Причины отказа по одному событию: `invalid_shape`, `invalid_event_id`,
`duplicate_event_id`, `invalid_occurred_at`, `occurred_at_in_future`,
`occurred_at_too_old`, `route_too_long`, `invalid_method`, `event_too_large`,
`meta_too_large`.

## Agent Identity: claim ≠ fact

Заголовки (все опциональны, но без них топ-агентов — это «Unknown agent»):

| Заголовок | Поле | Лимит |
|---|---|---|
| `X-Agent-Id` | id | 128 |
| `X-Agent-Name` | name | 80 |
| `X-Agent-Operator` | operator | 120 |
| `X-Agent-Version` | version | 32 |
| `X-Agent-Framework` | framework | 64 |
| `X-Agent-Run-Id` | runId | 128 |
| `Signature-Agent` | signatureAgent (хост) | 160 |

Уровни доверия:

| tier | Что значит | Кто ставит |
|---|---|---|
| 0 | identity нет (только UA/ip_hash) | сервер |
| 1 | claim: клиент так сказал | ingest |
| 2 | кошелёк, привязанный к агенту | Phase 1 |
| 3 | проверенная подпись | Phase 4 |
| 4 | first-party principal | Phase 1+ |

**Ingest никогда не ставит выше 1.** `X-Agent-Id` — заявление, а не
доказательство: иначе поддельный заголовок превращался бы в «Verified» в
дашборде. `identity_source` (`claim`, `signature_unverified`, …) хранится рядом,
чтобы UI мог честно подписать источник.

`User-Agent` актора не создаёт: иначе топ-агентов стал бы топом библиотек.
`ip_hash` — SHA-256 первых 32 hex, сырой IP не хранится.

## Приватность

- Хранится только allowlist identity-полей (`raw_claims` ≤ 4 КБ).
- `route` пишется без query: в параметрах бывают email и токены.
- Тело запроса/ответа по умолчанию не сохраняется.
- `meta` ≤ 4 КБ и не является хранилищем логов.
- Удаление проекта каскадно удаляет события и акторов.

**Платёжные поля из тела — данные клиента, а не доказательство.** `payment.*`
в ingest — это то, что прислал SDK. Доказанный факт оплаты появляется только у
серверного рекордера (наш x402-роут читает `PAYMENT-RESPONSE`), поэтому в
дашборде Phase 1 такие суммы будут помечены источником. Выдавать их за
сверенную выручку нельзя.

## Проверка

```bash
npx tsx tests/agentops-foundation.test.mts
npx tsx tests/admin-agentops.test.mts
npm run typecheck
```

После применения миграций:

```sql
select slug, kind from public.agentops_projects where slug = 'mono-main';
select count(*) from public.agentops_events;
```
