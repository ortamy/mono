import { createHash } from 'node:crypto';

import { planPhaseOf } from '@/lib/accounts/lifecycle';

import { FUNNEL_DEFINITIONS } from './definitions';
import { computeFunnelHealth, buildHealthFacts } from './health';
import { buildInsightFacts, deriveFunnelInsights } from './insights';
import { loadFunnelSources, planPriceUsd } from './load';
import type {
  FunnelBottleneck,
  FunnelDefinition,
  FunnelHealthCheck,
  FunnelId,
  FunnelSnapshot,
  FunnelsReport,
  FunnelSources,
  FunnelStageDefinition,
  FunnelStageView,
  FunnelWindow,
  HealthCheckId,
  PendingFulfillment,
  ProductBreakdown,
  StagePredicate,
} from './types';

/**
 * Агрегатор воронок. Чистый расчёт принимает уже прочитанные источники, поэтому
 * проверяется тестами на фикстурах без базы — как `buildAdminMetrics`, а не как
 * SQL-вью.
 *
 * Главные правила:
 *   1. Когорта строится по времени входа: человек попал в окно на первой
 *      стадии или не попал вовсе. Иначе «оплаты за 30 дней» считались бы по
 *      людям, которые зарегистрировались год назад.
 *   2. Достижение стадии монотонно: оплативший прошёл и чек-аут, даже если
 *      строки чек-аута у него нет.
 *   3. Считаются личности, а не строки: три счёта одного человека — это один
 *      человек и три счёта, а не три человека.
 */

type SourceRow = Record<string, unknown>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Какие проверки здоровья имеют смысл для воронки: проект не зависит от BlockBee. */
const HEALTH_BY_FUNNEL: Record<FunnelId, readonly HealthCheckId[]> = {
  'aeo-audit': ['blockbee', 'resend', 'cron-email', 'supabase'],
  'widget-subscription': ['blockbee', 'supabase'],
  'marketplace-agent': ['blockbee', 'supabase'],
  'project-impl': ['supabase'],
  'x402-payments': ['supabase'],
};

interface Fact {
  identity: string;
  stageIndex: number;
  atMs: number | null;
  moneyUsd: number | null;
  stuckMoneyUsd: number | null;
  row: SourceRow;
}

interface Adapter {
  rows: SourceRow[];
  identityOf: (row: SourceRow) => string | null;
  /** Поле времени по умолчанию: у части статусов своей отметки нет. */
  fallbackAtField: string;
}

export function hashEmailIdentity(email: string | null | undefined): string | null {
  const normalized = (email ?? '').trim().toLowerCase();
  if (!normalized) return null;
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function matches(row: SourceRow, predicate: StagePredicate): boolean {
  const value = row[predicate.field];

  switch (predicate.op) {
    case 'notNull':
      return value !== null && value !== undefined && value !== '';
    case 'eq':
      return value === predicate.value;
    case 'neq':
      return value !== predicate.value;
    case 'in': {
      if (typeof value !== 'string' || !Array.isArray(predicate.value)) return false;
      return (predicate.value as readonly string[]).includes(value);
    }
    case 'gt':
      return (
        typeof value === 'number' &&
        typeof predicate.value === 'number' &&
        value > predicate.value
      );
    case 'gte':
      return (
        typeof value === 'number' &&
        typeof predicate.value === 'number' &&
        value >= predicate.value
      );
    default:
      return false;
  }
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function percent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 1000) / 10;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return Math.round(value * 10) / 10;
}

function compositeIdentity(row: SourceRow): string | null {
  const accountId = toText(row.account_id);
  const productId = toText(row.product_id);
  if (!accountId || !productId) return null;
  return `acct:${accountId}:${productId}`;
}

function adaptersFor(def: FunnelDefinition, sources: FunnelSources): Partial<Record<string, Adapter>> {
  switch (def.id) {
    case 'aeo-audit':
      return {
        'aeo-sessions': {
          // Email — единственный ключ гостя. Хешируется сразу: в память
          // попадает нормализованная строка, наружу — только sha256.
          rows: sources.aeo.map((row) => ({
            id: row.id,
            email: row.email,
            status: row.status,
            amount_usd: row.amount_usd,
            paid_amount_usd: row.paid_amount_usd,
            created_at: row.created_at,
            paid_at: row.paid_at,
            email_sent_at: row.email_sent_at,
            fulfilled_at: row.fulfilled_at,
          })),
          identityOf: (row) => hashEmailIdentity(toText(row.email)),
          fallbackAtField: 'created_at',
        },
      };

    case 'widget-subscription':
      return {
        accounts: {
          rows: sources.accounts.map((row) => ({
            id: row.id,
            plan: row.plan,
            // Деньги признаются только у действующего плана. Правило совпадает
            // с MRR в «Аналитике» (`lib/admin/metrics.ts`): исключаем только
            // истёкшие, заблокированный аккаунт продолжает платить.
            activePaid:
              row.plan !== 'free' &&
              planPhaseOf({ plan: row.plan, expiresAt: row.paidUntil }) !== 'expired',
            planPriceUsd: planPriceUsd(row.plan),
            knowledgeLoaded: row.knowledgeLoaded,
            dialogsUsed: row.dialogsUsed,
            createdAt: row.createdAt,
          })),
          identityOf: (row) => {
            const id = toText(row.id);
            return id ? `acct:${id}` : null;
          },
          fallbackAtField: 'createdAt',
        },
      };

    case 'marketplace-agent':
      return {
        'marketplace-orders': {
          rows: sources.orders.map((row) => ({
            id: row.id,
            account_id: row.account_id,
            product_id: row.product_id,
            status: row.status,
            amount_usd: row.amount_usd,
            requested_at: row.requested_at,
            paid_at: row.paid_at,
            granted_at: row.granted_at,
          })),
          identityOf: compositeIdentity,
          fallbackAtField: 'requested_at',
        },
        'agent-runs': {
          rows: sources.runs.map((row) => ({
            account_id: row.account_id,
            product_id: row.product_id,
            status: row.status,
            created_at: row.created_at,
          })),
          identityOf: compositeIdentity,
          fallbackAtField: 'created_at',
        },
      };

    case 'project-impl':
      return {
        projects: {
          rows: sources.projects.map((row) => ({
            id: row.id,
            status: row.status,
            total_value_usd: row.total_value_usd,
            created_at: row.created_at,
          })),
          identityOf: (row) => {
            const id = toText(row.id);
            return id ? `project:${id}` : null;
          },
          fallbackAtField: 'created_at',
        },
      };

    case 'x402-payments':
      return {
        'x402-payments': {
          rows: sources.x402.map((row) => ({
            id: row.id,
            status: row.status,
            amount: row.amount,
            hasTx: Boolean(row.tx_hash),
            payer: row.payer,
            request_id: row.request_id,
            created_at: row.created_at,
          })),
          /**
           * Связка с челленджем — `request_id`. Если его нет (строки до 128),
           * остаётся кошелёк, а у отказа — отдельная попытка: иначе отказ
           * выпал бы из знаменателя и settle rate выглядел бы лучше, чем есть.
           */
          identityOf: (row) => {
            const requestId = toText(row.request_id).trim();
            if (requestId) return `req:${requestId}`;
            const payer = toText(row.payer).trim().toLowerCase();
            if (payer) return `wallet:${payer}`;
            const id = toText(row.id);
            return id ? `attempt:${id}` : null;
          },
          fallbackAtField: 'created_at',
        },
        'x402-challenges': {
          rows: sources.x402Challenges.map((row) => ({
            id: row.id,
            kind: row.kind,
            has_signature: row.has_signature,
            request_id: row.request_id,
            created_at: row.created_at,
          })),
          identityOf: (row) => {
            const requestId = toText(row.request_id).trim();
            if (requestId) return `req:${requestId}`;
            const id = toText(row.id);
            return id ? `challenge:${id}` : null;
          },
          fallbackAtField: 'created_at',
        },
      };

    default:
      return {};
  }
}

function stageIndexOf(stages: readonly FunnelStageDefinition[], stageId: string): number {
  return stages.findIndex((stage) => stage.id === stageId);
}

/** Здоровье интеграций общее, но проект не зависит от BlockBee — фильтруем. */
function healthFor(funnelId: FunnelId, health: readonly FunnelHealthCheck[]): FunnelHealthCheck[] {
  const allowed = HEALTH_BY_FUNNEL[funnelId];
  return health.filter((check) => allowed.includes(check.id));
}

function pendingFulfillmentOf(sources: FunnelSources): {
  items: PendingFulfillment[];
  total: number;
} {
  const all = sources.aeo
    .filter((row) => row.status === 'paid' && !row.fulfilled_at)
    .map((row) => ({
      sessionId: row.id,
      paidAtIso: row.paid_at ?? row.created_at,
      amountUsd: row.paid_amount_usd ?? row.amount_usd,
    }))
    .sort((left, right) => left.paidAtIso.localeCompare(right.paidAtIso));

  // Список для ручной отметки не должен быть бесконечным, но счётчик
  // «ещё N» честно говорит, что показаны не все.
  return { items: all.slice(0, 10), total: all.length };
}

function productBreakdownOf(
  def: FunnelDefinition,
  sources: FunnelSources,
  identityProduct: Map<string, string>,
  successIdentities: Set<string>,
  cohort: readonly string[],
): { items: ProductBreakdown[]; total: number } {
  if (def.id !== 'marketplace-agent') return { items: [], total: 0 };

  const names = new Map<string, string>();
  sources.products.forEach((product) => names.set(product.id, product.name));

  const counts = new Map<string, { entries: number; success: number }>();
  cohort.forEach((identity) => {
    const productId = identityProduct.get(identity);
    if (!productId) return;
    const current = counts.get(productId) ?? { entries: 0, success: 0 };
    current.entries += 1;
    if (successIdentities.has(identity)) current.success += 1;
    counts.set(productId, current);
  });

  const out: ProductBreakdown[] = [];
  counts.forEach((value, productId) => {
    out.push({
      productId,
      name: names.get(productId) ?? productId,
      entries: value.entries,
      success: value.success,
    });
  });

  const sorted = out.sort((left, right) => right.entries - left.entries);
  return { items: sorted.slice(0, 20), total: sorted.length };
}

export interface ComputeFunnelOptions {
  windowDays: FunnelWindow;
  nowMs: number;
  sources: FunnelSources;
  health: readonly FunnelHealthCheck[];
}

export function computeFunnelSnapshot(
  def: FunnelDefinition,
  options: ComputeFunnelOptions,
): FunnelSnapshot {
  const { windowDays, nowMs, sources, health } = options;
  const windowStart = nowMs - windowDays * DAY_MS;
  const adapters = adaptersFor(def, sources);

  const factsByIdentity = new Map<string, Fact[]>();
  const identityProduct = new Map<string, string>();
  const stages = def.stages;
  let unlinked = 0;

  stages.forEach((stage, stageIndex) => {
    const adapter = adapters[stage.source];
    if (!adapter) return;

    adapter.rows.forEach((row) => {
      if (!matches(row, stage.reachedWhen)) return;

      const identity = adapter.identityOf(row);
      if (!identity) {
        // Строка без личности (ручная выдача без заказа) не человек в воронке.
        unlinked += 1;
        return;
      }

      const atMs = parseMs(row[stage.atField]) ?? parseMs(row[adapter.fallbackAtField]);
      const moneyField = stage.moneyField;
      const moneyUsd = moneyField
        ? (toNumber(row[moneyField]) ?? toNumber(row.amount_usd))
        : null;
      const stuckMoneyUsd =
        stage.stuckMoneyField !== undefined ? toNumber(row[stage.stuckMoneyField]) : null;

      const fact: Fact = { identity, stageIndex, atMs, moneyUsd, stuckMoneyUsd, row };
      const current = factsByIdentity.get(identity);
      if (current) current.push(fact);
      else factsByIdentity.set(identity, [fact]);

      if (stageIndex === 0) {
        const productId = toText(row.product_id);
        if (productId) identityProduct.set(identity, productId);
      }
    });
  });

  // Когорта: вход в окне. Строки без времени входа не угадываем — считаем
  // отдельным пробелом, а не «наверное, подходит».
  const cohort: string[] = [];
  const missingEntryTime = new Set<string>();
  factsByIdentity.forEach((facts, identity) => {
    const entries = facts.filter((fact) => fact.stageIndex === 0);
    if (entries.length === 0) return;

    // Порядок чтения (created_at desc) не должен решать, попал человек в окно
    // или нет: у него может быть несколько входов, и подходит любой.
    const inWindow = entries.some(
      (entry) => entry.atMs !== null && entry.atMs >= windowStart && entry.atMs <= nowMs,
    );
    if (inWindow) {
      cohort.push(identity);
      return;
    }
    if (entries.every((entry) => entry.atMs === null)) missingEntryTime.add(identity);
  });

  const reached: Set<string>[] = stages.map(() => new Set<string>());
  cohort.forEach((identity) => {
    const facts = factsByIdentity.get(identity) ?? [];
    const direct = new Set<number>();
    let maxIndex = -1;
    facts.forEach((fact) => {
      direct.add(fact.stageIndex);
      if (fact.stageIndex > maxIndex) maxIndex = fact.stageIndex;
    });
    for (let index = 0; index <= maxIndex; index += 1) {
      // Стадия засчитывается, если она пройдена напрямую или (для строго
      // последовательных воронок) человек дошёл до любой следующей.
      if (direct.has(index) || stages[index].inferFromLater !== false) {
        reached[index].add(identity);
      }
    }
  });

  const entryCount = reached[0].size;

  function earliestOf(identity: string, stageIndex: number): number | null {
    const facts = factsByIdentity.get(identity) ?? [];
    let best: number | null = null;
    facts.forEach((fact) => {
      if (fact.stageIndex !== stageIndex || fact.atMs === null) return;
      if (best === null || fact.atMs < best) best = fact.atMs;
    });
    return best;
  }

  function stageMoney(stageIndex: number): number | null {
    const stage = stages[stageIndex];
    if (!stage.moneyField) return null;

    let total = 0;
    cohort.forEach((identity) => {
      const facts = factsByIdentity.get(identity) ?? [];
      facts.forEach((fact) => {
        if (fact.stageIndex !== stageIndex) return;
        if (fact.moneyUsd !== null) total += fact.moneyUsd;
      });
    });
    return Math.round(total * 100) / 100;
  }

  function stageStuck(stageIndex: number): { count: number; moneyUsd: number } {
    const stage = stages[stageIndex];
    if (!stage.stuckWhen || !stage.slaHours) return { count: 0, moneyUsd: 0 };

    const limitMs = stage.slaHours * 60 * 60 * 1000;
    let count = 0;
    let moneyUsd = 0;

    cohort.forEach((identity) => {
      const facts = factsByIdentity.get(identity) ?? [];
      facts.forEach((fact) => {
        if (fact.stageIndex !== stageIndex || fact.atMs === null) return;
        if (nowMs - fact.atMs <= limitMs) return;
        if (!matches(fact.row, stage.stuckWhen as StagePredicate)) return;
        count += 1;
        if (fact.stuckMoneyUsd !== null) moneyUsd += fact.stuckMoneyUsd;
      });
    });

    return { count, moneyUsd: Math.round(moneyUsd * 100) / 100 };
  }

  function stageMedianHours(stageIndex: number): number | null {
    if (stageIndex === 0) return null;
    const previous = stages[stageIndex - 1];
    const current = stages[stageIndex];
    // Медиана по «знание загружено» или «проект выигран» была бы выдумкой:
    // у этих стадий нет настоящей отметки времени.
    if (previous.hasRealTime === false || current.hasRealTime === false) return null;

    const hours: number[] = [];
    cohort.forEach((identity) => {
      const from = earliestOf(identity, stageIndex - 1);
      const to = earliestOf(identity, stageIndex);
      if (from === null || to === null || to < from) return;
      hours.push((to - from) / (60 * 60 * 1000));
    });

    return median(hours);
  }

  const stageViews: FunnelStageView[] = stages.map((stage, stageIndex) => {
    const count = reached[stageIndex].size;
    const previousCount = stageIndex === 0 ? null : reached[stageIndex - 1].size;
    const lossCount =
      previousCount === null ? null : Math.max(previousCount - count, 0);
    const lossPct =
      previousCount === null || previousCount === 0 || lossCount === null
        ? null
        : Math.min(100, percent(lossCount, previousCount));

    return {
      id: stage.id,
      count,
      sharePct: percent(count, entryCount),
      lossCount,
      lossPct,
      medianHours: stageMedianHours(stageIndex),
      moneyUsd: stageMoney(stageIndex),
      stuck: stageStuck(stageIndex).count,
      notTracked: Boolean(stage.notTracked),
    };
  });

  const successIndex = stageIndexOf(stages, def.successStageId);
  const moneyIndex = def.moneyStageId ? stageIndexOf(stages, def.moneyStageId) : -1;

  const successIdentities = successIndex >= 0 ? reached[successIndex] : new Set<string>();
  const successCount = successIdentities.size;

  const moneyStageUsd = moneyIndex >= 0 ? (stageViews[moneyIndex].moneyUsd ?? 0) : 0;
  let moneySuccessUsd = 0;
  let moneyInFlightUsd = 0;

  if (def.id === 'aeo-audit') {
    // Для AEO деньги считаются по строкам, а не по личностям: у одного email
    // может быть два оплаченных счёта, а выдан только один. Иначе «в работе»
    // показывало бы 0 при реальном долге. `underpaid` в работу не входит:
    // недоплату нельзя закрыть отметкой, у неё своё решение.
    const due = (row: { paid_amount_usd: number | null; amount_usd: number }): number =>
      row.paid_amount_usd ?? row.amount_usd;

    const fulfilledMoney = sources.aeo
      .filter((row) => row.status === 'paid' && row.fulfilled_at !== null)
      .reduce((total, row) => total + due(row), 0);
    const inFlightMoney = sources.aeo
      .filter((row) => row.status === 'paid' && row.fulfilled_at === null)
      .reduce((total, row) => total + due(row), 0);

    moneySuccessUsd = Math.round(fulfilledMoney * 100) / 100;
    moneyInFlightUsd = Math.round(inFlightMoney * 100) / 100;
  } else if (moneyIndex >= 0) {
    successIdentities.forEach((identity) => {
      const facts = factsByIdentity.get(identity) ?? [];
      facts.forEach((fact) => {
        if (fact.stageIndex !== moneyIndex) return;
        if (fact.moneyUsd !== null) moneySuccessUsd += fact.moneyUsd;
      });
    });
    moneySuccessUsd = Math.round(moneySuccessUsd * 100) / 100;
    moneyInFlightUsd = Math.max(0, Math.round((moneyStageUsd - moneySuccessUsd) * 100) / 100);
  }

  const bottlenecks: FunnelBottleneck[] = [];
  for (let index = 1; index < stages.length; index += 1) {
    const lossCount = stageViews[index].lossCount ?? 0;
    const stuck = stageViews[index - 1].stuck;
    if (lossCount === 0 && stuck === 0) continue;

    const stuckMoney = stageStuck(index - 1).moneyUsd;
    bottlenecks.push({
      id: `stage:${stages[index].id}`,
      stageId: stages[index].id,
      lossCount,
      lossPct: stageViews[index].lossPct ?? 0,
      moneyUsd: stuckMoney > 0 ? stuckMoney : null,
      medianHours: stageViews[index].medianHours,
      stuck,
    });
  }
  bottlenecks.sort(
    (left, right) => (right.moneyUsd ?? 0) - (left.moneyUsd ?? 0) || right.lossCount - left.lossCount,
  );

  const gapCodes = new Set<string>(def.dataGaps);
  if (unlinked > 0) gapCodes.add('unlinked-identities');
  if (missingEntryTime.size > 0) gapCodes.add('missing-timestamps');
  if (entryCount === 0) gapCodes.add('empty-window');
  if (sources.warnings.length > 0) gapCodes.add('partial-sources');
  if (def.id === 'aeo-audit' && sources.aeo.some((row) => row.status === 'underpaid')) {
    gapCodes.add('aeo-underpaid');
  }

  const pending = def.id === 'aeo-audit' ? pendingFulfillmentOf(sources) : { items: [], total: 0 };
  const products = productBreakdownOf(def, sources, identityProduct, successIdentities, cohort);

  return {
    id: def.id,
    windowDays,
    fromIso: new Date(windowStart).toISOString(),
    toIso: new Date(nowMs).toISOString(),
    entries: entryCount,
    unlinked,
    stages: stageViews,
    successCount,
    successPct: percent(successCount, entryCount),
    moneyStageUsd,
    moneySuccessUsd,
    moneyInFlightUsd,
    bottlenecks: bottlenecks.slice(0, 2),
    health: healthFor(def.id, health),
    insights: [],
    dataGaps: Array.from(gapCodes),
    pendingFulfillment: pending.items,
    pendingFulfillmentTotal: pending.total,
    products: products.items,
    productsTotal: products.total,
  };
}

/** Прочитать источники и собрать снимок всех воронок за окно. */
export async function buildFunnelsReport(
  options: { windowDays?: FunnelWindow; now?: Date } = {},
): Promise<FunnelsReport> {
  const now = options.now ?? new Date();
  const windowDays = options.windowDays ?? 30;
  const nowMs = now.getTime();

  const sources = await loadFunnelSources(now);
  const health = computeFunnelHealth(buildHealthFacts(sources, nowMs));
  const insights = deriveFunnelInsights(buildInsightFacts(sources, nowMs));

  const funnels = FUNNEL_DEFINITIONS.map((def) => {
    const snapshot = computeFunnelSnapshot(def, { windowDays, nowMs, sources, health });
    snapshot.insights = insights.filter((insight) => insight.funnelId === def.id);
    return snapshot;
  });

  return {
    generatedAtIso: new Date(nowMs).toISOString(),
    windowDays,
    storage: sources.storage,
    funnels,
    insights,
    warnings: sources.warnings,
  };
}
