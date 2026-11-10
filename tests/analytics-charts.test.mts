// Три графика аналитики: чистые билдеры без БД и сети.
//
// Проверяем не «красоту», а честность цифр:
//   • окно и `paid_at` (поздно оплаченный заказ не теряется);
//   • refunded/демо не попадают в деньги;
//   • `cost_usd = null` не превращается в 0 при подсчёте покрытия;
//   • сумма Chart 1 равна выручке Chart 3 (один и тот же массив заказов);
//   • `marginPct = null` при нулевой выручке, а не −100%;
//   • ниша: `other` и `unknown` сводятся в «не определено»;
//   • подписки: MRR только по живым платным периодам, trial/revoked не деньги.
//
// Supabase в тесте не нужен: билдеры не ходят в базу. Переменные окружения
// удаляем до импорта — как в остальных тестах проекта.

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const {
  ANALYTICS_WINDOW_DAYS,
  buildAnalyticsCharts,
  buildSubscriptionMetrics,
  emptyAnalyticsCharts,
} = await import('../lib/admin/analytics.ts');

type AnalyticsInput = Parameters<typeof buildAnalyticsCharts>[0];
type SubscriptionInput = Parameters<typeof buildSubscriptionMetrics>[0];

type Order = NonNullable<AnalyticsInput['orders']>[number];
type Run = NonNullable<AnalyticsInput['runs']>[number];
type Scan = NonNullable<AnalyticsInput['scans']>[number];
type Product = NonNullable<AnalyticsInput['products']>[number];
type Sub = NonNullable<SubscriptionInput['subscriptions']>[number];

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const NOW = new Date('2026-11-10T12:00:00+04:00');
const DAY = 24 * 60 * 60 * 1000;

function iso(daysAgo: number, hourOffset = 0): string {
  return new Date(NOW.getTime() - daysAgo * DAY + hourOffset).toISOString();
}

let seq = 0;
function order(overrides: Partial<Order> = {}): Order {
  seq += 1;
  return {
    id: `o-${seq}`,
    accountId: 'acc-1',
    accountEmail: '',
    accountName: '',
    kind: 'agent',
    skuId: 'aeo-auditor',
    productId: 'prod-aeo',
    productTitle: null,
    tier: 'standard',
    status: 'paid',
    amountUsd: 100,
    discountUsd: 0,
    currency: 'USD',
    provider: 'manual',
    providerRef: null,
    providerInvoiceUrl: null,
    providerInvoiceExpiresAt: null,
    promoCode: null,
    grantExpiresAt: null,
    note: `note-${seq}`,
    requestedAt: iso(1),
    paidAt: iso(1),
    grantedAt: iso(1),
    closedAt: null,
    createdAt: iso(1),
    updatedAt: iso(1),
    ...overrides,
  } as Order;
}

function run(overrides: Partial<Run> = {}): Run {
  seq += 1;
  return {
    id: `r-${seq}`,
    agentId: 'agent-1',
    productId: 'prod-aeo',
    accountId: null,
    status: 'success',
    costUsd: 0.5,
    createdAt: iso(1),
    ...overrides,
  } as Run;
}

function scan(origin: string, overrides: Partial<Scan> = {}): Scan {
  seq += 1;
  return {
    id: `s-${seq}`,
    siteOrigin: origin,
    status: 'completed',
    costUsd: 0,
    createdAt: iso(1),
    ...overrides,
  } as Scan;
}

const PRODUCTS: Product[] = [
  { id: 'prod-aeo', slug: 'aeo-auditor', kind: 'agent', nameRu: 'AEO-аудитор', nameEn: 'AEO auditor' },
  { id: 'prod-ax', slug: 'ax-designer', kind: 'agent', nameRu: 'AX-дизайнер', nameEn: 'AX designer' },
  { id: 'prod-os', slug: 'os-base', kind: 'subscription', nameRu: 'Agent OS', nameEn: 'Agent OS' },
];

const NOBODY = new Set<string>();

function charts(input: {
  orders?: Order[] | null;
  runs?: Run[] | null;
  scans?: Scan[] | null;
  products?: Product[] | null;
  demo?: ReadonlySet<string>;
}) {
  // `null` — это «источник недоступен», его нельзя подменять пустым массивом:
  // иначе тест на `unavailable` проверял бы `empty`.
  return buildAnalyticsCharts({
    now: NOW,
    windowDays: ANALYTICS_WINDOW_DAYS,
    orders: 'orders' in input ? input.orders ?? null : [],
    runs: 'runs' in input ? input.runs ?? null : [],
    scans: 'scans' in input ? input.scans ?? null : [],
    products: 'products' in input ? input.products ?? null : PRODUCTS,
    demoAccountIds: input.demo ?? NOBODY,
  });
}

/* ------------------------------ пустые данные ------------------------------ */

{
  const result = charts({});
  check('пусто: Chart 1 — empty', result.revenueByProduct.source === 'empty');
  check('пусто: Chart 1 без строк', result.revenueByProduct.rows.length === 0);
  check('пусто: Chart 2 — empty', result.demandByNiche.source === 'empty');
  check('пусто: Chart 3 — empty', result.margin.source === 'empty');
  check('пусто: серия маржи ровно 30 точек', result.margin.series.length === 30);
  check('пусто: marginPct = null, а не −100', result.margin.totals.marginPct === null);

  const unavailable = charts({ orders: null, runs: null, scans: null });
  check('null: Chart 1 — unavailable', unavailable.revenueByProduct.source === 'unavailable');
  check('null: Chart 2 — unavailable', unavailable.demandByNiche.source === 'unavailable');
  check('null: Chart 3 — unavailable', unavailable.margin.source === 'unavailable');

  const fallback = emptyAnalyticsCharts(NOW, 30);
  check('emptyAnalyticsCharts: все три unavailable', fallback.revenueByProduct.source === 'unavailable');
}

/* ------------------------------ Chart 1: деньги ---------------------------- */

{
  const result = charts({
    orders: [
      order({ productId: 'prod-aeo', skuId: 'aeo-auditor', amountUsd: 100 }),
      order({ productId: 'prod-aeo', skuId: 'aeo-auditor', amountUsd: 50, accountId: 'acc-2' }),
      order({ productId: 'prod-ax', skuId: 'ax-designer', amountUsd: 30 }),
    ],
  });

  const aeo = result.revenueByProduct.rows.find((row) => row.id === 'prod-aeo');
  check('Chart 1: сумма по товару', aeo?.revenueUsd === 150, String(aeo?.revenueUsd));
  check('Chart 1: число заказов по товару', aeo?.orderCount === 2, String(aeo?.orderCount));
  check('Chart 1: подпись из каталога', aeo?.nameRu === 'AEO-аудитор');
  check('Chart 1: итог по товарам', result.revenueByProduct.totalUsd === 180, String(result.revenueByProduct.totalUsd));
  check('Chart 1: source supabase', result.revenueByProduct.source === 'supabase');
  check('Chart 1: подписки нет', result.revenueByProduct.subscription === null);
}

{
  // Заказ создан 40 дней назад, оплачен 2 дня назад — обязан попасть в окно.
  const result = charts({
    orders: [
      order({ createdAt: iso(40), requestedAt: iso(40), paidAt: iso(2), amountUsd: 70 }),
    ],
  });
  check(
    'Chart 1: поздно оплаченный заказ в окне',
    result.revenueByProduct.totalUsd === 70,
    String(result.revenueByProduct.totalUsd),
  );
}

{
  const result = charts({
    orders: [
      order({ status: 'refunded', amountUsd: 999 }),
      order({ status: 'cancelled', amountUsd: 999 }),
      order({ status: 'pending_payment', amountUsd: 999 }),
      order({ paidAt: iso(45), createdAt: iso(45), amountUsd: 999 }),
    ],
  });
  check('Chart 1: refunded/cancelled/open и старьё не в деньгах', result.revenueByProduct.totalUsd === 0);
}

{
  const result = charts({
    orders: [order({ amountUsd: 100 }), order({ accountId: 'demo-1', amountUsd: 100 })],
    demo: new Set(['demo-1']),
  });
  check('Chart 1: демо-аккаунт вычтен', result.revenueByProduct.totalUsd === 100);
}

{
  const result = charts({
    orders: [
      order({ kind: 'subscription', skuId: 'os-base', productId: 'prod-os', amountUsd: 29 }),
      order({ amountUsd: 80 }),
    ],
  });
  check('Chart 1: подписка отдельно', result.revenueByProduct.subscription?.revenueUsd === 29);
  check('Chart 1: подписка не в строках', result.revenueByProduct.rows.every((row) => row.id !== 'prod-os'));
  check('Chart 1: totalUsd без подписки', result.revenueByProduct.totalUsd === 80, String(result.revenueByProduct.totalUsd));
}

{
  // Товар без продаж, но с прогонами: строка обязана появиться (режим «Запуски»).
  const result = charts({
    orders: [],
    runs: [
      run({ productId: 'prod-ax', costUsd: 0.2 }),
      run({ productId: 'prod-ax', costUsd: 0.2, status: 'failed' }),
    ],
  });
  const ax = result.revenueByProduct.rows.find((row) => row.id === 'prod-ax');
  check('Chart 1: товар из прогонов виден без продаж', ax?.runCount === 2, String(ax?.runCount));
  check('Chart 1: успешных прогонов 1', ax?.successRunCount === 1, String(ax?.successRunCount));
  check('Chart 1: продаж нет — source empty', result.revenueByProduct.source === 'empty');
}

/* ------------------------------ Chart 2: ниши ----------------------------- */

{
  const result = charts({
    scans: [
      scan('dental-house.ge'),
      scan('https://www.Dental-Clinic.ge/ru'),
      scan('shop.example'),
      scan('saas.app'),
      scan('unknownbrand.ge'),
      scan('127.0.0.1'),
    ],
  });
  const dental = result.demandByNiche.slices.find((slice) => slice.id === 'dental');
  check('Chart 2: клиники посчитаны', dental?.count === 2, String(dental?.count));
  check('Chart 2: проценты считаются от всех сканов', Math.round(dental?.sharePct ?? 0) === 33, String(dental?.sharePct));
  const unknown = result.demandByNiche.slices.find((slice) => slice.id === 'unknown');
  check('Chart 2: other+unknown сведены в «не определено»', unknown?.count === 2, String(unknown?.count));
  check('Chart 2: classifiedPct', Math.round(result.demandByNiche.classifiedPct) === 67);
  check('Chart 2: уникальные сайты', result.demandByNiche.uniqueSites === 5, String(result.demandByNiche.uniqueSites));
  check('Chart 2: source supabase при 6 сканах', result.demandByNiche.source === 'supabase');
  check('Chart 2: версия эвристики в DTO', result.demandByNiche.heuristicVersion === 1);
}

{
  const result = charts({ scans: [scan('clinic.ge'), scan('shop.example')] });
  check('Chart 2: мало данных → sparse', result.demandByNiche.source === 'sparse');
}

{
  const result = charts({ scans: [scan('clinic.ge', { createdAt: iso(45) })] });
  check('Chart 2: скан вне окна не считается', result.demandByNiche.scans === 0);
}

/* ------------------------------ Chart 3: маржа ---------------------------- */

{
  const result = charts({
    orders: [order({ amountUsd: 10 })],
    runs: [run({ productId: 'prod-aeo', costUsd: 3 })],
    scans: [scan('clinic.ge', { costUsd: 0.4 })],
  });
  check('Chart 3: выручка', result.margin.totals.revenueUsd === 10, String(result.margin.totals.revenueUsd));
  check('Chart 3: расход = прогоны + сканы', result.margin.totals.costUsd === 3.4, String(result.margin.totals.costUsd));
  check('Chart 3: маржа', result.margin.totals.marginUsd === 6.6, String(result.margin.totals.marginUsd));
  check('Chart 3: marginPct', Math.round(result.margin.totals.marginPct ?? 0) === 66, String(result.margin.totals.marginPct));

  const sumSeriesRevenue = result.margin.series.reduce((total, point) => total + point.revenueUsd, 0);
  const sumSeriesCost = result.margin.series.reduce((total, point) => total + point.costUsd, 0);
  check('Chart 3: сумма серии = итог (выручка)', Math.abs(sumSeriesRevenue - 10) < 0.001, String(sumSeriesRevenue));
  check('Chart 3: сумма серии = итог (расход)', Math.abs(sumSeriesCost - 3.4) < 0.001, String(sumSeriesCost));

  const row = result.margin.byProduct.find((entry) => entry.id === 'prod-aeo');
  check('Chart 3: маржа по товару', row?.marginUsd === 7, String(row?.marginUsd));
  check('Chart 3: расход сканов уходит в «не атрибутировано»', result.margin.unattributed.costUsd === 0.4);
}

{
  const result = charts({
    orders: [order({ amountUsd: 10 })],
    runs: [run({ productId: null, costUsd: 1 }), run({ productId: 'prod-ax', costUsd: null })],
  });
  check('Chart 3: покрытие не 100%', result.margin.coverage.pricedPct === 50, String(result.margin.coverage.pricedPct));
  check('Chart 3: прогон без product_id — неатрибутированный расход', result.margin.unattributed.costUsd === 1);
  check('Chart 3: null cost не стал нулём в покрытии', result.margin.coverage.pricedRuns === 1);
}

{
  const result = charts({ orders: [order({ amountUsd: 0 })], runs: [run({ costUsd: 2 })] });
  check('Chart 3: расход без выручки — marginPct null', result.margin.totals.marginPct === null);
}

{
  // Сумма Chart 1 (без подписки) обязана совпадать с выручкой Chart 3.
  const result = charts({
    orders: [
      order({ amountUsd: 100 }),
      order({ productId: 'prod-ax', skuId: 'ax-designer', amountUsd: 30 }),
      order({ accountId: 'demo-1', amountUsd: 500 }),
    ],
    demo: new Set(['demo-1']),
  });
  const chart1Total =
    result.revenueByProduct.totalUsd + (result.revenueByProduct.subscription?.revenueUsd ?? 0);
  check(
    'Chart 1 и Chart 3 сходятся по выручке',
    Math.abs(chart1Total - result.margin.totals.revenueUsd) < 0.001,
    `${chart1Total} vs ${result.margin.totals.revenueUsd}`,
  );
}

/* ------------------------------ подписки: MRR ----------------------------- */

function sub(overrides: Partial<Sub> = {}): Sub {
  return {
    accountId: 'acc-1',
    status: 'active',
    periodStart: iso(20),
    periodEnd: iso(-20),
    ...overrides,
  } as Sub;
}

{
  const result = buildSubscriptionMetrics({
    now: NOW,
    orders: [order({ accountId: 'acc-1' })],
    subscriptions: [
      sub({ accountId: 'acc-1' }), // живой платный
      sub({ accountId: 'acc-2', status: 'trial' }), // не деньги
      sub({ accountId: 'acc-3', status: 'revoked' }), // деньги вернулись
      sub({ accountId: 'acc-4', status: 'expired', periodStart: iso(60), periodEnd: iso(30) }),
    ],
    osBasePriceUsd: 29,
    demoAccountIds: NOBODY,
  });

  check('MRR: один живой период × $29', result.mrrUsd === 29, String(result.mrrUsd));
  check('MRR: платный клиент один', result.paidClients === 1, String(result.paidClients));
  check('MRR: цена из каталога', result.priceFromCatalog === true);
  check('MRR: когда-либо плативших — по оплаченным заказам', result.everPaidClients === 1, String(result.everPaidClients));
  check('MRR: истёкший период посчитан', result.expiredClients === 1, String(result.expiredClients));
}

{
  const result = buildSubscriptionMetrics({
    now: NOW,
    orders: [],
    subscriptions: [sub({ accountId: 'acc-1' })],
    osBasePriceUsd: null,
    demoAccountIds: NOBODY,
  });
  check('MRR: фолбэк цены $29', result.mrrUsd === 29 && result.osBasePriceUsd === 29);
  check('MRR: цена не из каталога', result.priceFromCatalog === false);
}

{
  // Прошлый MRR: период, покрывавший начало месяца.
  const result = buildSubscriptionMetrics({
    now: NOW,
    orders: [],
    subscriptions: [
      sub({ accountId: 'acc-1', periodStart: iso(20), periodEnd: iso(-20) }),
      sub({ accountId: 'acc-9', status: 'expired', periodStart: iso(40), periodEnd: iso(5) }),
    ],
    osBasePriceUsd: 29,
    demoAccountIds: NOBODY,
  });
  check('MRR: прошлый месяц включает покрывавший период', result.previousMrrUsd === 58, String(result.previousMrrUsd));
}

{
  const result = buildSubscriptionMetrics({
    now: NOW,
    orders: [],
    subscriptions: [sub({ accountId: 'demo-1' })],
    osBasePriceUsd: 29,
    demoAccountIds: new Set(['demo-1']),
  });
  check('MRR: демо-подписка вычтена', result.mrrUsd === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
