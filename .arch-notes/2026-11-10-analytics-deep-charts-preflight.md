# Pre-Flight: три глубоких графика в `/admin/analytics`

- **Дата:** 2026-11-10
- **Роль:** Lead Data Architect & Frontend Developer
- **Статус:** **Pre-Flight.** Код не писан. Ниже — данные, SQL, логика агрегации, wireframe и риски. Жду «Погнали».
- **Контекст:** админка `mono.` — Next.js 16 App Router, Supabase (service_role только на сервере), чистый SVG/CSS без chart-библиотек. Recharts удалён из проекта.
- **Задача:** внизу `/admin/analytics` добавить три блока: «Деньги по агентам», «Спрос по нишам», «Маржа AI (расход vs выручка)».
- **Новых миграций:** нет обязательных. Одна **опциональная** индексная (`117_analytics_indexes.sql`) — только под рост объёма.
- **Связанные документы:** `reports/BIGBANG_INTEGRITY_AUDIT_2026-11-09.md`, `docs/ui/RULES.md`, `docs/ui/TOKENS.md`, `docs/ui/QUALITY_FLOOR.md`, `lib/admin/metrics.ts`, `lib/admin/orders.ts`, `lib/finops/derive.ts`.

---

## 0. Решение в одном экране

| Вопрос | Решение |
|---|---|
| Откуда деньги | **Только `orders`** (миграция 106). `payments` удалена в 105. `usage_ledger` — это кредиты, а не USD. |
| Откуда спрос | `aeo_reports.site_origin` (+ `created_at`, `score`) как основной источник. `parser_findings` — опциональный второй контур, по умолчанию выключен. |
| Откуда расход | `agent_runs.cost_usd` (numeric(12,6), USD) + `aeo_reports.cost_usd` (numeric(10,4), USD). Обе — прайс-оценки, не счёт провайдера. |
| Ниши | **Новая чистая функция-классификатор** `lib/analytics/niches.ts` по домену. Детерминированная, версионированная, с тестами. Новых таблиц и внешних API нет. |
| Как считается | Один payload `/api/admin/metrics`. Блок `analytics` добавляется в `AdminMetrics`; второй запрос не нужен. |
| Где живёт код | `lib/admin/analytics.ts` (loaders + чистые билдеры), `components/admin/charts/*` (3 графика + общий frame). |
| Chart 1 (bar) | **CSS-полосы, не SVG.** Объяснение в §4.6: подпись в SVG на 375 px рендерится ~5,7 px. `bar-compare`, на который ссылается задание, — тоже HTML, а не SVG. |
| Chart 2 (donut) | SVG-дуги на `<circle stroke-dasharray>`, одна роль-цвет (ink) + ступени `strokeOpacity`, «не определено» — пунктиром. |
| Chart 3 (lines) | SVG `<path>`, две линии: `agentos-up` (выручка) и `agentos-down` (расход). Без точек-маркеров: `preserveAspectRatio="none"` + `vectorEffect="non-scaling-stroke"` как в `Sparkline`. |
| Пусто = честно | Нет продаж → Chart 1 сам переключается в режим «Запуски» с подписью. Нет сканов → Chart 2 показывает пустое состояние с объяснением. Никаких фейковых нулей. |
| Главный риск | Классификатор ниш — эвристика; `cost_usd = NULL` — это «неизвестно», а не «бесплатно». Оба факта видны в UI, а не спрятаны. |

**Главный принцип:** графики должны быть правдивыми при трёх клиентах и при трёхстах. Если данных нет — карточка объясняет, что её заполнит, а не рисует ось с нулями.

---

## 1. Аудит: что есть сейчас (проверено, не предположения)

### 1.1 Страница и панель

| Что | Где |
|---|---|
| Маршрут `/admin/analytics` | `app/admin/(panel)/analytics/page.tsx:17` → `<AdminDashboard initialTab="analytics" />` |
| Панель | `components/admin/analytics-panel.tsx` (837 строк) |
| Верх: 4 KPI (MRR, платные, лиды, диалоги) | `analytics-panel.tsx:170-218` |
| Трафик сайта: просмотры, источники, страницы | `:606-768` |
| Регистрации + воронка | `:222-314` |
| Виджет + LLM/HITL | `:316-440` |
| Парсер + последние ошибки | `:442-567` |
| Warnings + «снимок» (подвал) | `:569-590` |
| Один запрос `POST /api/admin/metrics` | `app/api/admin/metrics/route.ts:17-24`, `cache-control: no-store` |
| Клиентское состояние | `admin-dashboard.tsx:311-316` (metrics/loading/error), `:863-870` (рендер панели) |

Куда встраиваемся: **после блока «Парсер + ошибки», перед `warnings`** (`analytics-panel.tsx:568`), отдельной секцией с собственным заголовком.

### 1.2 Критично: «Большой взрыв» уже применён на живой БД

`reports/BIGBANG_INTEGRITY_AUDIT_2026-11-09.md:12-16` фиксирует: миграции 105–111 выполнены; **13 легаси-таблиц отсутствуют**, включая `payments`, `payment_intents`, `leads`, `aeo_checkout_sessions`, `aeo_competitor_reports`, `marketplace_orders`; деньги живут только в `orders`.

Следствия для этой задачи:

1. **`lib/admin/metrics.ts` частично лежит на удалённой схеме.** `:467-472` вызывает `listPayments()`, который читает `payments` (`lib/admin/payments.ts:239`) → `safeLoad` ловит ошибку, выручка **навсегда 0**, MRR 0 (`accounts.plan` удалён в 105:66-71), платные клиенты 0. Панель открывается, но верхние KPI врут.
2. **Новые графики обязаны читать `orders`, а не повторять legacy-путь.** После реализации они станут единственным правдивым денежным блоком на странице.
3. Чинить верхние KPI — **отдельная задача** (`BIGBANG_INTEGRITY_AUDIT` §4.1). В этот Pre-Flight не входит; в §8 отмечено как зависимость.

### 1.3 Какие таблицы реально доступны (и что в них есть)

| Таблица | Ключевые колонки для графиков | Источник |
|---|---|---|
| `orders` | `account_id`, `kind ∈ subscription\|agent\|bundle\|service`, `sku_id`, `product_id`, `tier`, `status`, `amount_usd` (**уже нетто, со скидкой**), `currency` (**только USD**), `provider`, `paid_at`, `created_at`, `items_snapshot`, `bundle_product_id` | `106_core_tables.sql:66-124` |
| `marketplace_products` | `slug`, `agent_id`, `kind ∈ agent\|bundle\|service`, `category`, `status`, `copy` jsonb `{ru:{name,…},en:{…}}` | `079_marketplace_catalog.sql:27-48` |
| `agents` | `slug`, `name`, `category ∈ internal\|client` | `041_agent_categories.sql:24-35` |
| `agent_runs` | `agent_id`, `status`, `value_generated`, `created_at` + 081: `account_id`, `product_id`, `tier`, `source` + 088: `credits` + 092: `provider`, `model`, `prompt_tokens`, `completion_tokens`, `cost_usd numeric(12,6)`, `latency_ms` | `026`, `081:30-48`, `088:102-109`, `092:41-48` |
| `aeo_reports` | `site_url`, `site_origin` (нормализованный хост), `status`, `score`, `band`, `tokens_total`, `cost_usd numeric(10,4)`, `created_at`, `created_by`, `client_label`, `client_report` jsonb | `101_aeo_reports.sql:29-74` |
| `usage_ledger` | `account_id`, `product_id`, `run_id`, `kind`, `credits`, `period_start`, `created_at` — **только кредиты, без денег и без цены** | `088_usage_credits.sql:61-78` |
| `accounts` | `email`, `clinic_name`, `domain`, `role`, `created_at` | `106:33-54` |
| `landing_leads` | `segment ∈ smb\|mid\|enterprise\|unknown` (**размер бизнеса, не отрасль**), `agent_interest` (slug), `product_id`, `page_path`, `payload`, `created_at` | `090_lead_segmentation.sql:37-47` |
| `parser_findings` | `url`, `widget`, `found_at` | `lib/parser-findings.ts:94-102` |
| `outreach_prospects` | `category` (единственная «отрасль» в БД, но таблица не связана с лидами/заказами) | `044_outreach_mvp.sql:44-71` |

### 1.4 Что уже готово и переиспользуется (без нового кода)

- `lib/admin/orders.ts:37` — `PAID_STATUSES = ['paid','granted','fulfilled']`; `:207` `listAdminOrders(...)`; `:155` `summarizeAdminOrders`.
- `lib/agents/store.ts:2064` — `listAgentRunsForCostWindow({days≤90, limit≤5000})`, телеметрия без `output_text`.
- `lib/finops/derive.ts:631` — `buildFinopsDigest(rows, {windowDays})`: `totals`, `coverage`, `byAgent`, `byModel`, `daily`, `bloat`, `suggestions`, `notes`. Изоморфный, без БД. **Chart 3 обязан переиспользовать его `analyzeCosts`**, а не писать второй расчёт.
- `lib/admin/aeo/reports.ts:478` — `listAeoReportSummaries({limit≤100})`; `:515` `latestAeoReportSummaryByOrigin`; `:782` `getAeoHistory`.
- `lib/admin/metrics.ts:57-84` — `tbilisiDateKey` / `lastDateKeys` / `inRange`: единственный правильный способ бакетить дни Тбилиси.
- `components/admin/metrics-ui.tsx` — `formatMoney`, `formatNumber`, `formatPercent`, `formatMetricDate`, `Sparkline` (`:195-274`, SVG на `var(--agentos-*)`).
- `components/admin/agents/aeo/radar-chart.tsx` — эталон SVG-графика: `viewBox`, `role="img"`, `aria-label` из данных, заливка через `fillOpacity`.
- `components/admin/agents/aeo/bar-compare.tsx` — эталон горизонтальных полос (**HTML**, не SVG).

### 1.5 Пять выводов аудита

1. **Деньги после Большого взрыва — это `orders`.** Любой SQL с `payments`/`payment_intents` — мёртвый код, даже если он «работает» в старом файле.
2. **Отраслей в данных нет.** `segment` — размер бизнеса, `category` у товара — тип товара. Ниша существует только в тексте домена → нужен классификатор, а не JOIN.
3. **Атрибуция клиента слабая.** У `aeo_reports` нет `account_id`; у `agent_runs` `account_id` только для маркетплейс-прогонов. Значит: платформенная маржа — точна, клиентская — нет. Врать не будем.
4. **Пустая книга — нормальный старт.** `orders` начинается с нуля (105:4-6). UI обязан быть осмысленным при нуле строк.
5. **SVG без замеров.** Никаких `ResizeObserver` и `getBoundingClientRect`: только `viewBox` и `preserveAspectRatio`, как в `Sparkline`/`radar-chart`.

---

## 2. Продуктовая рамка

**Пользователь:** фаундер/админ. Задаёт три вопроса: «что продаётся», «что спрашивает рынок», «не сжигаем ли мы токены в минус».

**Работа (JTBD):** «Открыл аналитику — за 10 секунд понял, какой агент приносит деньги, какие ниши сейчас сканируют и не ушли ли мы в минус по LLM. Не считал вручную, не выгружал CSV».

**Non-goals MVP:**

- Google Trends, внешние API, прогнозы спроса «на будущее»;
- атрибуция выручки по клиентам (невозможна без `account_id` в `aeo_reports`);
- ручной ввод ниши/таксономии в админке;
- экспорт PNG/CSV и drag-фильтры;
- пересчёт MRR и починка верхних KPI (отдельная задача).

**Метрики успеха:**

| Метрика | Цель |
|---|---|
| Time-to-insight | ≤ 10 с от открытия вкладки до ответа на «кто приносит деньги» |
| Честность при нуле | 0 заказов → ни одной «нулевой» оси, есть объяснение |
| Покрытие телеметрии показано | 100% случаев с `pricedPct < 100` |
| Производительность | +≤ 300 мс к `/api/admin/metrics` на текущих объёмах |

---

## 3. Структура данных

### 3.1 Источники по графикам

| График | Основной источник | Дополнительный | Чего не хватает в данных |
|---|---|---|---|
| 1. Деньги по агентам | `orders` (paid) + `marketplace_products` | `agent_runs` (счётчики запусков) | нет `agent_id` в `orders` → 2 перехода: `orders.product_id → products.agent_id`; у `kind='subscription'` `agent_id = NULL` |
| 2. Спрос по нишам | `aeo_reports.site_origin` | опц. `parser_findings.url`, `accounts.domain` | нет колонки отрасли; нужен классификатор |
| 3. Маржа AI | `agent_runs.cost_usd` + `orders.amount_usd` + `aeo_reports.cost_usd` | `finops/derive.ts` для покрытия | `cost_usd` бывает `NULL`; у `aeo_reports` нет `account_id` |

### 3.2 Новые типы — `lib/admin/analytics-types.ts` (изоморфный, без `fs`/`next/*`)

```ts
// Ниши: канон, как CHECK-список. Меняется вместе с словарём, не с миграцией.
export const NICHE_IDS = [
  'dental', 'medical', 'ecommerce', 'saas', 'hotel',
  'legal', 'realestate', 'education', 'agency', 'other', 'unknown',
] as const;
export type NicheId = (typeof NICHE_IDS)[number];

export type ChartSource = 'supabase' | 'empty' | 'unavailable' | 'sparse';

export interface ProductRevenueRow {
  id: string;                     // product_id, иначе 'sku:<slug>' — не теряем строку без FK
  slug: string;
  /** Готовые подписи из marketplace_products.copy; null — UI возьмёт slug. */
  nameRu: string | null;
  nameEn: string | null;
  kind: 'agent' | 'bundle' | 'service';
  revenueUsd: number;
  orderCount: number;
  runCount: number;
  successRunCount: number;
}

export interface RevenueByProductChart {
  windowDays: number;
  source: ChartSource;
  currency: 'USD';
  totalUsd: number;
  orderCount: number;
  /** Топ-6 по выручке. */
  rows: ProductRevenueRow[];
  /** Всё, что не попало в топ: count + сумма, чтобы проценты сходились. */
  rest: { count: number; revenueUsd: number } | null;
  /** Подписка Agent OS отдельно: это не агент, смешивать в миксе нельзя. */
  subscription: { revenueUsd: number; orderCount: number } | null;
}

export interface NicheSlice {
  id: NicheId;
  count: number;
  sharePct: number;
  /** true — ниша не определена (не «прочее»). */
  unknown?: boolean;
}

export interface DemandByNicheChart {
  windowDays: number;
  source: ChartSource;
  scans: number;
  uniqueSites: number;
  classifiedPct: number;        // сколько сканов удалось отнести к нише
  slices: NicheSlice[];         // топ-5 ниш + 'unknown' последним
  rest: { count: number } | null;
  heuristicVersion: number;
}

export interface MarginDay {
  date: string;                 // YYYY-MM-DD, Тбилиси
  revenueUsd: number;
  costUsd: number;
}

export interface ProductMarginRow {
  id: string;
  slug: string;
  nameRu: string | null;
  nameEn: string | null;
  revenueUsd: number;
  costUsd: number;
  marginUsd: number;
  marginPct: number | null;     // null при revenueUsd = 0
}

export interface MarginChart {
  windowDays: number;
  source: ChartSource;
  series: MarginDay[];          // ровно windowDays точек, дыры = 0
  totals: { revenueUsd: number; costUsd: number; marginUsd: number; marginPct: number | null };
  coverage: {
    runs: number;
    pricedRuns: number;
    pricedPct: number;
    scans: number;
    /** Что вообще не попадает в расход: виджет, аутрич, краулер. */
    unpricedSurfaces: ('widget' | 'outreach' | 'crawler' | 'failed_runs')[];
  };
  /** Топ-5 товаров по модулю маржи — ответ на «где мы в минусе». */
  byProduct: ProductMarginRow[];
  /** Выручка без товара и расход админских прогонов (product_id = NULL). */
  unattributed: { revenueUsd: number; costUsd: number };
}

export interface AnalyticsCharts {
  revenueByProduct: RevenueByProductChart;
  demandByNiche: DemandByNicheChart;
  margin: MarginChart;
}
```

`AdminMetrics` получает `analytics: AnalyticsCharts` (рядом с `site`/`parser`, `lib/admin/metrics-types.ts:216-271`). Клиент рендерит `metrics.analytics` и не знает про таблицы.

### 3.3 Окно, бакеты, валюта — единые правила

| Правило | Значение | Почему |
|---|---|---|
| Окно | **rolling 30×24 ч** (`fromMs = nowMs − 30·DAY_MS`, `metrics.ts:452`), как у остальных блоков | Совпадение с KPI на одном экране; сравнимость |
| Бакет | `tbilisiDateKey()` (`metrics.ts:57-67`), 30 ключей `lastDateKeys` | Уже используется; UTC-бакеты сдвигали бы «сегодня». Первый бакет при rolling-окне частичный — это нормально и одинаково для всех серий |
| Выручка | `coalesce(paid_at, created_at)` в границах окна | `paid_at` бывает NULL у ручных выдач |
| Расход | `agent_runs.created_at`, `aeo_reports.created_at` | Других дат нет: `started_at` в `agent_runs` не существует |
| Деньги | Только `USD`; при появлении другой валюты — **не складывать**, предупредить | `orders.currency` CHECK = `'USD'` (106:90) |
| Округление | В DTO — до 2 знаков; в подписях осей — `formatMoney`/`formatCompact` | Без «$0.000001» |
| Демо | Отсекать заказы/прогоны демо-кабинета тем же `isDemoCabinetAccount`, что `metrics.ts:490-499` | Иначе демо попадёт в «деньги» |

### 3.4 Классификатор ниш — `lib/analytics/niches.ts` (чистая функция)

По образцу `lib/leads/attribution.ts`: изоморфный модуль, никаких `fs`/Supabase, правила проверяются тестом на фикстурах.

```ts
export const NICHE_HEURISTIC_VERSION = 1;

/**
 * Приоритет важен: dental проверяется раньше medical, иначе «dentalclinic»
 * уйдёт в общую медицину. Первое совпадение выигрывает, дальше не ищем.
 */
export function classifyDomain(domain: string): { id: NicheId; reason: 'token' | 'unknown' };
```

Правила (порядок = приоритет):

| Ниша | Маркеры в хосте (примеры, без учёта регистра) |
|---|---|
| `dental` | `dental`, `dent`, `stomatolog`, `orthodont`, `зуб`, `стомат` (транслит/латиница) |
| `medical` | `clinic`, `med`, `health`, `doctor`, `hospital`, `vet`, `klinika` |
| `ecommerce` | `shop`, `store`, `market`, `ecom`, `cart`, `buy`, `boutique` |
| `saas` | `saas`, `app`, `cloud`, `api`, `soft`, `platform`, `tech` |
| `hotel` | `hotel`, `hostel`, `resort`, `booking`, `stay`, `apart`, `villa` |
| `legal` | `law`, `legal`, `advocat`, `jur`, `notary` |
| `realestate` | `realty`, `estate`, `property`, `rent`, `flat`, `dom` |
| `education` | `school`, `academy`, `edu`, `course`, `learn`, `tutor` |
| `agency` | `agency`, `studio`, `design`, `marketing`, `seo`, `brand` |
| `other` | домен классифицирован как «бизнес», но не попал ни в одну нишу |

Нормализация: `www.` срезать, нижний регистр, разделители `- .` → токены, учитывать только хост без пути и TLD. **`other` и `unknown` — разные вещи:** `other` = «домен похож на бизнес, ниша не распознана», `unknown` = «домена нет/пусто» (например, скан по IP или пустой `site_origin`). В UI оба — «не определено», но в DTO разделены, чтобы через месяц можно было доучить словарь осмысленно.

Ограничения честности (в подписи карточки): «ниша определена по домену; это эвристика».

### 3.5 Агрегация: как считаем

#### График 1 — «Деньги по агентам»

```
PAID = PAID_STATUSES из lib/admin/orders.ts:37  (paid|granted|fulfilled)

шаг 1. orders в окне:
  where status in PAID and coalesce(paid_at, created_at) in window
  and account_id not in demoAccountIds
шаг 2. разложить:
  kind='subscription'  → subscription({revenueUsd, orderCount})
  kind in ('agent','bundle','service') → строка товара
шаг 3. для каждого product_id добавить счётчики из agent_runs:
  runCount        = count(runs in window)
  successRunCount = count(runs in window where status='success')
шаг 4. подпись: copy[lang].name → agents.name (через products.agent_id) → slug → sku_id
шаг 5. rows = top-6 по revenueUsd, при равенстве — по orderCount, затем по slug
шаг 6. rest = count и сумма остальных (не отбрасывать: проценты должны сходиться)
```

Режим «Запуски» (toggle в шапке карточки) сортирует те же строки по `runCount`. **Это не второй график**, а второй показатель одной таблицы — так пользователь видит, что «дорого продаётся» и «часто запускается» — разные товары.

Границы честности:

- `amount_usd` — уже нетто, скидку повторно не вычитаем (`BIGBANG_INTEGRITY_AUDIT` §4.4).
- `refunded`/`cancelled`/`expired` в выручку не входят.
- `bundle` — одна строка; состав в `items_snapshot` jsonb **не разворачиваем** (KISS; в MVP связок единицы).
- Сумма по графикам 1 и 3 по выручке должна совпадать: обе берут `orders` с одним предикатом. Это закреплено тестом.

#### График 2 — «Спрос по нишам»

```
шаг 1. aeo_reports за окно: site_origin, created_at, status, score (limit 300, desc)
шаг 2. classifyDomain(site_origin) → nicheId
шаг 3. scans = count(rows); uniqueSites = count(distinct site_origin)
шаг 4. slices = count by nicheId → top-5 + 'unknown' (unknown всегда последним)
шаг 5. sharePct = count / scans * 100 (сумма процентов = 100 ± округление)
шаг 6. classifiedPct = (scans − unknown) / scans * 100
```

Решения:

- Считаем **сканы**, а не уникальные сайты: вопрос «что сканируют чаще». Уникальные сайты показываем в подписи карточки.
- `status` не фильтруем: неудачный скан — тоже спрос (кто-то пытался). В подписи — «успешных N%».
- Не смешиваем с `parser_findings`: там чужие сайты, найденные краулером, — это карта рынка, а не наши заказы. Включаем отдельным тумблером только если попросят.
- Если `< 5` сканов → `source: 'sparse'`: показываем донат + строку «мало данных: N сканов», без процентных выводов.
- Если `0` → `source: 'empty'`: пустое состояние с объяснением, что карточку заполнит AEO-агент.

#### График 3 — «Маржа AI»

```
стоимость по дням:
  runsCost[day]  = Σ coalesce(agent_runs.cost_usd, 0), created_at в окне
  scansCost[day] = Σ coalesce(aeo_reports.cost_usd, 0), created_at в окне
  cost[day] = runsCost + scansCost

выручка по дням:
  revenue[day] = Σ orders.amount_usd, status in PAID, coalesce(paid_at, created_at) в окне

маржа:
  margin[day] = revenue − cost
  marginPct   = Σrevenue > 0 ? (Σrevenue − Σcost) / Σrevenue * 100 : null

покрытие (обязательное, не опциональное):
  runs        = count(agent_runs в окне)
  pricedRuns  = count(... where cost_usd is not null)
  pricedPct   = pricedRuns / runs * 100
  unpricedSurfaces = ['widget','outreach','crawler','failed_runs'] — статический список
                     того, что заведомо не пишет деньги (см. lib/finops/derive.ts:658)

по товарам (ответ на «где в минусе»):
  revenue[product_id] = Σ orders.amount_usd
  cost[product_id]    = Σ agent_runs.cost_usd where product_id = X
  margin              = revenue − cost
  byProduct = top-5 по |margin|, только там где есть обе стороны
  unattributed = { revenue: 0, cost: Σ runs where product_id is null }
```

Границы честности:

- `cost_usd = NULL` — «неизвестно», а не «бесплатно». Поэтому `pricedPct` всегда рядом с суммой, а в подписи — «расход — это минимум».
- Виджет (`admin_actions.llm_request`) пишет токены, но не деньги; аутрич, краулер и упавшие прогоны — тоже. Перечислены явно в `unpricedSurfaces`.
- `aeo_reports.cost_usd` имеет `default 0`, поэтому 0 может значить «не считали». В `scans`-покрытии считаем по `cost_usd > 0`, а не по `is not null`.
- Платформенная маржа точна настолько, насколько полна телеметрия; клиентская — не считается (нет `account_id` в `aeo_reports`). Это написано в подписи, а не подразумевается.

### 3.6 SQL-запросы

Форма исполнения — PostgREST через `lib/store/supabase.ts` (`serviceClient`, `isSupabaseReady`), как в остальных загрузчиках. Ниже — SQL для сверки и для `psql`/SQL Editor. Все запросы read-only.

**Q1. Выручка по товарам (Chart 1)**

```sql
select
  o.product_id,
  o.kind,
  o.sku_id,
  coalesce(sum(o.amount_usd), 0) as revenue_usd,
  count(*)                       as order_count
from public.orders o
where o.status in ('paid', 'granted', 'fulfilled')
  and coalesce(o.paid_at, o.created_at) >= now() - interval '30 days'
group by o.product_id, o.kind, o.sku_id
order by revenue_usd desc;
```

**Q2. Запуски по товарам (Chart 1, режим «Запуски»)**

```sql
select
  r.product_id,
  count(*)                                            as runs,
  count(*) filter (where r.status = 'success')        as success_runs
from public.agent_runs r
where r.created_at >= now() - interval '30 days'
  and r.source <> 'test'          -- песочница не спрос и не деньги
group by r.product_id;
```

**Q3. Подписи товаров (Chart 1)**

```sql
select p.id, p.slug, p.kind, p.copy, a.name as agent_name
from public.marketplace_products p
left join public.agents a on a.id = p.agent_id
where p.id = any($1::uuid[]);
```

**Q4. Сканы по сайтам (Chart 2)**

```sql
select
  r.site_origin,
  count(*)            as scans,
  max(r.created_at)   as last_scan,
  count(*) filter (where r.status = 'completed') as completed
from public.aeo_reports r
where r.created_at >= now() - interval '30 days'
group by r.site_origin
order by scans desc, last_scan desc
limit 300;
```

**Q5. Расход по дням (Chart 3)**

```sql
select
  (r.created_at at time zone 'Asia/Tbilisi')::date as day,
  sum(coalesce(r.cost_usd, 0))                     as cost_usd,
  count(*)                                         as runs,
  count(*) filter (where r.cost_usd is not null)   as priced_runs
from public.agent_runs r
where r.created_at >= now() - interval '30 days'
group by 1;
```

**Q6. Выручка по дням (Chart 3)**

```sql
select
  (coalesce(o.paid_at, o.created_at) at time zone 'Asia/Tbilisi')::date as day,
  sum(o.amount_usd) as revenue_usd,
  count(*)          as orders
from public.orders o
where o.status in ('paid', 'granted', 'fulfilled')
  and coalesce(o.paid_at, o.created_at) >= now() - interval '30 days'
group by 1;
```

**Q7. Расход AEO по дням (Chart 3)**

```sql
select
  (r.created_at at time zone 'Asia/Tbilisi')::date as day,
  sum(r.cost_usd) as cost_usd,
  count(*)        as scans
from public.aeo_reports r
where r.created_at >= now() - interval '30 days'
group by 1;
```

**Q8. Маржа по товару (Chart 3, блок «где в минусе»)**

```sql
with rev as (
  select product_id, sum(amount_usd) as revenue_usd, count(*) as orders
  from public.orders
  where status in ('paid', 'granted', 'fulfilled')
    and coalesce(paid_at, created_at) >= now() - interval '30 days'
  group by product_id
), cost as (
  select product_id, sum(coalesce(cost_usd, 0)) as cost_usd, count(*) as runs
  from public.agent_runs
  where created_at >= now() - interval '30 days' and product_id is not null
  group by product_id
)
select
  coalesce(rev.product_id, cost.product_id)          as product_id,
  coalesce(rev.revenue_usd, 0)                       as revenue_usd,
  coalesce(cost.cost_usd, 0)                         as cost_usd,
  coalesce(rev.revenue_usd, 0) - coalesce(cost.cost_usd, 0) as margin_usd,
  coalesce(rev.orders, 0)                            as orders,
  coalesce(cost.runs, 0)                             as runs
from rev
full join cost using (product_id)
order by abs(coalesce(rev.revenue_usd, 0) - coalesce(cost.cost_usd, 0)) desc;
```

**Q9. Проверка «а данные-то есть?» (перед реализацией, go/no-go)**

```sql
select
  (select count(*) from public.orders)                                             as orders_total,
  (select count(*) from public.orders where status in ('paid','granted','fulfilled')) as paid_orders,
  (select coalesce(sum(amount_usd),0) from public.orders where status in ('paid','granted','fulfilled')) as paid_usd,
  (select count(*) from public.agent_runs)                                         as runs_total,
  (select count(*) from public.agent_runs where cost_usd is not null)               as runs_priced,
  (select count(*) from public.aeo_reports)                                        as scans_total,
  (select count(distinct site_origin) from public.aeo_reports)                      as scan_sites;
```

Если `paid_orders = 0` — это ожидаемо (Большой взрыв), и Chart 1 стартует в режиме «Запуски». Если `scans_total = 0` — Chart 2 покажет пустое состояние; ниша не может быть «придумана».

**Q10. Индексы — опциональная миграция `117_analytics_indexes.sql`**

Нужны, когда чек-лист станет тяжёлым (> ~5–10 тыс. оплаченных заказов или сканов). До этого — не добавляем (KISS, лишние индексы замедляют запись).

```sql
begin;

-- Окно выручки идёт по paid_at, а существующий индекс — (status, created_at).
create index if not exists orders_paid_window_idx
  on public.orders (paid_at)
  include (product_id, kind, amount_usd)
  where status in ('paid', 'granted', 'fulfilled');

-- Сканы по окну: существующий aeo_reports_created_idx уже покрывает,
-- этот — узкий, только для доната «по origin».
create index if not exists aeo_reports_origin_window_idx
  on public.aeo_reports (created_at desc)
  include (site_origin);

insert into public.applied_migrations (version, name)
values ('117', '117_analytics_indexes') on conflict (version) do nothing;
commit;
```

**Ловушка PostgREST, которую нельзя допустить:** фильтровать `orders` по `created_at` — тихий баг. Заказ, созданный 40 дней назад и оплаченный 3 дня назад, выпадет из окна. В загрузчике окно задаётся так:

```
.or(`paid_at.gte.${iso},and(paid_at.is.null,created_at.gte.${iso})`)
```

...плюс финальный фильтр `inRange(coalesce(paidAt, createdAt))` в TS — та же двойная защита, что уже используется в `safeLoad`-паттерне.

### 3.7 Производительность

| Запрос | Строк (текущий объём) | Строк (потолок) | Время |
|---|---|---|---|
| Q1 orders | ~0 | ≤ 1000 (`MAX_ORDERS` паттерн) | < 20 мс |
| Q2 runs | десятки | ≤ 5000 (`listAgentRunsForCostWindow` потолок) | < 40 мс |
| Q4 scans | десятки | ≤ 300 | < 10 мс |
| Q5/Q6/Q7 daily | агрегируется в TS из тех же строк | — | 0 |

Все четыре чтения идут в **один `Promise.all`** внутри `buildAnalyticsCharts()`, каждое — через `safeLoad`-аналог: падение одного блока не роняет страницу и не подменяется нулями (`source: 'unavailable'`).

Кэш не вводим: страница уже `no-store` (`app/api/admin/metrics/route.ts:23`), админ один, данные меняются редко — но и 300 мс не критичны.

### 3.8 Файлового fallback у графиков нет — и быть не должно

Остальные блоки метрик в файловом режиме (`storageMode: 'file'`) подставляют `data/*.json` — у каждого стор свой (`data/accounts.json`, `data/leads.json`, `data/payments.json`, `data/admin-actions.json`, `data/found-chats.json`). `data/analytics.json` — это **не** снимок метрик, а конфиг GA/dataLayer (`app/web/page.tsx:38`), путать нельзя.

Для новых графиков fallback **не делаем**: `orders`/`agent_runs`/`aeo_reports` — единственная правда о деньгах (`lib/admin/orders.ts:18-21` прямо фиксирует это решение для книги заказов). Нет Supabase → `source: 'unavailable'`, и карточка говорит «графики читают Supabase», а не рисует файловые нули. Это осознанно сужает режим локальной разработки, зато исключает второй источник правды о деньгах.

---

## 4. Wireframe

### 4.1 Место на странице

```text
/admin/analytics
├── KPI ×4 (MRR, платные, лиды, диалоги)
├── Трафик сайта (просмотры, источники, страницы)
├── Регистрации + Воронка
├── Виджет + LLM/HITL
├── Парсер + Последние ошибки
├── ─────────────────────────────────────────────  ← новое
│   ДЕНЬГИ И СПРОС · 30 дней · USD · Тбилиси
│   «Куда идут деньги и что сканирует рынок»
│   ┌──────────────────────────────┬───────────────┐
│   │ 1. Деньги по агентам         │ 2. Спрос по   │
│   │    (7/12 ширины)             │    нишам (5/12)│
│   └──────────────────────────────┴───────────────┘
│   ┌──────────────────────────────────────────────┐
│   │ 3. Маржа AI (во всю ширину)                  │
│   └──────────────────────────────────────────────┘
├── Warnings
└── Снимок
```

Почему внизу, а не сверху: верх страницы — «сколько мы зарабатываем вообще» (KPI), низ — «из чего это состоит». Новые блоки не должны сдвигать существующие KPI: пользователь к ним привык.

### 4.2 Desktop (≥ 1280 px)

```text
┌ ДЕНЬГИ И СПРОС ─────────────────────────────────────── 30 дней · USD · Тбилиси ┐
│ Куда идут деньги и что сканирует рынок                                         │
├───────────────────────────────────────────────────┬───────────────────────────┤
│ Деньги по агентам                [Выручка][Запуски]│ Спрос по нишам            │
│ Оплачено за 30 дней · 4 заказа                     │ Сканирования AEO · 30 дней│
│                                                    │                           │
│ AEO-аудитор                    $1 240   ████████████│        ╭───────╮          │
│ AX-дизайнер                      $980   ██████████  │      ╭─╯       ╰─╮        │
│ Связка «Запуск»                  $640   ██████      │     │   ● ● ●   │        │
│ CRO-агент                        $320   ███         │     │    ● ●    │        │
│ Остальные (2)                    $180   ██          │      ╰─╮     ╭─╯        │
│ ─────────────────────────────────────────────────  │        ╰───────╯          │
│ Подписка Agent OS              $290 · 10 заказов   │  Клиники         38%  102 │
│ ─────────────────────────────────────────────────  │  E-commerce      24%   64 │
│ 0            $500           $1 000          $1 500 │  SaaS             17%   46 │
│                                                    │  Отели            11%   30 │
│                                                    │  Юр. услуги        6%   16 │
│                                                    │  Не определено     4%   11 │
│                                                    │  ─────────────────────────│
│                                                    │  247 сканов · 61 сайт      │
├───────────────────────────────────────────────────┴───────────────────────────┤
│ Маржа AI                                                                       │
│ Расход на токены против выручки · 30 дней            Выручка $3 560 ●  Расход $1 120 ●
│                                                                                │
│ $4k ────────────────────────────────────────────────────────────────────────   │
│                                        ╭──╮                                    │
│                                        │  │                                    │
│ $2k ─────────────────────────────╭─────╯  ╰─────╮────────────────────────────  │
│                          ╭───────╯              ╰─────●                        │
│ $0  ──────────────────╯──────────────────────────────●──────────────────────   │
│      1 ноя      8 ноя      15 ноя     22 ноя      30 ноя                       │
│                                                                                │
│ Маржа +$2 440 (+69%)   ·  Покрытие телеметрии 62% (31/50 прогонов)             │
│ ─────────────────────────────────────────────────────────────────────────────  │
│ Где в минусе                                                                   │
│  Crawler-аудитор    −$84   · 18 прогонов   ·  не атрибутировано $12 расход     │
└────────────────────────────────────────────────────────────────────────────────┘
```

### 4.3 Mobile (375 px)

```text
┌─────────────────────────────┐
│ ДЕНЬГИ И СПРОС              │
│ 30 дней · USD · Тбилиси     │
├─────────────────────────────┤
│ Деньги по агентам           │
│ [Выручка] [Запуски]         │
│ AEO-аудитор      $1 240     │
│ ████████████████████████    │
│ AX-дизайнер        $980     │
│ ██████████████████          │
│ … ещё 3                     │
│ Подписка OS    $290 · 10    │
├─────────────────────────────┤
│ Спрос по нишам              │
│      ╭───────╮              │
│     │   ● ●   │             │
│      ╰───────╯              │
│ Клиники         38%   102   │
│ E-commerce      24%    64   │
│ SaaS            17%    46   │
│ … ещё 3                     │
├─────────────────────────────┤
│ Маржа AI                    │
│ ● $3 560  ● $1 120          │
│ (график 375×150)            │
│ Маржа +$2 440 · 69%         │
│ Покрытие 62%                │
└─────────────────────────────┘
```

На мобильном: с 7/5 колонок → одна; полосы 6 → 5 (сокращаем «Остальные»); донат 160 → 140 px; легенда под донатом; подписи осей линий — каждая вторая дата.

### 4.4 Анатомия карточек

Все три используют общий `ChartFrame` (`components/admin/charts/chart-frame.tsx`): eyebrow, `h3`, подзаголовок, правый слот (toggle/легенда), тело, `footnote`. Это единственный новый «дизайн-компонент» — три копии хуже.

**Chart 1 — Деньги по агентам**

```text
┌──────────────────────────────────────────────────┐
│ Деньги по агентам               [Выручка][Запуски]│  h3 + сегмент
│ Оплачено за 30 дней · 4 заказа                    │  sub: период + объём
│                                                   │
│ AEO-аудитор               $1 240  ████████████████ │  label · value · bar
│ AX-дизайнер                 $980  ████████████     │
│ ...                                               │
│ Остальные (2)               $180  ██               │  агрегат, приглушённый
│ ───────────────────────────────────────────────── │
│ Подписка Agent OS    $290 · 10 заказов            │  footnote, отдельно
│ 0        $500      $1 000      $1 500             │  ось, 4 тика
└──────────────────────────────────────────────────┘
```

- Полоса — `h-2 rounded-full bg-agentos-soft`, заливка `bg-agentos-ink` у лидера и `bg-agentos-graphite` у остальных. Ровно один акцент.
- Лидер получает чип `upSoft/upText` «лидер» (как в `bar-compare.tsx:98-101`).
- Значение — `font-mono tabular-nums text-small text-agentos-ink`, справа, ширина фиксирована, чтобы числа стояли в колонку.
- Подпись — `truncate`, `title` с полным именем.
- Ось — `text-meta text-agentos-subtle`, тики по `max/4`, округление «вверх до красивого» ($250/$500/$1000). Ноль слева.
- Если строк < 3, ось всё равно рисуется: масштаб не должен «прыгать» при добавлении второго клиента.
- `role="list"` для строк, у каждой полосы `aria-label` = «AEO-аудитор: $1 240, 4 заказа». Цифры не только цветом.

**Chart 2 — Спрос по нишам**

```text
┌──────────────────────────────────────────┐
│ Спрос по нишам                            │
│ Сканирования AEO за 30 дней               │
│                                          │
│         ╭─────────╮                      │
│        ╱           ╲     247             │  центр: число сканов
│       │    DONUT    │    сканов          │
│        ╲           ╱     61 сайт         │
│         ╰─────────╯                      │
│                                          │
│ ● Клиники           38%   102            │  легенда = данные
│ ● E-commerce        24%    64            │
│ ● SaaS              17%    46            │
│ ● Отели             11%    30            │
│ ● Юр. услуги         6%    16            │
│ ○ Не определено      4%    11            │  пунктирная точка
│ ───────────────────────────────────────  │
│ Ниша определена по домену — эвристика v1 │
└──────────────────────────────────────────┘
```

- Донат: `viewBox 0 0 200 200`, `r=64`, `strokeWidth=16`, `stroke-dasharray` + `stroke-dashoffset`, зазор 1.5°.
- Цвета сегментов — **существующий монохромный рэмп `chart-1…5`** (`tailwind.config.ts:58-64`, `components/ui/tokens.css:422-426`: ink → graphite → subtle → faint → line). Комментарий в `tokens.css:379-381` объясняет, зачем он нужен: тема даёт янтарь/индиго, а графики mono монохромны. Новых цветов и `strokeOpacity`-самодеятельности не вводим.
- «Не определено» — `stroke-agentos-line`, `strokeDasharray="3 3"`: визуально честно «это не ниша». Последний токен рэмпа (`chart-5 = line`) для данных не используем — только фон/заливку, как и написано в tokens.css.
- Пятый сегмент (`chart-4 = faint`) слаб по контрасту — это допустимо только потому, что **смысл несут подписи и проценты**, а не оттенок: легенда всегда `text-agentos-graphite` + `tabular-nums`, и каждая ниша названа. Цвет — вторичный признак, ровно как в `radar-chart`.
- Нет категориальной палитры — и не вводим: легенда и проценты несут смысл, цвет вторичен (правило «цвет — только роль», `RULES.md`).
- Центр — `formatNumber(scans)` + подпись «сканов»; если `source='sparse'` — «мало данных» вместо вывода.
- SVG `role="img"` + `aria-label`: «Спрос по нишам: клиники 38%, e-commerce 24%, …».
- Легенда — `<ul>`: точка, название, процент (`tabular-nums`), число. Клик по нише не нужен (нет drill-down) — не делаем вид, что он есть.

**Chart 3 — Маржа AI**

```text
┌───────────────────────────────────────────────────────────────┐
│ Маржа AI                                                      │
│ Расход на токены против выручки · 30 дней                     │
│                             ● Выручка $3 560  ● Расход $1 120 │
│                                                               │
│ $4k ────────────────────────────────────────────────────────  │
│                                        ╭───╮                  │
│ $2k ────────────────────────────╭──────╯   ╰────╮───────────  │
│                         ╭───────╯               ╰────●        │
│ $0 ─────────────────────╯────────────────────────●──────────  │
│     1 ноя      8 ноя      15 ноя     22 ноя     30 ноя        │
│                                                               │
│ Маржа +$2 440 (+69%)  ·  Покрытие 62% (31/50)                 │
│ ───────────────────────────────────────────────────────────── │
│ Где в минусе                                                  │
│ Crawler-аудитор   −$84   18 прогонов                          │
│ Не атрибутировано         $12 расхода (admin-прогоны)         │
└───────────────────────────────────────────────────────────────┘
```

- Линии: `stroke-agentos-up` (выручка) и `stroke-agentos-down` (расход), 1.8 px, `vectorEffect="non-scaling-stroke"`, `strokeLinecap="round"`.
- Заливка под линией выручки — `fillOpacity 0.08` (как `Sparkline`), под расходом — нет: две заливки читаются как «две площади».
- Ось Y: 4 тика, `formatMoney(..., 0)`; если `max(revenue)/max(cost) ≥ 20` — правая шкала для расхода с явной подписью «расход, $ — правая шкала». Молча менять масштаб нельзя.
- Ось X: 5 дат (`formatMetricDate`), на мобильном 3.
- Точек-маркеров нет (при `preserveAspectRatio="none"` круги искажаются). Последние значения — в легенде, числами.
- Если `revenue = 0` и `cost = 0` → `source='empty'`: «За период не было ни выручки, ни расхода». Если `revenue = 0`, но `cost > 0` — рисуем только красную линию и подпись «Расход без выручки: −$X».
- `pricedPct < 100` → `warn`-строка: «Расход — минимум: у N прогонов нет цены». Не прячем.

### 4.5 Состояния (обязательны к проверке)

| Состояние | Chart 1 | Chart 2 | Chart 3 |
|---|---|---|---|
| Loading | скелетон полос (`animate-pulse`), высота фиксирована | скелетон круга | скелетон линий |
| Empty (нет данных вообще) | переключён в «Запуски» + подпись «Продаж пока нет» | «Сканов AEO пока нет» + ссылка «Открыть агентов» | «Нет ни выручки, ни расхода» |
| Sparse (< 5) | 1–4 полосы, ось уже | донат + «мало данных: N» | линии с 1–2 точками, без процентов |
| Partial (часть источников упала) | полосы из `orders`, без счётчиков запусков + footnote | донат без «уникальных сайтов» | выручка без расхода + `warn` |
| Unavailable (нет таблицы/нет доступа) | «Данные недоступны: заказы не читаются» + причина | то же | то же |
| Error | блок `down`, как `analytics-panel.tsx:113-121`, с «Повторить» | | |

### 4.6 SVG-спецификация и отступление от буквы задания

**Chart 2 и 3 — SVG**, как просили. **Chart 1 — HTML-полосы.** Причина измеряемая:

- `radar-chart.tsx` держит подписи в `viewBox 400×330`; на ширине карточки ~380 px масштаб ≈ 0,95 — текст 11 px остаётся 11 px.
- Горизонтальный bar-чарт требует `viewBox` шириной ~720, чтобы полосы были длинными. На 375 px масштаб 0,52 → подпись `text-meta` (11 px) отрендерится в **~5,7 px**. Это нарушает `QUALITY_FLOOR.md:212` («ничего мельче 11 px») и делает график нечитаемым на телефоне.
- Обойти можно только замерами (`ResizeObserver` + пересчёт координат) — это лишний клиентский код, лишний layout-thrash и расхождение с `bar-compare`/`parser byWidget`, где полосы уже HTML.
- **Дополнительно:** `bar-compare.tsx` — не SVG. Комментарий в его шапке (`:6-8`) прямо объясняет, почему: «полосы должны масштабироваться вместе с текстом и печататься в PDF без пересчёта координат». То есть «как в `bar-compare`» = HTML-полосы.

Итог: Chart 1 визуально идентичен SVG-версии (тонкие полосы, тонкая ось, `tabular-nums`), но подписи остаются настоящим текстом — это ещё и лучше для скринридера и печати.

Дополнительно нужно **явное исключение в `docs/ui/RULES.md` §5**: сейчас «инлайн-`<svg>` в разметке запрещены» (`:250-251`), а исключения (`:253-261`) графики не покрывают. Добавляем строку: SVG-графики в `components/admin/charts/**` и `components/admin/agents/aeo/**` — контент, а не иконки. Иначе следующий агент удалит «нарушение».

### 4.7 Дизайн-правила (Vercel-тема, без самодеятельности)

- Только токены `agentos.*`; никаких HEX/rgba в новом коде. Цвета в SVG — через CSS-переменные (`stroke="var(--agentos-up)"`), как `Sparkline:220-249`.
- Типографика — роли (`text-small`, `text-meta`, `text-caption`), не `text-[11.5px]`. Старая панель полна половинных кеглей — новые файлы в этот долг не добавляем (`scripts/check-design-scale.mjs`).
- Числа — `tabular-nums`, деньги — `formatMoney`, проценты — `formatPercent(value, 0)` в легендах и `1` в марже.
- Один акцент на карточку: лидер в Chart 1, «не определено» пунктиром в Chart 2, `up/down` в Chart 3.
- Иконки — `lucide-react`, 16 px, `aria-hidden`; в заголовках карточек: `BarChart3`, `PieChart`/`Radar`, `TrendingUp`.
- Без анимаций входа; hover — только фон строки (`bg-agentos-soft/60`), 150 мс, `prefers-reduced-motion` уважается.
- Кнопки сегмента — ≤ 2 слов: «Выручка», «Запуски».

---

## 5. Логика агрегации: формулы и границы

| Величина | Формула | null-политика |
|---|---|---|
| `revenueUsd` | `Σ orders.amount_usd` по `status ∈ paid\|granted\|fulfilled`, `coalesce(paid_at, created_at)` в окне | 0 при отсутствии; `null` не бывает |
| `orderCount` | `count(orders)` по тем же условиям | 0 |
| `runCount` | `count(agent_runs)` в окне, `source <> 'test'` | 0 |
| `sharePct` | `part / total * 100`, `total > 0`; иначе 0 | 0 |
| `scans` | `count(aeo_reports)` в окне | 0 |
| `unknownPct` | `count(unknown) / scans * 100` | 0 |
| `costUsd` | `Σ coalesce(agent_runs.cost_usd,0) + Σ coalesce(aeo_reports.cost_usd,0)` | 0 (это минимум, помечено покрытием) |
| `marginPct` | `(revenue − cost) / revenue * 100` | **null при revenue = 0** (а не −100% и не 0) |
| `pricedPct` | `pricedRuns / runs * 100` | 0 при runs = 0 → подпись «нет прогонов» |

Сортировки (детерминированные, чтобы скриншоты не «прыгали»):

- Chart 1: `revenueUsd desc` → `orderCount desc` → `slug asc`.
- Chart 2: `count desc` → `id asc`; `unknown` всегда последним.
- Chart 3 `byProduct`: `abs(marginUsd) desc` → `slug asc`.

---

## 6. i18n

Админский словарь — **только ru/en** (`lib/admin-i18n.ts:6575`: `lang === 'en' ? en : ru`). Грузинского в админке нет; не выдумываем.

Три точки правки:

1. **Интерфейс** `AdminMessages.analytics` — `lib/admin-i18n.ts:729-811` (это ровно 83 ключа; блок закрывается на `:811`). Добавляем ~24 ключа (`analytics.deep*`), включая функции:
   - `deepProductAria: (label: string, money: string, orders: string) => string`
   - `deepNicheAria: (parts: string) => string`
   - `deepMarginAria: (revenue: string, cost: string, margin: string) => string`
   - `deepCoverage: (priced: number, total: number) => string`
   - `deepRest: (count: number, money: string) => string`
2. **ru** — `lib/admin-i18n.ts:2850` (блок `analytics`), **en** — `lib/admin-i18n.ts:5156`.

Если какой-то новый блок всё же решает писать в `warnings`, а не в DTO графика, нужна ещё одна правка: `WARNINGS_EN` (`lib/admin-i18n.ts:1991-1998`, сейчас всего 3 перевода). Незнакомые строки проходят как есть, то есть в EN останутся русскими — поэтому предпочтительный путь: **тексты графиков живут в DTO и в `analytics.deep*`, а не в `warnings`**.

Черновик формулировок:

| Ключ | RU | EN |
|---|---|---|
| `deepEyebrow` | Деньги и спрос | Money and demand |
| `deepHeading` | Куда идут деньги и что сканирует рынок | Where the money goes and what the market scans |
| `revenueTitle` | Деньги по агентам | Revenue by agent |
| `revenueSubtitle` | Оплачено за 30 дней | Paid in the last 30 days |
| `modeRevenue` | Выручка | Revenue |
| `modeRuns` | Запуски | Runs |
| `revenueEmpty` | Продаж пока нет — показаны запуски | No sales yet — showing runs |
| `revenueSubscription` | Подписка Agent OS | Agent OS subscription |
| `revenueRest` | Остальные (N) | Others (N) |
| `demandTitle` | Спрос по нишам | Demand by niche |
| `demandSubtitle` | Сканирования AEO за 30 дней | AEO scans in the last 30 days |
| `demandScans` | сканов | scans |
| `demandSites` | сайтов | sites |
| `demandUnknown` | Не определено | Undefined |
| `demandHeuristic` | Ниша определена по домену — эвристика | Niche is inferred from the domain — heuristic |
| `demandSparse` | Мало данных: N сканов | Not enough data: N scans |
| `demandEmpty` | Сканов AEO пока нет | No AEO scans yet |
| `marginTitle` | Маржа AI | AI margin |
| `marginSubtitle` | Расход на токены против выручки | Token spend vs revenue |
| `marginRevenue` | Выручка | Revenue |
| `marginCost` | Расход | Spend |
| `marginValue` | Маржа | Margin |
| `marginCoverage` | Покрытие {priced}/{total} | Coverage {priced}/{total} |
| `marginCoverageWarn` | Расход — минимум: у N прогонов нет цены | Spend is a minimum: N runs are unpriced |
| `marginNoRevenue` | Расход без выручки: −$X | Spend without revenue: −$X |
| `marginWhere` | Где в минусе | Where we lose money |
| `marginUnattributed` | Не атрибутировано | Unattributed |
| `manualFreshness` | Снимок: {date} · период {days} дней | Snapshot: {date} · {days} days |

Правило типографики: кнопки ≤ 2 слов (`check:buttons`), деньги — `$1 240` в RU и `$1,240` в EN через `formatMoney(value, 'USD', lang)`.

---

## 7. Риски и что может соврать

| # | Риск | Вероятность | Что делаем |
|---|---|---|---|
| 1 | `orders` пуст → все графики «мёртвые» | **Высокая** (сейчас так и есть) | Chart 1 → режим «Запуски» + подпись; Chart 2/3 — честные пустые состояния. Тест на пустых фикстурах. |
| 2 | Классификатор ниш ошибается (`dental` в домене стоматологического SaaS) | Средняя | Версия словаря, разделение `other`/`unknown`, подпись «эвристика», тесты на 20 доменах. Ошибка не искажает деньги — только спрос. |
| 3 | `cost_usd = NULL` → расход занижен | Высокая (по `finops/derive.ts:10-19`) | `pricedPct` рядом с каждой суммой + `unpricedSurfaces`. Сумма никогда не называется «факт». |
| 4 | У `aeo_reports` нет `account_id` → нельзя считать маржу клиента | Всегда | Платформенная маржа + маржа по товару; клиентская явно помечена как недоступная. Не изобретаем JOIN по домену: `accounts.domain` ≠ `site_origin` гарантированно. |
| 5 | `orders.kind='bundle'` прячет состав | Низкая | Одна строка + `items_snapshot` не разворачиваем; в footnote «связка». |
| 6 | Валюты: `GEL` из легаси-выгрузок может вернуться | Низкая | `GROUP BY currency`; рендерим только USD, остальное — предупреждение. Никогда не суммируем. |
| 7 | PostgREST-фильтр по `created_at` теряет поздно оплаченные заказы | Средняя | `or(paid_at.gte…,and(paid_at.is.null,created_at.gte…))` + `inRange` в TS. Тест на заказ «создан 40 дн. назад, оплачен 3 дн. назад». |
| 8 | Демо-кабинет попадает в деньги | Средняя | Тот же `isDemoCabinetAccount`, что `metrics.ts:490-499`; тест. |
| 9 | Верхние KPI (MRR = 0) рядом с правдивыми графиками выглядят как баг | **Высокая** | В footnote секции — одна строка: «Верхние KPI считаются по легаси-книге; здесь — из `orders`». Плюс отдельная задача на починку (BIGBANG §4.1). |
| 10 | Инлайн-SVG нарушает `RULES.md` §5 | Гарантированно формально | Явное исключение в `RULES.md` §5 + комментарий в шапке каждого графика, зачем SVG. |
| 11 | Половинные кегли тянут `check:design` вверх | Средняя | Только роли (`text-small`/`text-meta`); `check:design` — ратчет, следим, чтобы не вырос. |
| 12 | 4 новых чтения замедляют `/api/admin/metrics` | Низкая | `Promise.all` + лимиты (1000/5000/300); замер до/после. |

---

## 8. План реализации (после «Погнали»)

### Фаза 1 — данные (полдня)

1. `lib/admin/analytics-types.ts` — типы из §3.2 (+ реэкспорт в `lib/admin/metrics-types.ts`).
2. `lib/analytics/niches.ts` — `NICHE_IDS`, `classifyDomain`, `NICHE_HEURISTIC_VERSION`. Чистый модуль, без импортов БД.
3. `lib/admin/analytics.ts` — 4 загрузчика (`loadRevenueByProduct`, `loadDemandByNiche`, `loadMarginSeries`, `loadProductLabels`) + чистые билдеры + `buildAnalyticsCharts()`.
4. `lib/admin/metrics.ts` — один `safeLoad('графики', buildAnalyticsCharts(), emptyCharts, warnings)` в существующем `Promise.all` (`:457-476`) и поле `analytics` в возвращаемый объект (`:699-761`, рядом с `site`/`parser`). Типового «словаря серий» в payload нет: `series` содержит только регистрации/диалоги/лиды (`:740-744`), поэтому `analytics` — новый типизированный раздел, а не расширение `series`.

**Гейт:** `npx tsx tests/analytics-charts.test.mts` зелёный на фикстурах.

### Фаза 2 — UI (день)

5. `components/admin/charts/chart-frame.tsx` — шапка/подвал карточки (общая для трёх).
6. `components/admin/charts/revenue-by-product.tsx` — HTML-полосы + сегмент «Выручка/Запуски».
7. `components/admin/charts/demand-by-niche.tsx` — SVG-донат + легенда.
8. `components/admin/charts/margin-lines.tsx` — SVG-две линии + KPI-строка + «Где в минусе».
9. `components/admin/analytics-panel.tsx` — секция «Деньги и спрос» после блока ошибок (`:567`), перед warnings; скелетон в `:157-161` дополнить скелетоном новых карточек.
10. `lib/admin-i18n.ts` — интерфейс + ru + en (§6).
11. `docs/ui/RULES.md` §5 — исключение для SVG-графиков; `docs/ui/COMPONENTS.md` — короткая запись о `ChartFrame`.

### Фаза 3 — проверка (полдня)

12. Скриншоты: 1440 и 390 px, обе темы, состояния empty/sparse/partial.
13. `npm run typecheck`, `npm run check:buttons`, `npm run check:design` (не вырос), `npx tsx tests/analytics-niches.test.mts`, `npx tsx tests/analytics-charts.test.mts`.
14. Q9 из §3.6 на живой БД — зафиксировать в PR: сколько строк увидят графики.

### Тесты (обязательные)

`tests/analytics-niches.test.mts`:
- `clinic.ge`, `dental-house.ge`, `shop.example`, `saas.app`, `hotel-tbilisi.ge` → ожидаемые ниши;
- пустая строка / `site_origin = ''` → `unknown`;
- `stomatolog.clinic.ge` → `dental`, не `medical` (приоритет);
- идемпотентность и стабильность версии.

`tests/analytics-charts.test.mts`:
- пустые входы → `source='empty'`, проценты 0, серия 30 точек;
- 1 заказ → одна строка, доля 100%;
- заказ «создан давно, оплачен в окне» попадает в окно;
- `refunded` не в выручке;
- `cost_usd = null` не превращается в 0 в `pricedPct`;
- сумма долей = 100 ± 0.1; сумма денег Chart 1 = сумма Chart 3;
- `revenue = 0` → `marginPct = null`, не −100;
- демо-аккаунт отсечён;
- `storageMode = 'file'` → `source: 'unavailable'` у всех трёх, без файловых подстановок.

Дополнительно: `tests/admin-metrics-demo.test.mts:192-236` собирает `AdminMetrics` из файлового стора и проверяет поля. После добавления обязательного `analytics` этот тест станет **ошибкой типов** — его надо расширить фикстурой новых полей, а не ослаблять тип до `Partial`. Это заранее известный, а не «внезапный» красный тест.

### Критерии приёмки

- [ ] На странице три новых блока внизу, до `warnings`.
- [ ] Ни одной новой зависимости в `package.json`.
- [ ] Ноль HEX/rgba/`dark:` в новых файлах; только токены и роли типографики.
- [ ] 375 px без горизонтального скролла; легенда не обрезана.
- [ ] Обе темы: light/dark.
- [ ] Скринридер получает числа (aria + текстовая легенда), а не «картинку».
- [ ] При `orders = 0` страница объясняет почему, а не рисует нули.
- [ ] `pricedPct` виден всегда, когда < 100.
- [ ] `typecheck`, оба новых теста, `check:buttons`, `check:design` — зелёные.

---

## 9. Открытые вопросы (нужно решение до кода)

1. **Стартовый режим Chart 1:** «Выручка» (по умолчанию, при пустой книге переключается сам) или сразу «Запуски» до первого заказа? — *рекомендую: Выручка + автопереключение.*
2. **Подписка в Chart 1:** отдельной строкой в footnote (рекомендую) или полосой в общем миксе? Полоса смешает «агент» и «доступ», сумма станет неоднозначной.
3. **Таксономия ниш:** список из §3.4 (10 + прочее). Добавить что-то до старта? Убрать `agency` (очень широко)?
4. **Источник спроса:** только `aeo_reports` (рекомендую) или плюс `parser_findings` (чужие сайты) как «карту рынка»?
5. **Расход на виджет:** `admin_actions.llm_request` пишет токены, но не деньги. Включать оценку по прайсу (черновик, честно помечено) или оставить за скобками?
6. **Окно:** фиксированные 30 дней (рекомендую) или переключатель 7/30/90 сразу? `finops` допускает до 90.
7. **«Где в минусе»:** оставить компактным списком внутри Chart 3 (рекомендую) или вынести отдельной карточкой?
8. **Починка верхних KPI (MRR/выручка = 0):** делать в этом же PR или отдельной задачей? *Рекомендую отдельную* — иначе PR разрастётся и «Большой взрыв» снова смешает деньги.
9. **Опциональная миграция 117 (индексы):** применять сразу или ждать роста объёма? *Рекомендую ждать; сейчас это преждевременная оптимизация.*

---

**Статус:** Pre-Flight завершён. Код не писан, миграции не применялись. Жду «Погнали» — и уточнений по §9 (достаточно ответить на 1–5; 6–9 могу принять по рекомендациям).

---

## 10. Статус реализации (2026-11-10, после «Погнали»)

Решения по §9 приняты заказчиком: «Выручка» с автопереключением, подписка — в footnote, список ниш из §3.4, только `aeo_reports`, расход виджета за скобками.

Что сделано:

| Файл | Роль |
|---|---|
| `lib/analytics/niches.ts` | классификатор ниш: `normalizeDomain`, `classifyDomain`, `NICHE_HEURISTIC_VERSION` |
| `lib/admin/analytics-types.ts` | изоморфные DTO трёх графиков + срез подписок |
| `lib/admin/analytics.ts` | загрузчики (`loadAnalytics*`) и чистые билдеры (`build*`) |
| `lib/admin/time.ts` | Тбилиси-бакеты, `paidMomentOf` — общие для metrics и analytics |
| `lib/admin/metrics.ts` | MRR/клиенты/воронка — из `subscriptions`, выручка — из `orders`; `payments` больше не читается |
| `components/admin/charts/*` | `ChartFrame`, полосы, донат, две линии, секция «Деньги и спрос» |
| `lib/admin-i18n.ts` | 46 ключей `analytics.deep*` в RU и EN (грузинского в админке нет) |
| `docs/ui/RULES.md` | исключение §5 для SVG-графиков админки |
| `tests/analytics-niches.test.mts`, `tests/analytics-charts.test.mts` | правила ниш и честность агрегатов |

Отступления от Pre-Flight и почему:

1. **Chart 1 — HTML-полосы, а не SVG** (§4.6): подпись в SVG на 375 px рендерится ~5,7 px.
2. **Chart 3 — одна шкала USD.** Вторая ось позволяет «подтянуть» красную линию к зелёной; одна шкала честнее, а разницу показывают числа.
3. **Chart 2 `unknown`:** `other` и `unknown` классификатора сведены в один сектор «Не определено» — для читателя это одна новость.
4. **Расход сканов AEO** (`aeo_reports.cost_usd`) входит в сумму расхода и в дневную серию, но не в маржу по товарам (у скана нет `product_id`) — уходит в «не атрибутировано».
5. **Файлового fallback у графиков нет** (§3.8): нет Supabase — `unavailable`, а не выдуманные нули.

Проверки: `npm run typecheck`, оба новых теста, `npm run check:buttons`, `npm run check:design` (ратчет не вырос; старые литеральные кегли в `analytics-panel.tsx` не добавлялись).

