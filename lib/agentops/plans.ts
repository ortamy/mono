/**
 * Тарифы AgentOps (Phase 3).
 *
 * Источник правды по составу планов — `marketplace_products`/`marketplace_tiers`
 * (миграция 132). Здесь — только зеркало для кода: если разойдётся, миграция и
 * тест поймают это раньше, чем клиент увидит неверный лимит.
 *
 * `eventsPerMonth` — потолок принятых событий за календарный месяц UTC;
 * `-1` в `pdfExportsPerMonth` означает «без лимита».
 */

export type AgentOpsPlanId = 'free' | 'starter' | 'growth' | 'scale';

export interface AgentOpsPlanLimits {
  eventsPerMonth: number;
  projects: number;
  retentionDays: number;
  seats: number;
  statusPages: boolean;
  pdfExportsPerMonth: number;
}

export interface AgentOpsPlan {
  id: AgentOpsPlanId;
  sku: string;
  name: string;
  priceUsd: number;
  limits: AgentOpsPlanLimits;
}

export const AGENTOPS_PLANS: Record<AgentOpsPlanId, AgentOpsPlan> = {
  free: {
    id: 'free',
    sku: 'agentops-free',
    name: 'Free',
    priceUsd: 0,
    limits: {
      eventsPerMonth: 100_000,
      projects: 1,
      retentionDays: 7,
      seats: 1,
      statusPages: false,
      pdfExportsPerMonth: 0,
    },
  },
  starter: {
    id: 'starter',
    sku: 'agentops-starter',
    name: 'Starter',
    priceUsd: 99,
    limits: {
      eventsPerMonth: 1_000_000,
      projects: 2,
      retentionDays: 30,
      seats: 3,
      statusPages: true,
      pdfExportsPerMonth: 4,
    },
  },
  growth: {
    id: 'growth',
    sku: 'agentops-growth',
    name: 'Growth',
    priceUsd: 299,
    limits: {
      eventsPerMonth: 5_000_000,
      projects: 5,
      retentionDays: 90,
      seats: 10,
      statusPages: true,
      pdfExportsPerMonth: 20,
    },
  },
  scale: {
    id: 'scale',
    sku: 'agentops-scale',
    name: 'Scale',
    priceUsd: 999,
    limits: {
      eventsPerMonth: 25_000_000,
      projects: 20,
      retentionDays: 365,
      seats: 50,
      statusPages: true,
      pdfExportsPerMonth: -1,
    },
  },
};

export const FREE_PLAN = AGENTOPS_PLANS.free;

const PLAN_ORDER: AgentOpsPlanId[] = ['free', 'starter', 'growth', 'scale'];

export function planRank(plan: AgentOpsPlanId): number {
  return PLAN_ORDER.indexOf(plan);
}

export function planById(id: string | null | undefined): AgentOpsPlan {
  return (id && (AGENTOPS_PLANS as Record<string, AgentOpsPlan>)[id]) || FREE_PLAN;
}

export function planBySku(sku: string | null | undefined): AgentOpsPlan | null {
  if (!sku) return null;
  const found = Object.keys(AGENTOPS_PLANS)
    .map((key) => AGENTOPS_PLANS[key as AgentOpsPlanId])
    .find((plan) => plan.sku === sku);
  return found ?? null;
}

/** Похоже ли SKU на платный план AgentOps. */
export function isAgentOpsPlanSku(sku: string | null | undefined): boolean {
  return Boolean(sku && sku.indexOf('agentops-') === 0);
}

/** Максимальный проект тарифа: retention не должен превышать план. */
export function clampRetention(plan: AgentOpsPlan, requested: number): number {
  return Math.max(1, Math.min(plan.limits.retentionDays, Math.floor(requested)));
}

/** Первое число месяца UTC — окно месячной квоты. */
export function monthStartIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** Процент израсходованной квоты; `null` — лимита нет. */
export function quotaPercent(used: number, limit: number | null): number | null {
  if (limit === null || !Number.isFinite(limit)) return null;
  if (limit <= 0) return 100;
  const safeUsed = Number.isFinite(used) && used > 0 ? used : 0;
  return Math.min(100, Math.round((safeUsed / limit) * 1000) / 10);
}

/**
 * Срок нового entitlement. Продление считается от текущего срока, если он ещё
 * в будущем, а не от «сейчас»: иначе повторная оплата до окончания периода
 * срезала бы уже оплаченные дни.
 */
export function extendEntitlementExpiry(
  existingExpiresAt: string | null | undefined,
  days: number,
  now: Date = new Date(),
): string {
  const nowMs = now.getTime();
  const existingMs =
    typeof existingExpiresAt === 'string' ? Date.parse(existingExpiresAt) : Number.NaN;
  const base = Number.isFinite(existingMs) && existingMs > nowMs ? existingMs : nowMs;
  const term = Math.max(1, Math.floor(days));
  return new Date(base + term * 24 * 60 * 60 * 1000).toISOString();
}

export interface AgentOpsAccountPlan {
  plan: AgentOpsPlan;
  /** SKU действующего entitlement; `null` — плана нет, работает Free. */
  sku: string | null;
  source: 'entitlement' | 'free';
  expiresAt: string | null;
}

export const FREE_ACCOUNT_PLAN: AgentOpsAccountPlan = {
  plan: FREE_PLAN,
  sku: null,
  source: 'free',
  expiresAt: null,
};

/** Платный тариф выше бесплатного; нужен для выбора лучшего entitlement. */
export function betterPlan(
  current: AgentOpsAccountPlan,
  candidate: AgentOpsAccountPlan,
): AgentOpsAccountPlan {
  return planRank(candidate.plan.id) > planRank(current.plan.id) ? candidate : current;
}
