import { PAID_STATUSES, listAdminOrders } from './orders';
import { DAY_MS, dateKeyOf, inRange, lastDateKeys, paidMomentOf, tbilisiDateKey } from './time';

import {
  classifyDomain,
  NICHE_HEURISTIC_VERSION,
  NICHE_IDS,
  normalizeDomain,
  type NicheId,
} from '@/lib/analytics/niches';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import type { AdminOrderRow } from './types';
import type {
  AnalyticsCharts,
  ChartSource,
  DemandByNicheChart,
  MarginChart,
  MarginDay,
  NicheSlice,
  ProductMarginRow,
  ProductOrderKind,
  ProductRevenueRow,
  RevenueByProductChart,
  SubscriptionMetricsSlice,
  UnpricedSurface,
} from './analytics-types';

/**
 * Три графика нижней части `/admin/analytics`: деньги по агентам, спрос по
 * нишам и маржа AI.
 *
 * Модуль разделён на две половины намеренно:
 *   • **загрузчики** (`load*`) ходят в Supabase под service_role и возвращают
 *     сырые строки; они `throw`, а не глотают ошибку — решение «это `unavailable`
 *     или `empty`» принимает сборщик метрик через `safeLoad`;
 *   • **билдеры** (`build*`) — чистые функции от строк. Ни БД, ни сети: их можно
 *     прогнать на фикстурах без базы (tests/analytics-charts.test.mts).
 *
 * Откуда деньги: `orders` — единственная книга после Большого взрыва (105
 * удалил `payments`/`payment_intents`/`marketplace_orders`). Где расход:
 * `agent_runs.cost_usd` (092) и `aeo_reports.cost_usd` (101). `usage_ledger`
 * здесь не используется: это кредиты, а не USD (088:61-78).
 *
 * Границы честности (важнее самих цифр):
 *   • `cost_usd = NULL` — «неизвестно», а не «бесплатно». Поэтому рядом с любой
 *     суммой расхода едет `coverage.pricedPct`;
 *   • ниша — эвристика по домену (lib/analytics/niches.ts), а не отрасль из БД;
 *   • выручка сравнивается с расходом на платформе, а не по клиенту: у
 *     `aeo_reports` нет `account_id`, а `agent_runs.account_id` заполнен только у
 *     маркетплейс-прогонов.
 */

/** Окно графиков совпадает с окном остальных метрик (RANGE_DAYS в metrics.ts). */
export const ANALYTICS_WINDOW_DAYS = 30;

/** Цена месяца Agent OS, если каталог прочитать не удалось (107: $29 / 30 дней). */
export const OS_BASE_FALLBACK_PRICE_USD = 29;

/** Сколько строк показываем в топах. */
const TOP_PRODUCTS = 6;
const TOP_NICHES = 5;
const TOP_MARGIN_PRODUCTS = 5;

/** Потолки выборок: один экран, а не архив. */
const MAX_ORDERS = 1000;
const MAX_RUNS = 5000;
const MAX_SCANS = 300;
const MAX_PRODUCTS = 500;
const MAX_SUBSCRIPTIONS = 2000;

/** Платные периоды, которые считаются «живыми» (106:164). */
const LIVE_SUBSCRIPTION_STATUSES = ['active', 'past_due'] as const;

/** Порог «мало данных» для спроса по нишам. */
const SPARSE_SCAN_THRESHOLD = 5;

/** Сколько дней осталось до конца периода, чтобы считать его истекающим. */
const EXPIRING_SOON_DAYS = 7;

/**
 * Контуры, которые тратят деньги, но `cost_usd` не пишут вовсе. Список
 * статический и намеренно публичный: сумма расхода — это минимум, и UI обязан
 * назвать, чего в ней нет (ср. lib/finops/derive.ts:658).
 */
const UNPRICED_SURFACES: readonly UnpricedSurface[] = [
  'widget',
  'outreach',
  'crawler',
  'failed_runs',
];

/* -------------------------------------------------------------------------- */
/* Сырые строки и загрузчики                                                  */
/* -------------------------------------------------------------------------- */

export interface AnalyticsRunRow {
  id: string;
  agentId: string;
  /** NULL у админских/внутренних прогонов (081:31). */
  productId: string | null;
  accountId: string | null;
  status: string;
  /** NULL — цена неизвестна (модель вне прайса, не пришёл usage, прогон упал). */
  costUsd: number | null;
  createdAt: string;
}

export interface AnalyticsScanRow {
  id: string;
  siteOrigin: string;
  status: string;
  createdAt: string;
  /** Стоимость прогона в USD (101:62). `null` — цену не считали. */
  costUsd: number | null;
}

export interface AnalyticsProductRow {
  id: string;
  slug: string;
  kind: string;
  nameRu: string | null;
  nameEn: string | null;
}

export interface AnalyticsSubscriptionRow {
  accountId: string;
  status: string;
  periodStart: string;
  periodEnd: string;
}

async function requireClient() {
  if (!(await isSupabaseReady())) {
    throw new Error('Supabase не настроен — графики доступны только с базой');
  }
  const client = serviceClient();
  if (!client) throw new Error('Supabase не настроен — клиент не создан');
  return client;
}

function numberOf(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Название из jsonb `copy`: { ru: { name }, en: { name } } (079:43). */
function localizedNames(copy: unknown): { nameRu: string | null; nameEn: string | null } {
  if (!copy || typeof copy !== 'object' || Array.isArray(copy)) {
    return { nameRu: null, nameEn: null };
  }
  const record = copy as Record<string, unknown>;
  const pick = (lang: string): string | null => {
    const block = record[lang];
    if (!block || typeof block !== 'object' || Array.isArray(block)) return null;
    const name = (block as Record<string, unknown>).name;
    return typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
  };
  return { nameRu: pick('ru'), nameEn: pick('en') };
}

/**
 * Заказы за всё время (потолок 1000). Дату окна фильтруем в TypeScript, а не в
 * SQL: PostgREST-фильтр по `created_at` терял бы заказы, созданные давно и
 * оплаченные в окне, — а это именно выручка.
 */
export async function loadAnalyticsOrders(): Promise<AdminOrderRow[]> {
  const { orders } = await listAdminOrders({ limit: MAX_ORDERS });
  return orders;
}

/**
 * Телеметрия прогонов за окно. Две ступени деградации, как в
 * `listAgentRunsForCostWindow`: сначала с `cost_usd`/`product_id`/`account_id`,
 * затем без них (если 081/092 не применены) — тогда расход честно будет нулевым
 * при `pricedPct = 0`, а не упадёт страница.
 */
export async function loadAnalyticsRuns(sinceIso: string): Promise<AnalyticsRunRow[]> {
  const client = await requireClient();

  const full = await client
    .from('agent_runs')
    .select('id, agent_id, product_id, account_id, status, cost_usd, created_at')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(MAX_RUNS);

  if (!full.error) {
    return ((full.data || []) as unknown as Array<Record<string, unknown>>).map((row) => ({
      id: stringOf(row.id),
      agentId: stringOf(row.agent_id),
      productId: stringOf(row.product_id) || null,
      accountId: stringOf(row.account_id) || null,
      status: stringOf(row.status),
      costUsd: numberOrNull(row.cost_usd),
      createdAt: stringOf(row.created_at),
    }));
  }

  console.warn(
    '[admin/analytics] полная проекция прогонов недоступна, читаем минимальную:',
    full.error.message.slice(0, 200),
  );

  const minimal = await client
    .from('agent_runs')
    .select('id, agent_id, status, created_at')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(MAX_RUNS);

  if (minimal.error) {
    throw new Error(`не удалось прочитать прогоны агентов: ${minimal.error.message}`);
  }

  return ((minimal.data || []) as unknown as Array<Record<string, unknown>>).map((row) => ({
    id: stringOf(row.id),
    agentId: stringOf(row.agent_id),
    productId: null,
    accountId: null,
    status: stringOf(row.status),
    costUsd: null,
    createdAt: stringOf(row.created_at),
  }));
}

/** Сканы AEO за окно: узкая проекция, без JSONB отчёта (101:53-55). */
export async function loadAnalyticsScans(sinceIso: string): Promise<AnalyticsScanRow[]> {
  const client = await requireClient();

  const { data, error } = await client
    .from('aeo_reports')
    .select('id, site_origin, status, cost_usd, created_at')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(MAX_SCANS);

  if (error) {
    throw new Error(`не удалось прочитать сканы AEO: ${error.message}`);
  }

  return ((data || []) as unknown as Array<Record<string, unknown>>).map((row) => ({
    id: stringOf(row.id),
    siteOrigin: stringOf(row.site_origin),
    status: stringOf(row.status),
    createdAt: stringOf(row.created_at),
    costUsd: numberOrNull(row.cost_usd),
  }));
}

/**
 * Товары каталога: нужны только id, slug и локализованные подписи. Читаем все
 * (потолок 500), а не по списку из заказов: список зависит от другого запроса,
 * и последовательный поход дал бы лишний round-trip.
 */
export async function loadAnalyticsProducts(): Promise<AnalyticsProductRow[]> {
  const client = await requireClient();

  const full = await client
    .from('marketplace_products')
    .select('id, slug, kind, copy')
    .limit(MAX_PRODUCTS);

  if (full.error) {
    throw new Error(`не удалось прочитать товары: ${full.error.message}`);
  }

  return ((full.data || []) as unknown as Array<Record<string, unknown>>).map((row) => {
    const names = localizedNames(row.copy);
    return {
      id: stringOf(row.id),
      slug: stringOf(row.slug),
      kind: stringOf(row.kind),
      nameRu: names.nameRu,
      nameEn: names.nameEn,
    };
  });
}

/** Периоды Agent OS: MRR и «оплачено до» считаются отсюда, а не из accounts (105). */
export async function loadAnalyticsSubscriptions(): Promise<AnalyticsSubscriptionRow[]> {
  const client = await requireClient();

  const { data, error } = await client
    .from('subscriptions')
    .select('account_id, status, period_start, period_end')
    .limit(MAX_SUBSCRIPTIONS);

  if (error) {
    throw new Error(`не удалось прочитать подписки: ${error.message}`);
  }

  return ((data || []) as unknown as Array<Record<string, unknown>>).map((row) => ({
    accountId: stringOf(row.account_id),
    status: stringOf(row.status),
    periodStart: stringOf(row.period_start),
    periodEnd: stringOf(row.period_end),
  }));
}

/**
 * Цена месяца Agent OS из каталога (107: $29). `null` — каталог прочитать не
 * удалось; билдер подставит константу и это будет видно в DTO.
 */
export async function loadOsBasePriceUsd(): Promise<number | null> {
  const { getOsTier } = await import('@/lib/marketplace/subscriptions');
  const tier = await getOsTier();
  const price = tier?.tier.priceUsd ?? null;
  return price !== null && Number.isFinite(price) && price > 0 ? price : null;
}

/* -------------------------------------------------------------------------- */
/* Общие помощники билдеров                                                   */
/* -------------------------------------------------------------------------- */

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return (part / total) * 100;
}

function isDemo(accountId: string | null, demoAccountIds: ReadonlySet<string>): boolean {
  return accountId !== null && demoAccountIds.has(accountId);
}

/** Платная выручка — тот же предикат, что у книги заказов (orders.ts:37). */
function isPaidOrder(order: AdminOrderRow): boolean {
  return (PAID_STATUSES as readonly string[]).includes(order.status);
}

function productKindOf(kind: string): ProductOrderKind | null {
  if (kind === 'agent' || kind === 'bundle' || kind === 'service') return kind;
  return null;
}

function emptyMarginSeries(now: Date, windowDays: number): MarginDay[] {
  return lastDateKeys(now, windowDays).map((date) => ({ date, revenueUsd: 0, costUsd: 0 }));
}

function emptyRevenueByProduct(windowDays: number, source: ChartSource): RevenueByProductChart {
  return {
    windowDays,
    source,
    currency: 'USD',
    totalUsd: 0,
    orderCount: 0,
    rows: [],
    rest: null,
    subscription: null,
  };
}

function emptyDemandByNiche(windowDays: number, source: ChartSource): DemandByNicheChart {
  return {
    windowDays,
    source,
    scans: 0,
    uniqueSites: 0,
    classifiedPct: 0,
    slices: [],
    rest: null,
    heuristicVersion: NICHE_HEURISTIC_VERSION,
  };
}

function emptyMargin(windowDays: number, source: ChartSource, now: Date): MarginChart {
  return {
    windowDays,
    source,
    series: emptyMarginSeries(now, windowDays),
    totals: { revenueUsd: 0, costUsd: 0, marginUsd: 0, marginPct: null },
    coverage: { runs: 0, pricedRuns: 0, pricedPct: 0, scans: 0, unpricedSurfaces: [...UNPRICED_SURFACES] },
    byProduct: [],
    unattributed: { revenueUsd: 0, costUsd: 0 },
  };
}

/* -------------------------------------------------------------------------- */
/* Chart 1 — деньги по агентам                                                */
/* -------------------------------------------------------------------------- */

export interface RevenueByProductInput {
  now: Date;
  windowDays: number;
  orders: readonly AdminOrderRow[] | null;
  runs: readonly AnalyticsRunRow[] | null;
  products: readonly AnalyticsProductRow[] | null;
  demoAccountIds: ReadonlySet<string>;
}

/**
 * Выручка по товарам за окно.
 *
 * Подписка `os-base` в строки не попадает: это доступ, а не агент, и одна такая
 * строка перевесила бы весь микс. Она возвращается отдельно (`subscription`) и
 * живёт в подписи карточки.
 *
 * Счётчики запусков нужны второму режиму графика («Запуски»), поэтому строки
 * строятся по объединению товаров из заказов и прогонов: товар без продаж, но с
 * активными прогонами обязан быть виден.
 */
export function buildRevenueByProduct(input: RevenueByProductInput): RevenueByProductChart {
  const { now, windowDays, orders, runs, products, demoAccountIds } = input;

  if (orders === null) return emptyRevenueByProduct(windowDays, 'unavailable');

  const nowMs = now.getTime();
  const fromMs = nowMs - windowDays * DAY_MS;
  const productById = new Map((products ?? []).map((product) => [product.id, product]));

  let subscriptionRevenueUsd = 0;
  let subscriptionOrderCount = 0;

  const byProduct = new Map<
    string,
    { slug: string; kind: ProductOrderKind; revenueUsd: number; orderCount: number }
  >();

  let paidOrderCount = 0;

  for (const order of orders) {
    if (!isPaidOrder(order)) continue;
    if (isDemo(order.accountId, demoAccountIds)) continue;
    if (!inRange(paidMomentOf(order), fromMs, nowMs)) continue;

    if (order.kind === 'subscription') {
      subscriptionRevenueUsd += order.amountUsd;
      subscriptionOrderCount += 1;
      continue;
    }

    const kind = productKindOf(order.kind);
    if (!kind) continue;

    paidOrderCount += 1;
    const key = order.productId ?? `sku:${order.skuId}`;
    const current = byProduct.get(key) ?? { slug: order.skuId, kind, revenueUsd: 0, orderCount: 0 };
    current.revenueUsd += order.amountUsd;
    current.orderCount += 1;
    byProduct.set(key, current);
  }

  const runsByProduct = new Map<string, { runCount: number; successRunCount: number }>();
  for (const run of runs ?? []) {
    if (isDemo(run.accountId, demoAccountIds)) continue;
    if (!run.productId) continue;
    if (!inRange(run.createdAt, fromMs, nowMs)) continue;
    const current = runsByProduct.get(run.productId) ?? { runCount: 0, successRunCount: 0 };
    current.runCount += 1;
    if (run.status === 'success') current.successRunCount += 1;
    runsByProduct.set(run.productId, current);
  }

  // Array.from, а не спред: target es5 без downlevelIteration не умеет
  // разворачивать итераторы Map/Set (то же ограничение, что в metrics.ts).
  const allKeys = new Set<string>(Array.from(byProduct.keys()).concat(Array.from(runsByProduct.keys())));
  const rows: ProductRevenueRow[] = [];

  for (const key of Array.from(allKeys)) {
    const sale = byProduct.get(key);
    const runsForProduct = runsByProduct.get(key) ?? { runCount: 0, successRunCount: 0 };
    const product = productById.get(key);
    rows.push({
      id: key,
      slug: product?.slug ?? sale?.slug ?? key.replace(/^sku:/, ''),
      nameRu: product?.nameRu ?? null,
      nameEn: product?.nameEn ?? null,
      kind: sale?.kind ?? productKindOf(product?.kind ?? '') ?? 'agent',
      revenueUsd: roundMoney(sale?.revenueUsd ?? 0),
      orderCount: sale?.orderCount ?? 0,
      runCount: runsForProduct.runCount,
      successRunCount: runsForProduct.successRunCount,
    });
  }

  // Порядок детерминированный: сначала деньги, затем частота, затем slug.
  rows.sort(
    (left, right) =>
      right.revenueUsd - left.revenueUsd ||
      right.runCount - left.runCount ||
      left.slug.localeCompare(right.slug),
  );

  const totalUsd = roundMoney(rows.reduce((total, row) => total + row.revenueUsd, 0));

  // Топ берём по объединению двух рейтингов: иначе в режиме «Запуски» топ-6 по
  // выручке скрыл бы самых часто запускаемых.
  const topByRevenue = [...rows].slice(0, TOP_PRODUCTS);
  const topByRuns = [...rows]
    .sort((left, right) => right.runCount - left.runCount || left.slug.localeCompare(right.slug))
    .slice(0, TOP_PRODUCTS);
  const topIds = new Set([...topByRevenue, ...topByRuns].map((row) => row.id));
  const topRows = rows.filter((row) => topIds.has(row.id));

  const restRows = rows.filter((row) => !topIds.has(row.id));
  const rest =
    restRows.length > 0
      ? {
          count: restRows.length,
          revenueUsd: roundMoney(restRows.reduce((total, row) => total + row.revenueUsd, 0)),
          runCount: restRows.reduce((total, row) => total + row.runCount, 0),
        }
      : null;

  const hasRevenue = totalUsd > 0 || subscriptionRevenueUsd > 0;

  return {
    windowDays,
    source: hasRevenue ? 'supabase' : 'empty',
    currency: 'USD',
    totalUsd,
    // Заказы подписки считаются отдельно (`subscription.orderCount`): смешивать
    // их с «заказами на агентов» значило бы дважды объяснять одно число.
    orderCount: paidOrderCount,
    rows: topRows,
    rest,
    subscription:
      subscriptionOrderCount > 0
        ? { revenueUsd: roundMoney(subscriptionRevenueUsd), orderCount: subscriptionOrderCount }
        : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Chart 2 — спрос по нишам                                                   */
/* -------------------------------------------------------------------------- */

export interface DemandByNicheInput {
  now: Date;
  windowDays: number;
  scans: readonly AnalyticsScanRow[] | null;
}

/**
 * Распределение сканов по нишам.
 *
 * `other` и `unknown` из классификатора сводятся в один сектор «не определено»:
 * для читателя это одно и то же («ниша не распознана»), а разделять их в UI —
 * шум. Внутри билдера различие сохраняется в комментарии и в тестах.
 */
export function buildDemandByNiche(input: DemandByNicheInput): DemandByNicheChart {
  const { now, windowDays, scans } = input;

  if (scans === null) return emptyDemandByNiche(windowDays, 'unavailable');

  const nowMs = now.getTime();
  const fromMs = nowMs - windowDays * DAY_MS;
  const inWindow = scans.filter((scan) => inRange(scan.createdAt, fromMs, nowMs));

  if (inWindow.length === 0) return emptyDemandByNiche(windowDays, 'empty');

  const counts = new Map<NicheId, number>();
  const sites = new Set<string>();
  let undetermined = 0;

  for (const scan of inWindow) {
    // Хост нормализуем один раз: `site_origin` приходит нормализованным из 101,
    // но строки до нормализации и ручные прогоны могут содержать схему и путь —
    // иначе один сайт считался бы двумя.
    const site = normalizeDomain(scan.siteOrigin);
    if (site) sites.add(site);
    const niche = classifyDomain(scan.siteOrigin).id;
    if (niche === 'other' || niche === 'unknown') {
      undetermined += 1;
      continue;
    }
    counts.set(niche, (counts.get(niche) ?? 0) + 1);
  }

  const total = inWindow.length;

  const sorted = Array.from(counts.entries())
    .map(([id, count]) => ({ id, count }))
    // При равенстве — по канону ниш, чтобы порядок не «прыгал» между пересчётами.
    .sort((left, right) => right.count - left.count || NICHE_IDS.indexOf(left.id) - NICHE_IDS.indexOf(right.id));

  const top = sorted.slice(0, TOP_NICHES);
  const restCount = sorted.slice(TOP_NICHES).reduce((sum, entry) => sum + entry.count, 0);

  const slices: NicheSlice[] = top.map((entry) => ({
    id: entry.id,
    count: entry.count,
    sharePct: percent(entry.count, total),
  }));

  if (undetermined > 0) {
    slices.push({ id: 'unknown', count: undetermined, sharePct: percent(undetermined, total) });
  }

  return {
    windowDays,
    source: total < SPARSE_SCAN_THRESHOLD ? 'sparse' : 'supabase',
    scans: total,
    uniqueSites: sites.size,
    classifiedPct: percent(total - undetermined, total),
    slices,
    rest: restCount > 0 ? { count: restCount } : null,
    heuristicVersion: NICHE_HEURISTIC_VERSION,
  };
}

/* -------------------------------------------------------------------------- */
/* Chart 3 — маржа AI                                                         */
/* -------------------------------------------------------------------------- */

export interface MarginInput {
  now: Date;
  windowDays: number;
  orders: readonly AdminOrderRow[] | null;
  runs: readonly AnalyticsRunRow[] | null;
  scans: readonly AnalyticsScanRow[] | null;
  products: readonly AnalyticsProductRow[] | null;
  demoAccountIds: ReadonlySet<string>;
}

/**
 * Расход на токены против выручки по дням.
 *
 * Выручка — все оплаченные заказы окна (включая подписку): вопрос графика
 * «сколько заработали против того, сколько сожгли», а не «какой агент маржинальнее».
 * Разрез по товарам ниже подписку исключает: у неё нет своего `cost_usd`, и
 * вычитать из неё расход агентов было бы сравнением разных вещей.
 *
 * `pricedPct` — не украшение: при значении < 100 сумма расхода является
 * минимумом, и UI обязан это показать.
 */
export function buildMargin(input: MarginInput): MarginChart {
  const { now, windowDays, orders, runs, scans, products, demoAccountIds } = input;
  const nowMs = now.getTime();
  const fromMs = nowMs - windowDays * DAY_MS;
  const dates = lastDateKeys(now, windowDays);

  if (orders === null && runs === null) return emptyMargin(windowDays, 'unavailable', now);

  const revenueByDay = new Map<string, number>(dates.map((date) => [date, 0]));
  const costByDay = new Map<string, number>(dates.map((date) => [date, 0]));

  const productById = new Map((products ?? []).map((product) => [product.id, product]));
  const revenueByProduct = new Map<string, number>();
  const costByProduct = new Map<string, number>();
  let unattributedRevenue = 0;

  let totalRevenue = 0;
  let totalCost = 0;
  let pricedRuns = 0;
  let runsInWindow = 0;
  let scansInWindow = 0;

  for (const order of orders ?? []) {
    if (!isPaidOrder(order)) continue;
    if (isDemo(order.accountId, demoAccountIds)) continue;
    const moment = paidMomentOf(order);
    if (!inRange(moment, fromMs, nowMs)) continue;

    totalRevenue += order.amountUsd;
    const day = dateKeyOf(moment);
    revenueByDay.set(day, (revenueByDay.get(day) ?? 0) + order.amountUsd);

    if (order.kind === 'subscription') continue;
    if (!order.productId) {
      unattributedRevenue += order.amountUsd;
      continue;
    }
    revenueByProduct.set(
      order.productId,
      (revenueByProduct.get(order.productId) ?? 0) + order.amountUsd,
    );
  }

  let unattributedCost = 0;

  for (const run of runs ?? []) {
    if (!inRange(run.createdAt, fromMs, nowMs)) continue;
    runsInWindow += 1;
    if (run.costUsd === null) continue;
    pricedRuns += 1;

    totalCost += run.costUsd;
    const day = dateKeyOf(run.createdAt);
    costByDay.set(day, (costByDay.get(day) ?? 0) + run.costUsd);

    if (!run.productId) {
      unattributedCost += run.costUsd;
      continue;
    }
    costByProduct.set(run.productId, (costByProduct.get(run.productId) ?? 0) + run.costUsd);
  }

  /**
   * Сканы AEO тратят токены отдельно от прогонов агентов (`aeo_reports.cost_usd`,
   * 101:62). Они входят в суммарный расход, но не в маржу по товарам: скан — это
   * услуга, у него нет `product_id`, и приписывать его агенту было бы подлогом.
   * Поэтому весь расход сканов уходит в `unattributed`.
   */
  for (const scan of scans ?? []) {
    if (!inRange(scan.createdAt, fromMs, nowMs)) continue;
    scansInWindow += 1;
    if (scan.costUsd === null || scan.costUsd <= 0) continue;

    totalCost += scan.costUsd;
    unattributedCost += scan.costUsd;
    const day = dateKeyOf(scan.createdAt);
    costByDay.set(day, (costByDay.get(day) ?? 0) + scan.costUsd);
  }

  const series: MarginDay[] = dates.map((date) => ({
    date,
    revenueUsd: roundMoney(revenueByDay.get(date) ?? 0),
    costUsd: roundMoney(costByDay.get(date) ?? 0),
  }));

  const totalRevenueRounded = roundMoney(totalRevenue);
  const totalCostRounded = roundMoney(totalCost);
  const marginUsd = roundMoney(totalRevenueRounded - totalCostRounded);

  const rows: ProductMarginRow[] = [];
  const productKeys = new Set<string>(
    Array.from(revenueByProduct.keys()).concat(Array.from(costByProduct.keys())),
  );
  for (const key of Array.from(productKeys)) {
    const product = productById.get(key);
    const revenueUsd = roundMoney(revenueByProduct.get(key) ?? 0);
    const costUsd = roundMoney(costByProduct.get(key) ?? 0);
    rows.push({
      id: key,
      slug: product?.slug ?? key,
      nameRu: product?.nameRu ?? null,
      nameEn: product?.nameEn ?? null,
      revenueUsd,
      costUsd,
      marginUsd: roundMoney(revenueUsd - costUsd),
      marginPct: revenueUsd > 0 ? ((revenueUsd - costUsd) / revenueUsd) * 100 : null,
    });
  }

  rows.sort(
    (left, right) =>
      Math.abs(right.marginUsd) - Math.abs(left.marginUsd) || left.slug.localeCompare(right.slug),
  );

  const isEmpty = totalRevenueRounded === 0 && totalCostRounded === 0 && runsInWindow === 0;

  return {
    windowDays,
    source: isEmpty ? 'empty' : 'supabase',
    series,
    totals: {
      revenueUsd: totalRevenueRounded,
      costUsd: totalCostRounded,
      marginUsd,
      marginPct: totalRevenueRounded > 0 ? (marginUsd / totalRevenueRounded) * 100 : null,
    },
    coverage: {
      runs: runsInWindow,
      pricedRuns,
      pricedPct: percent(pricedRuns, runsInWindow),
      scans: scansInWindow,
      unpricedSurfaces: [...UNPRICED_SURFACES],
    },
    byProduct: rows.slice(0, TOP_MARGIN_PRODUCTS),
    unattributed: {
      revenueUsd: roundMoney(unattributedRevenue),
      costUsd: roundMoney(unattributedCost),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Оркестратор                                                                */
/* -------------------------------------------------------------------------- */

export interface AnalyticsChartsInput {
  now: Date;
  windowDays: number;
  orders: readonly AdminOrderRow[] | null;
  runs: readonly AnalyticsRunRow[] | null;
  scans: readonly AnalyticsScanRow[] | null;
  products: readonly AnalyticsProductRow[] | null;
  demoAccountIds: ReadonlySet<string>;
}

/**
 * Все три графика одним вызовом. Чистая функция: загрузка — в `metrics.ts`,
 * здесь только сборка. Суммы в Chart 1 и Chart 3 считаются из одного и того же
 * массива заказов, поэтому тест может закрепить их равенство.
 */
export function buildAnalyticsCharts(input: AnalyticsChartsInput): AnalyticsCharts {
  return {
    revenueByProduct: buildRevenueByProduct(input),
    demandByNiche: buildDemandByNiche(input),
    margin: buildMargin(input),
  };
}

/** Пустой блок — замена, если сборка графиков упала целиком. */
export function emptyAnalyticsCharts(now: Date, windowDays = ANALYTICS_WINDOW_DAYS): AnalyticsCharts {
  return {
    revenueByProduct: emptyRevenueByProduct(windowDays, 'unavailable'),
    demandByNiche: emptyDemandByNiche(windowDays, 'unavailable'),
    margin: emptyMargin(windowDays, 'unavailable', now),
  };
}

/* -------------------------------------------------------------------------- */
/* Подписки → MRR и платные клиенты                                          */
/* -------------------------------------------------------------------------- */

export interface SubscriptionMetricsInput {
  now: Date;
  orders: readonly AdminOrderRow[] | null;
  subscriptions: readonly AnalyticsSubscriptionRow[] | null;
  osBasePriceUsd: number | null;
  demoAccountIds: ReadonlySet<string>;
}

function covers(periodStart: string, periodEnd: string, atMs: number): boolean {
  const start = Date.parse(periodStart);
  const end = Date.parse(periodEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  return start <= atMs && atMs < end;
}

/**
 * MRR и платные клиенты из `subscriptions`.
 *
 * Почему не из `accounts`: после Большого взрыва (105:66-71) колонок
 * `plan`/`plan_expires_at` больше нет, и любой код, читающий их, тихо возвращает
 * `free`. Именно так MRR стал нулём, хотя подписки живут в отдельной таблице.
 *
 * MRR считается как «живых платных периодов × цена os-base»:
 *   • `trial` не деньги — исключён;
 *   • `revoked` — деньги вернулись, тоже исключён;
 *   • `past_due` включён: период ещё не закончился, деньги ожидаются.
 *
 * Прошлый MRR (на начало месяца) — периоды, которые покрывали эту дату. Статус
 * строки текущий, поэтому «был revoked позже» теоретически может занизить
 * прошлое значение; для одного админа это приемлемая аппроксимация, и она
 * честно названа в коде.
 */
export function buildSubscriptionMetrics(input: SubscriptionMetricsInput): SubscriptionMetricsSlice {
  const { now, orders, subscriptions, osBasePriceUsd, demoAccountIds } = input;
  const priceFromCatalog = osBasePriceUsd !== null && osBasePriceUsd > 0;
  const price = priceFromCatalog ? (osBasePriceUsd as number) : OS_BASE_FALLBACK_PRICE_USD;

  const rows = (subscriptions ?? []).filter((row) => row.accountId && !isDemo(row.accountId, demoAccountIds));
  const nowMs = now.getTime();
  // Начало месяца по календарю Тбилиси, а не UTC: иначе в ночь на 1-е число
  // «прошлый MRR» считался бы от чужой даты.
  const monthStartMs = Date.parse(`${tbilisiDateKey(now).slice(0, 7)}-01T00:00:00+04:00`);

  let livePaid = 0;
  let previousPaid = 0;
  let expiredClients = 0;
  let expiringClients = 0;

  const latestByAccount = new Map<string, AnalyticsSubscriptionRow>();

  for (const row of rows) {
    const previous = latestByAccount.get(row.accountId);
    if (!previous || Date.parse(row.periodEnd) > Date.parse(previous.periodEnd)) {
      latestByAccount.set(row.accountId, row);
    }
  }

  for (const row of rows) {
    if (row.status === 'trial' || row.status === 'revoked') continue;
    if (covers(row.periodStart, row.periodEnd, monthStartMs)) previousPaid += 1;
  }

  for (const row of Array.from(latestByAccount.values())) {
    const live = (LIVE_SUBSCRIPTION_STATUSES as readonly string[]).includes(row.status);
    if (live && covers(row.periodStart, row.periodEnd, nowMs)) {
      livePaid += 1;
      const endMs = Date.parse(row.periodEnd);
      if (Number.isFinite(endMs) && endMs - nowMs <= EXPIRING_SOON_DAYS * DAY_MS) {
        expiringClients += 1;
      }
      continue;
    }
    if (row.status === 'expired') expiredClients += 1;
  }

  const paidAccountIds = new Set<string>();
  for (const order of orders ?? []) {
    if (!isPaidOrder(order)) continue;
    if (!order.accountId) continue;
    if (isDemo(order.accountId, demoAccountIds)) continue;
    paidAccountIds.add(order.accountId);
  }

  return {
    mrrUsd: roundMoney(livePaid * price),
    previousMrrUsd: roundMoney(previousPaid * price),
    paidClients: livePaid,
    everPaidClients: paidAccountIds.size,
    expiredClients,
    expiringClients,
    osBasePriceUsd: price,
    priceFromCatalog,
  };
}
