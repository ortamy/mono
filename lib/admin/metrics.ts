import { listAccountLogsForAnalytics, listAccountsForAdmin } from '@/lib/accounts/server';
import { isDemoCabinetAccount } from '@/lib/accounts/demo';
import type { AccountPlan } from '@/lib/accounts/types';
import { isDemoLead } from '@/lib/leads/demo';
import { listLeads } from '@/lib/leads/server';
import { listParserFindings } from '@/lib/parser-findings';
import { PILOT_CLIENTS } from '@/lib/pilot-clients';
import { storageMode } from '@/lib/store/supabase';
import { widgetStats } from '@/lib/widget-metrics';
import { listWaitingSessions } from '@/lib/widget-sessions';
import { listWidgetEventsSince } from '@/lib/widget-events';
import { MAX_VIEW_ROWS, listSiteViewsSince } from '@/lib/site-analytics';
import { x402Settings } from '@/lib/x402/config';
import {
  buildAnalyticsCharts,
  buildSubscriptionMetrics,
  emptyAnalyticsCharts,
  loadAnalyticsOrders,
  loadAnalyticsProducts,
  loadAnalyticsRuns,
  loadAnalyticsScans,
  loadAnalyticsSubscriptions,
  loadOsBasePriceUsd,
} from './analytics';
import { listAdminActions, type AdminActionRecord } from './audit';
import { computeHealthScore } from './health';
import { PAID_CLIENTS_TARGET } from './health-config';
import { listServiceChecks } from './service-checks';
import { listX402Challenges } from './x402-challenges';
import { buildB2aSummary, listAllX402Payments } from './x402-payments';
import type {
  AdminMetrics,
  ApiErrorEntry,
  DailyMetricPoint,
  FunnelStep,
  ParserMetricSummary,
  PlanMetric,
  SiteCountEntry,
  SiteDevice,
  SiteMetricSummary,
  SiteSource,
  SiteViewRow,
} from './metrics-types';
import { PAID_STATUSES } from './orders';
import { DAY_MS, dateKeyOf, inRange, lastDateKeys, paidMomentOf } from './time';
import { ADMIN_PLAN_ORDER } from './types';

/**
 * Агрегация внутренних метрик админки.
 *
 * Источник — Supabase (accounts, account_chat_logs, leads, parser_findings,
 * admin_actions, widget_events). Никаких Google Analytics/Метрики: все цифры
 * считаются здесь, на сервере, и отдаются одним JSON в /api/admin/metrics.
 *
 * Файловый fallback остаётся для локальной разработки и для случая, когда
 * миграция 003 ещё не выполнена: тогда часть блоков честно помечается как
 * «файл», а не притворяется базой.
 */

const RANGE_DAYS = 30;
const CURRENCY = 'USD';

/**
 * Слоты легаси-тарифов: `os-base` — единственный продаваемый SKU (107), поэтому
 * все платные подписки живут в слоте `start`. Остальные слоты остаются нулевыми,
 * чтобы контракт `PlanMetric[]` не менялся, а UI не показывал несуществующие
 * тарифы как «есть, но 0».
 */
const OS_BASE_PLAN_SLOT: AccountPlan = 'start';

function deltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return (part / total) * 100;
}

/** Конверсия не может быть больше 100%: в файловом fallback счётчики накопительные. */
function conversionPercent(part: number, total: number): number {
  return Math.min(100, percent(part, total));
}

function numberField(details: Record<string, unknown> | null, key: string): number {
  const value = details?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function stringField(details: Record<string, unknown> | null, key: string): string {
  const value = details?.[key];
  return typeof value === 'string' ? value : '';
}

function bucketSeries(rows: readonly { createdAt: string }[], keys: readonly string[]): DailyMetricPoint[] {
  const counts = new Map<string, number>(keys.map((key) => [key, 0]));

  for (const row of rows) {
    const key = dateKeyOf(row.createdAt);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return keys.map((date) => ({ date, value: counts.get(date) ?? 0 }));
}

/** Диалог = пара client_id + dialog_id; дата — первое сообщение. */
function firstSeenDialogs(
  logs: readonly { clientId: string; dialogId: string; createdAt: string }[],
): { createdAt: string }[] {
  const seen = new Map<string, string>();

  for (const row of logs) {
    const key = `${row.clientId}\u0000${row.dialogId}`;
    const current = seen.get(key);
    if (!current || row.createdAt < current) seen.set(key, row.createdAt);
  }

  // Array.from, а не спред: target es5 без downlevelIteration не умеет
  // разворачивать итератор Map в массив.
  return Array.from(seen.values()).map((createdAt) => ({ createdAt }));
}

/**
 * Воронка до оплаты. Шаг «Оплата» считается по заказам (`orders`), а не по
 * `accounts.plan`: после миграции 105 этой колонки нет, и любой расчёт по ней
 * давал бы ноль на живых данных.
 */
function buildFunnel(
  accounts: readonly { knowledgeLoaded: boolean; dialogsUsed: number }[],
  paidClients: number,
): FunnelStep[] {
  const registered = accounts.length;
  const knowledge = accounts.filter((account) => account.knowledgeLoaded).length;
  const firstDialog = accounts.filter((account) => account.dialogsUsed > 0).length;
  const paid = Math.min(paidClients, registered);

  const raw = [
    { id: 'registered' as const, label: 'Регистрация', count: registered },
    { id: 'knowledge' as const, label: 'Загрузка базы знаний', count: knowledge },
    { id: 'dialog' as const, label: 'Первый диалог', count: firstDialog },
    { id: 'paid' as const, label: 'Оплата', count: paid },
  ];

  return raw.map((step, index) => {
    const previous = index === 0 ? null : raw[index - 1].count;
    return {
      ...step,
      sharePct: Math.min(100, percent(step.count, registered)),
      lossPct:
        previous === null
          ? null
          : Math.min(100, percent(Math.max(previous - step.count, 0), previous)),
    };
  });
}

/**
 * Разрез по тарифам. Единственный продаваемый SKU — `os-base` ($29), поэтому вся
 * платная масса живёт в слоте `start`: раскладывать её по несуществующим
 * тарифам $49/$99/$199 было бы выдумкой. Слот `free` — все остальные аккаунты.
 */
function buildPlans(
  accountCount: number,
  paidClients: number,
  mrrUsd: number,
): PlanMetric[] {
  return ADMIN_PLAN_ORDER.map((plan) => {
    if (plan === 'free') {
      return { plan, count: Math.max(0, accountCount - paidClients), mrr: 0 };
    }
    if (plan === OS_BASE_PLAN_SLOT) {
      return { plan, count: paidClients, mrr: Math.round(mrrUsd * 100) / 100 };
    }
    return { plan, count: 0, mrr: 0 };
  });
}

async function safeLoad<T>(
  label: string,
  task: Promise<T>,
  fallback: T,
  warnings: string[],
): Promise<T> {
  try {
    return await task;
  } catch (error) {
    warnings.push(`${label}: ${error instanceof Error ? error.message : 'ошибка чтения'}`);
    return fallback;
  }
}

function fallbackWidgetTotals(): { opens: number; messages: number; completed: number } {
  // В файловом счётчике могут остаться ключи тестов (`sk_test_…`). Показываем
  // только реальные ключи пилотов и self-serve — иначе дашборд «врёт» цифрами
  // из прогонов тестов.
  const knownKeys = new Set(PILOT_CLIENTS.map((client) => client.api_key));
  let opens = 0;
  let messages = 0;
  let completed = 0;

  for (const row of widgetStats()) {
    if (!knownKeys.has(row.apiKey) && !row.apiKey.startsWith('sk_live_')) continue;
    opens += row.open;
    messages += row.message;
    completed += row.lead;
  }

  return { opens, messages, completed };
}

function buildParserSummary(
  findings: Awaited<ReturnType<typeof listParserFindings>>,
  actions: readonly AdminActionRecord[],
  fromMs: number,
  toMs: number,
): ParserMetricSummary {
  const scans = actions.filter(
    (action) =>
      action.action === 'parser_scan' && inRange(action.createdAt, fromMs, toMs),
  );

  const scannedSites = scans.reduce((total, action) => total + numberField(action.details, 'sites'), 0);
  const scannedWidgets = scans.reduce((total, action) => total + numberField(action.details, 'widgets'), 0);

  const uniqueSites = new Set(findings.map((finding) => finding.url)).size;
  const recentFindings = findings.filter(
    (finding) => !finding.foundAt || Date.parse(finding.foundAt) >= fromMs,
  );

  const byWidget = new Map<string, number>();
  for (const finding of recentFindings) {
    byWidget.set(finding.widget, (byWidget.get(finding.widget) ?? 0) + 1);
  }

  return {
    sitesChecked: scannedSites > 0 ? scannedSites : uniqueSites,
    widgetsFound: scannedWidgets > 0 ? scannedWidgets : recentFindings.length,
    scans: scans.length,
    uniqueSites,
    byWidget: Array.from(byWidget.entries())
      .map(([widget, count]) => ({ widget, count }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 6),
    recent: findings.slice(0, 6).map((finding) => ({
      url: finding.url,
      widget: finding.widget,
      foundAt: finding.foundAt ?? null,
    })),
  };
}

/** Сколько строк показываем в каждом топе. */
const SITE_TOP_LIMIT = 5;

/**
 * Порядок устройств в подписи. Фиксирован намеренно: телефон, компьютер,
 * планшет — так подпись не переставляется от месяца к месяцу.
 */
const SITE_DEVICE_ORDER: readonly SiteDevice[] = ['mobile', 'desktop', 'tablet'];

/**
 * Трафик самого сайта для верхнего блока «Аналитики».
 *
 * Источник — журнал `site_analytics` (миграция 059). Окна и дельты считаются по
 * тем же правилам, что и остальные метрики: календарные дни Тбилиси, 30 дней
 * против предыдущих 30.
 *
 * `rows === null` — не «нет просмотров», а «счётчика нет» (таблица не создана
 * или чтение упало). Это отдельное состояние `source: 'unavailable'`: UI обязан
 * показать инструкцию, а не нули.
 */
export function buildSiteSummary(
  rows: readonly SiteViewRow[] | null,
  now: Date,
): SiteMetricSummary {
  const dateKeys = lastDateKeys(now, RANGE_DAYS);
  const zeroSeries: DailyMetricPoint[] = dateKeys.map((date) => ({ date, value: 0 }));
  const emptyDevices: SiteCountEntry<SiteDevice>[] = SITE_DEVICE_ORDER.map((id) => ({ id, count: 0 }));

  if (rows === null) {
    return {
      source: 'unavailable',
      totalViews: 0,
      previousViews: 0,
      deltaPct: null,
      series: zeroSeries,
      sources: [],
      restSources: 0,
      restSourceViews: 0,
      paths: [],
      devices: emptyDevices,
    };
  }

  const nowMs = now.getTime();
  const fromMs = nowMs - RANGE_DAYS * DAY_MS;
  const previousFromMs = fromMs - RANGE_DAYS * DAY_MS;

  const current = rows.filter((row) => inRange(row.createdAt, fromMs, nowMs));
  const previous = rows.filter((row) => inRange(row.createdAt, previousFromMs, fromMs));

  const sourceCounts = new Map<SiteSource, number>();
  const pathCounts = new Map<string, number>();
  const deviceCounts = new Map<SiteDevice, number>();

  for (const row of current) {
    sourceCounts.set(row.source, (sourceCounts.get(row.source) ?? 0) + 1);
    pathCounts.set(row.path, (pathCounts.get(row.path) ?? 0) + 1);
    deviceCounts.set(row.device, (deviceCounts.get(row.device) ?? 0) + 1);
  }

  const sourceEntries = Array.from(sourceCounts.entries())
    .map(([id, count]) => ({ id, count }))
    // При равенстве сортируем по метке: иначе порядок «топа» прыгал бы между
    // пересчётами и сравнивать скриншоты было бы нельзя.
    .sort((left, right) => right.count - left.count || left.id.localeCompare(right.id));

  const pathEntries = Array.from(pathCounts.entries())
    .map(([path, count]) => ({ id: path, count }))
    .sort((left, right) => right.count - left.count || left.id.localeCompare(right.id))
    .slice(0, SITE_TOP_LIMIT);

  return {
    source: 'supabase',
    totalViews: current.length,
    previousViews: previous.length,
    deltaPct: deltaPct(current.length, previous.length),
    series: bucketSeries(current, dateKeys),
    sources: sourceEntries.slice(0, SITE_TOP_LIMIT),
    restSources: Math.max(0, sourceEntries.length - SITE_TOP_LIMIT),
    restSourceViews: sourceEntries
      .slice(SITE_TOP_LIMIT)
      .reduce((total, entry) => total + entry.count, 0),
    paths: pathEntries,
    // Порядок устройств фиксирован: подпись «с телефона / с компьютера /
    // планшеты» не должна переставляться от месяца к месяцу.
    devices: SITE_DEVICE_ORDER.map((id) => ({ id, count: deviceCounts.get(id) ?? 0 })),
  };
}

function buildSystemSummary(
  actions: readonly AdminActionRecord[],
  actionsInRange: readonly AdminActionRecord[],
  waitingNow: number,
): AdminMetrics['system'] {
  const llmRequests = actionsInRange.filter((action) => action.action === 'llm_request');
  const errorActions = actions.filter(
    (action) =>
      action.action === 'llm_error' ||
      action.action === 'api_error' ||
      action.action === 'parser_error',
  );

  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let fallbacks = 0;

  for (const action of llmRequests) {
    const prompt = numberField(action.details, 'promptTokens');
    const completion = numberField(action.details, 'completionTokens');
    const total = numberField(action.details, 'totalTokens') || prompt + completion;
    promptTokens += prompt;
    completionTokens += completion;
    totalTokens += total;
    if (action.details?.fallback === true) fallbacks += 1;
  }

  const recentErrors: ApiErrorEntry[] = errorActions.slice(0, 8).map((action) => ({
    id: action.id,
    at: action.createdAt,
    source: stringField(action.details, 'provider') || action.entityType || action.action,
    message:
      stringField(action.details, 'message') ||
      stringField(action.details, 'error') ||
      stringField(action.details, 'reason') ||
      action.action,
  }));

  return {
    llmRequests: llmRequests.length,
    promptTokens,
    completionTokens,
    totalTokens,
    fallbacks,
    errors: actionsInRange.filter(
      (action) =>
        action.action === 'llm_error' ||
        action.action === 'api_error' ||
        action.action === 'parser_error',
    ).length,
    hitlEscalations: actionsInRange.filter((action) => action.action === 'hitl_escalation').length,
    waitingNow,
    recentErrors,
  };
}

export async function buildAdminMetrics(): Promise<AdminMetrics> {
  const warnings: string[] = [];
  const now = new Date();
  const nowMs = now.getTime();
  const fromMs = nowMs - RANGE_DAYS * DAY_MS;
  const previousFromMs = fromMs - RANGE_DAYS * DAY_MS;
  const dateKeys = lastDateKeys(now, RANGE_DAYS);
  const windowIso = new Date(previousFromMs).toISOString();

  /**
   * Девять независимых чтений. `safeLoad` превращает отказ одного источника в
   * warning и пустой срез, а не в 500: админка должна открываться даже когда
   * книга заказов или скан-таблица недоступны.
   *
   * Заказы читаются без фильтра по окну намеренно: `paid_at` может быть NULL, а
   * заказ — создан давно и оплачен в окне. Окно режется в TypeScript, а не в
   * PostgREST (`paidMomentOf`).
   */
  const [
    mode,
    accounts,
    logs,
    leads,
    findings,
    actions,
    widgetEvents,
    siteViews,
    analyticsOrders,
    analyticsRuns,
    analyticsScans,
    analyticsProducts,
    analyticsSubscriptions,
    osBasePriceUsd,
    x402Payments,
    x402Challenges,
    serviceChecks,
  ] = await Promise.all([
    safeLoad('режим хранилища', storageMode(), 'file' as const, warnings),
    safeLoad('клиенты', listAccountsForAdmin(), [], warnings),
    safeLoad('журнал диалогов', listAccountLogsForAnalytics(windowIso), [], warnings),
    safeLoad('заявки', listLeads(10_000), [], warnings),
    safeLoad('находки парсера', listParserFindings(), [], warnings),
    safeLoad('журнал действий', listAdminActions(5000), [], warnings),
    safeLoad('события виджета', listWidgetEventsSince(windowIso), null, warnings),
    // Просмотры своего счётчика: окно в 60 дней, потому что из него же считается
    // дельта к предыдущим 30. `null` — таблицы нет (миграция 059 не выполнена).
    safeLoad('просмотры сайта', listSiteViewsSince(windowIso), null, warnings),
    // Книга заказов — единственный источник денег после миграции 105.
    safeLoad('книга заказов', loadAnalyticsOrders(), null, warnings),
    safeLoad('прогоны агентов', loadAnalyticsRuns(new Date(fromMs).toISOString()), null, warnings),
    safeLoad('сканы AEO', loadAnalyticsScans(new Date(fromMs).toISOString()), null, warnings),
    safeLoad('каталог товаров', loadAnalyticsProducts(), null, warnings),
    // Подписки: MRR и «платные клиенты» считаются здесь, а не из удалённых
    // колонок `accounts.plan*` (105:66-71).
    safeLoad('подписки Agent OS', loadAnalyticsSubscriptions(), null, warnings),
    safeLoad('цена Agent OS', loadOsBasePriceUsd(), null, warnings),
    // Журнал агентских платежей. 120 дней: 90 для дневного ряда + 30 предыдущих
    // для дельты. Пагинация, а не `.limit(500)`: иначе «всё время» занижается.
    safeLoad(
      'журнал x402',
      listAllX402Payments({ days: RANGE_DAYS * 4, maxRows: 20_000 }),
      null,
      warnings,
    ),
    // Верх воронки B2A: 402-челленджи. `null` — 128 ещё не применена.
    safeLoad('402-челленджи', listX402Challenges({ days: RANGE_DAYS }), null, warnings),
    // Пробы доступности за сутки. `null` — 128/крон ещё не запущены.
    safeLoad('пробы доступности', listServiceChecks({ days: 1, limit: 5000 }), null, warnings),
  ]);

  /**
   * Демо-данные вычитаются до любых расчётов, а не из готовых цифр: иначе
   * демо-кабинет попадёт в знаменатель конверсии и воронку, его журнал — в
   * «диалоги» и «активность», а сидовые заявки — в «Лиды за 30 дней».
   *
   * Маркеры намеренно разные, потому что разные сущности:
   *   • демо-кабинет — единственный машинный признак это email (lib/accounts/demo.ts);
   *     витрин два (клиника и HR), и оба вычитаются одним предикатом;
   *   • его диалоги и события виджета — по client_id аккаунта;
   *   • заявки — по source/payload (lib/leads/demo.ts), причём `source = 'demo'`
   *     там считается РЕАЛЬНЫМ источником брони с витрины.
   */
  const demoAccountIds = new Set(
    accounts.filter((account) => isDemoCabinetAccount(account)).map((account) => account.id),
  );
  const measuredAccounts = accounts.filter((account) => !isDemoCabinetAccount(account));
  const measuredLogs = logs.filter((row) => !demoAccountIds.has(row.clientId));
  const measuredLeads = leads.filter((lead) => !isDemoLead(lead));
  const excludedDemoLeads = leads.length - measuredLeads.length;

  let waitingNow = 0;
  try {
    waitingNow = listWaitingSessions().length;
  } catch (error) {
    warnings.push(
      `очередь HITL: ${error instanceof Error ? error.message : 'ошибка чтения файла сессий'}`,
    );
  }

  /**
   * Деньги: MRR, платные клиенты и просрочка — из `subscriptions`, а не из
   * `accounts`. Это исправление P1 из BIGBANG_INTEGRITY_AUDIT: после 105 колонок
   * `plan*` нет, и старый расчёт давал честные нули на любых данных.
   */
  const subscriptions = buildSubscriptionMetrics({
    now,
    orders: analyticsOrders,
    subscriptions: analyticsSubscriptions,
    osBasePriceUsd,
    demoAccountIds,
  });

  /**
   * Три графика. Сборка не может упасть на пустых данных: она умеет `empty` и
   * `unavailable`. try/catch — последняя страховка, чтобы баг в одном графике не
   * снял с экрана всю аналитику.
   */
  let analytics: AdminMetrics['analytics'];
  try {
    analytics = buildAnalyticsCharts({
      now,
      windowDays: RANGE_DAYS,
      orders: analyticsOrders,
      runs: analyticsRuns,
      scans: analyticsScans,
      products: analyticsProducts,
      demoAccountIds,
    });
  } catch (error) {
    warnings.push(
      `графики: ${error instanceof Error ? error.message : 'ошибка сборки'}`,
    );
    analytics = emptyAnalyticsCharts(now, RANGE_DAYS);
  }

  if (analyticsOrders === null) {
    warnings.push('Книга заказов недоступна: деньги в верхних KPI и графиках не считаются.');
  }
  if (analyticsSubscriptions === null) {
    warnings.push('Подписки Agent OS недоступны: MRR и платные клиенты не посчитаны.');
  }

  const currentMrr = subscriptions.mrrUsd;
  const previous = { mrr: subscriptions.previousMrrUsd, paid: subscriptions.paidClients };
  const paidClients = subscriptions.paidClients;
  const freeClients = Math.max(0, measuredAccounts.length - paidClients);

  const registrationsInRange = measuredAccounts.filter((account) =>
    inRange(account.createdAt, fromMs, nowMs),
  );
  const registrationsPrevious = measuredAccounts.filter((account) =>
    inRange(account.createdAt, previousFromMs, fromMs),
  );

  const dialogs = firstSeenDialogs(measuredLogs);
  const dialogsInRange = dialogs.filter((dialog) => inRange(dialog.createdAt, fromMs, nowMs));
  const dialogsPrevious = dialogs.filter((dialog) => inRange(dialog.createdAt, previousFromMs, fromMs));

  // Активный = был диалог за окно. `firstSeenDialogs` уже сгруппировал строки
  // журнала, но клиент в них потерян — поэтому считаем по исходным записям.
  const activeClientIds = new Set(
    measuredLogs.filter((row) => inRange(row.createdAt, fromMs, nowMs)).map((row) => row.clientId),
  );
  const activeAccountsInRange = measuredAccounts.filter((account) => activeClientIds.has(account.id)).length;
  const activeAccountsPrevious = new Set(
    measuredLogs
      .filter((row) => inRange(row.createdAt, previousFromMs, fromMs))
      .map((row) => row.clientId),
  ).size;

  /**
   * Выручка по книге заказов: только оплаченные (`PAID_STATUSES`) и только те,
   * чей момент оплаты попал в окно. Валюта сохраняется как есть — USD и GEL не
   * складываются, даже если GEL когда-нибудь вернётся (сейчас CHECK = USD).
   */
  const revenueRows = (analyticsOrders ?? []).filter(
    (order) =>
      (PAID_STATUSES as readonly string[]).includes(order.status) &&
      (!order.accountId || !demoAccountIds.has(order.accountId)) &&
      inRange(paidMomentOf(order), fromMs, nowMs),
  );
  const revenueByCurrency = new Map<string, number>();
  for (const order of revenueRows) {
    const currency = order.currency || 'USD';
    revenueByCurrency.set(currency, (revenueByCurrency.get(currency) ?? 0) + order.amountUsd);
  }
  // Сверка: MRR — что должны платить в месяц, а `usdSubscriptionRevenueInRange` —
  // что реально пришло по подпискам. Покупки агентов и связок сюда не входят:
  // это разовые деньги, и сверять с ними MRR значило бы искать несуществующий
  // разрыв.
  const usdSubscriptionRevenueInRange = revenueRows
    .filter((order) => order.kind === 'subscription')
    .filter((order) => (order.currency || 'USD') === 'USD')
    .reduce((total, order) => total + order.amountUsd, 0);
  if (currentMrr > 0 && usdSubscriptionRevenueInRange > 0) {
    const divergencePct = Math.abs(currentMrr - usdSubscriptionRevenueInRange) / currentMrr;
    if (divergencePct > 0.1) {
      warnings.push(
        `MRR $${Math.round(currentMrr)} и поступления по подпискам за 30 дней $${Math.round(usdSubscriptionRevenueInRange)} расходятся на ${Math.round(divergencePct * 100)}% — сверьте активации и платежи.`,
      );
    }
  }

  if (revenueByCurrency.size > 1) {
    warnings.push(
      'Выручка пришла в разных валютах: MRR считается только в USD, суммы в GEL показаны отдельно и в него не входят.',
    );
  }

  const leadsInRange = measuredLeads.filter((lead) => inRange(lead.createdAt, fromMs, nowMs));
  const leadsPrevious = measuredLeads.filter((lead) =>
    inRange(lead.createdAt, previousFromMs, fromMs),
  );

  const actionsInRange = actions.filter((action) => inRange(action.createdAt, fromMs, nowMs));
  const parser = buildParserSummary(findings, actions, fromMs, nowMs);
  const system = buildSystemSummary(actions, actionsInRange, waitingNow);

  /**
   * B2A: агентские платежи в USDC через x402. Это отдельный рельс, а не часть
   * MRR: pay-per-call не имеет месячной периодичности. Если журнал не прочитан,
   * `source: 'unavailable'` — UI покажет «нет данных», а не ноль.
   */
  const b2a = buildB2aSummary(x402Payments?.payments ?? [], {
    now,
    windowDays: RANGE_DAYS,
    limit: 20_000,
    source: x402Payments?.available ? 'supabase' : 'unavailable',
    configured: x402Settings() !== null,
    challenges: x402Challenges,
    serviceChecks,
  });
  if (x402Payments === null) {
    warnings.push(
      'Журнал x402 недоступен: B2A-метрики не посчитаны. Примените миграцию 126_x402_payments.sql.',
    );
  } else if (x402Payments.truncated) {
    warnings.push(
      'Журнал x402: выборка урезана до 20 000 строк — суммы B2A могут быть занижены.',
    );
  }
  if (x402Payments?.available && x402Challenges === null) {
    warnings.push(
      '402-челленджи не пишутся: верх воронки B2A не измеряется. Примените миграцию 128_x402_observability.sql.',
    );
  }
  if (x402Payments?.available && serviceChecks === null) {
    warnings.push(
      'Проб доступности нет: uptime B2A неизвестен. Примените миграцию 128 и включите /api/cron/service-checks.',
    );
  }

  let widget: AdminMetrics['widget'];
  if (widgetEvents !== null) {
    // События демо-кабинета — его client_id. У демо-пилотов client_id = null,
    // но отличить их от реальных пилотов в журнале нечем, поэтому их не трогаем.
    const currentEvents = widgetEvents.filter(
      (event) =>
        inRange(event.createdAt, fromMs, nowMs) &&
        !(event.clientId !== null && demoAccountIds.has(event.clientId)),
    );
    const opens = currentEvents.filter((event) => event.eventType === 'open').length;
    const messages = currentEvents.filter((event) => event.eventType === 'message').length;
    const bookingStarted = currentEvents.filter(
      (event) => event.eventType === 'booking' && event.metadata?.stage === 'started',
    ).length;
    const bookingCompleted = currentEvents.filter(
      (event) => event.eventType === 'booking' && event.metadata?.stage === 'completed',
    ).length;

    widget = {
      opens,
      messages,
      bookingStarted,
      bookingCompleted,
      conversionPct: conversionPercent(bookingCompleted, opens),
      startedToCompletedPct: conversionPercent(bookingCompleted, bookingStarted),
      source: 'supabase',
    };
  } else {
    const totals = fallbackWidgetTotals();
    widget = {
      opens: totals.opens,
      messages: totals.messages,
      bookingStarted: 0,
      bookingCompleted: totals.completed,
      conversionPct: conversionPercent(totals.completed, totals.opens),
      startedToCompletedPct: 0,
      source: 'file',
    };
    warnings.push(
      'Таблица widget_events ещё не создана — конверсия виджета считается по файловому счётчику. Выполните supabase/migrations/007_analytics.sql.',
    );
  }

  /**
   * Трафик сайта. Отдельного флага «миграция не выполнена» в health score нет:
   * это не деградация данных, а честно отсутствующий счётчик, поэтому только
   * warning и отдельное состояние в UI.
   */
  const site = buildSiteSummary(siteViews, now);
  if (site.source === 'unavailable') {
    warnings.push(
      'Таблица site_analytics ещё не создана — блок трафика сайта скрыт. Выполните supabase/migrations/059_site_analytics.sql.',
    );
  } else if (siteViews !== null && siteViews.length >= MAX_VIEW_ROWS) {
    warnings.push(
      `Просмотров больше потолка выборки (${MAX_VIEW_ROWS} строк за 60 дней): цифры трафика занижены. Выполните чистку /api/cron/analytics-retention или агрегируйте старые строки.`,
    );
  }

  if (mode === 'file') {
    warnings.push('Supabase недоступен: часть метрик собрана из файлового fallback.');
  }

  if (parser.scans === 0 && findings.length > 0) {
    warnings.push('Сканы парсера начали логироваться только с этой версии — «проверено сайтов» пока равно числу сайтов с находками.');
  }

  if (actions.length === 0) {
    warnings.push('Журнал системных событий пуст: HITL, фолбэки LLM и токены начнут считаться после первых вызовов.');
  }

  /**
   * «Пульс продукта»: считаем из уже собранных срезов, без дополнительных
   * запросов. `billablePaidClients` — живые платные периоды из `subscriptions`;
   * `expired`/`expiring` оттуда же. Раньше это считалось по `accounts.plan`,
   * которых больше нет (105), и продукт всегда выглядел «здоровым по нулям».
   */
  const plans = buildPlans(measuredAccounts.length, paidClients, currentMrr);
  const billablePaidClients = subscriptions.paidClients;
  const expiredAccounts = subscriptions.expiredClients;
  const expiringAccounts = subscriptions.expiringClients;
  const totalAccounts = measuredAccounts.length;
  const health = computeHealthScore({
    mrr: currentMrr,
    billablePaidClients,
    totalAccounts,
    expiredAccounts,
    expiringAccounts,
    activePaidConversionPct: percent(billablePaidClients, totalAccounts),
    activeRatioPct: percent(activeAccountsInRange, totalAccounts),
    leadsDeltaPct: deltaPct(leadsInRange.length, leadsPrevious.length),
    registrationsDeltaPct: deltaPct(registrationsInRange.length, registrationsPrevious.length),
    waitingNow,
    errors: system.errors,
    llmRequests: system.llmRequests,
    warningsCount: warnings.length,
    storageMode: mode,
    b2aConfigured: b2a.configured,
    b2aSource: b2a.source,
    b2aRevenue30dUsd: b2a.revenue30dUsd,
    b2aCalls24h: b2a.calls24h,
    b2aCalls30d: b2a.calls30d,
    b2aFailed24h: b2a.failed24h,
    b2aSettleRate24hPct: b2a.settleRate24hPct,
    b2aUniquePayers30d: b2a.uniquePayers30d,
    b2aLastSettledAt: b2a.lastSettledAt,
    b2aAvailabilityPct: b2a.availability24hPct,
  });

  return {
    generatedAt: now.toISOString(),
    rangeDays: RANGE_DAYS,
    storageMode: mode,
    health,
    kpi: {
      mrr: {
        current: currentMrr,
        previous: previous.mrr,
        deltaPct: deltaPct(currentMrr, previous.mrr),
        currency: CURRENCY,
      },
      paidClients: {
        current: paidClients,
        previous: previous.paid,
        deltaPct: deltaPct(paidClients, previous.paid),
        target: PAID_CLIENTS_TARGET,
        free: freeClients,
        conversionPct: percent(paidClients, measuredAccounts.length),
      },
      leads: {
        current: leadsInRange.length,
        previous: leadsPrevious.length,
        deltaPct: deltaPct(leadsInRange.length, leadsPrevious.length),
      },
      dialogs: {
        current: dialogsInRange.length,
        previous: dialogsPrevious.length,
        deltaPct: deltaPct(dialogsInRange.length, dialogsPrevious.length),
      },
      registrations: {
        current: registrationsInRange.length,
        previous: registrationsPrevious.length,
        deltaPct: deltaPct(registrationsInRange.length, registrationsPrevious.length),
      },
      activeAccounts: {
        current: activeAccountsInRange,
        previous: activeAccountsPrevious,
        deltaPct: deltaPct(activeAccountsInRange, activeAccountsPrevious),
      },
    },
    series: {
      registrations: bucketSeries(registrationsInRange, dateKeys),
      dialogs: bucketSeries(dialogsInRange, dateKeys),
      leads: bucketSeries(leadsInRange, dateKeys),
    },
    funnel: buildFunnel(measuredAccounts, subscriptions.everPaidClients),
    plans,
    /** Сколько демо/тестовых заявок не попало в цифры (для честной подписи в UI). */
    excludedDemoLeads,
    revenue: {
      payments: revenueRows.length,
      byCurrency: Array.from(revenueByCurrency.entries())
        .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
        .sort((left, right) => right.amount - left.amount),
    },
    analytics,
    widget,
    site,
    parser,
    system,
    b2a,
    warnings,
  };
}
