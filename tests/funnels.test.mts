// Воронки: агрегатор, правила и health.
//
// Тест не ходит в базу: агрегатор принимает уже прочитанные источники, поэтому
// проверяется на фикстурах. Это главное свойство выбранной архитектуры — если
// бы воронка считалась SQL-вью, проверить её без прода было бы нечем.
//
// Что ловим:
//   • когорта по времени входа: оплата «старого» человека не создаёт нового;
//   • монотонность: оплативший прошёл и чек-аут, даже если строки нет;
//   • считаются люди, а не строки (три счёта — один человек);
//   • «нет оплат» не срабатывает, если оплат не было никогда;
//   • health не показывает зелёный без данных.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  AEO_FUNNEL,
  FUNNEL_DEFINITIONS,
  MARKETPLACE_FUNNEL,
  PROJECT_FUNNEL,
  SUBSCRIPTION_FUNNEL,
  X402_FUNNEL,
} from '../lib/admin/funnels/definitions.ts';
import { computeFunnelSnapshot, hashEmailIdentity } from '../lib/admin/funnels/aggregate.ts';
import { buildInsightFacts, deriveFunnelInsights, type InsightFacts } from '../lib/admin/funnels/insights.ts';
import { buildHealthFacts, computeFunnelHealth, type HealthFacts } from '../lib/admin/funnels/health.ts';
import type {
  AeoRow,
  FunnelSources,
  LeadRow,
  OrderRow,
  ProjectRow,
  RunRow,
  X402ChallengeRow,
  X402Row,
} from '../lib/admin/funnels/types.ts';

const NOW = Date.UTC(2026, 10, 6, 0, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function iso(msAgo: number): string {
  return new Date(NOW - msAgo).toISOString();
}

function sources(partial: Partial<FunnelSources> = {}): FunnelSources {
  return {
    aeo: [],
    accounts: [],
    orders: [],
    runs: [],
    projects: [],
    leads: [],
    intents: [],
    payments: [],
    products: [],
    x402: [],
    x402Challenges: [],
    storage: 'supabase',
    emailConfigured: true,
    blockbeeConfigured: true,
    warnings: [],
    ...partial,
  };
}

function aeo(partial: Partial<AeoRow> & { id: string; email: string }): AeoRow {
  return {
    plan: 'aeo_starter',
    amount_usd: 199,
    paid_amount_usd: null,
    status: 'open',
    created_at: iso(2 * HOUR),
    paid_at: null,
    email_sent_at: null,
    fulfilled_at: null,
    email_last_error: null,
    email_attempts: 0,
    address_in: 'TTest000000000000000000000000000000000',
    ...partial,
  };
}

function order(partial: Partial<OrderRow> & { id: string }): OrderRow {
  return {
    account_id: 'acct-1',
    product_id: 'prod-1',
    status: 'requested',
    amount_usd: 49,
    requested_at: iso(2 * DAY),
    paid_at: null,
    granted_at: null,
    created_at: iso(2 * DAY),
    error: null,
    ...partial,
  };
}

function run(partial: Partial<RunRow>): RunRow {
  return {
    account_id: 'acct-1',
    product_id: 'prod-1',
    status: 'success',
    created_at: iso(DAY),
    ...partial,
  };
}

function x402(partial: Partial<X402Row> & { id: string }): X402Row {
  return {
    status: 'success',
    amount: 1,
    asset: 'USDC',
    tx_hash: `0x${partial.id}`,
    payer: '0xaaa',
    error_reason: null,
    created_at: iso(DAY),
    request_id: null,
    ...partial,
  };
}

function challenge(partial: Partial<X402ChallengeRow> & { id: string }): X402ChallengeRow {
  return {
    kind: 'paid',
    has_signature: true,
    request_id: null,
    created_at: iso(DAY),
    ...partial,
  };
}

function project(partial: Partial<ProjectRow> & { id: string }): ProjectRow {  return {
    status: 'lead',
    total_value_usd: 0,
    created_at: iso(10 * DAY),
    ...partial,
  };
}

function lead(partial: Partial<LeadRow> & { id: string }): LeadRow {
  return {
    email: 'lead@example.com',
    account_id: null,
    source: 'landing',
    status: 'new',
    created_at: iso(DAY),
    segment: 'unknown',
    payload: null,
    ...partial,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Идентичность                                                            */
/* -------------------------------------------------------------------------- */

check('email-хеш нормализует регистр и пробелы', hashEmailIdentity('  Ivan@Mail.RU ') === hashEmailIdentity('ivan@mail.ru'));
check('email-хеш не равен исходной строке', hashEmailIdentity('ivan@mail.ru') !== 'ivan@mail.ru');
check('пустой email не даёт личности', hashEmailIdentity('   ') === null);

/* -------------------------------------------------------------------------- */
/* 2. Реестр                                                                  */
/* -------------------------------------------------------------------------- */

check('реестр содержит 5 воронок', FUNNEL_DEFINITIONS.length === 5, String(FUNNEL_DEFINITIONS.length));
check(
  'id воронок уникальны',
  new Set(FUNNEL_DEFINITIONS.map((def) => def.id)).size === FUNNEL_DEFINITIONS.length,
);

let registryOk = true;
let registryProblem = '';
for (const def of FUNNEL_DEFINITIONS) {
  const stageIds = def.stages.map((stage) => stage.id);
  if (new Set(stageIds).size !== stageIds.length) {
    registryOk = false;
    registryProblem = `${def.id}: дубли стадий`;
    break;
  }
  for (const required of [def.entryStageId, def.successStageId, def.moneyStageId ?? '']) {
    if (required && !stageIds.includes(required)) {
      registryOk = false;
      registryProblem = `${def.id}: нет стадии ${required}`;
    }
  }
  for (const stage of def.stages) {
    if (!stage.atField) {
      registryOk = false;
      registryProblem = `${def.id}/${stage.id}: нет atField`;
    }
    if (stage.slaHours !== undefined && !stage.stuckWhen) {
      registryOk = false;
      registryProblem = `${def.id}/${stage.id}: SLA без условия зависания`;
    }
  }
}
check('реестр согласован (стадии, entry, success, money)', registryOk, registryProblem);
check(
  'шаблон маркетплейса параметризован каталогом',
  FUNNEL_DEFINITIONS.some((def) => def.kind === 'template' && def.template?.catalog === 'marketplace-products'),
);
check(
  'подписка признаёт деньги на стадии оплаты',
  SUBSCRIPTION_FUNNEL.moneyStageId === 'subscription-paid' && SUBSCRIPTION_FUNNEL.successStageId === 'subscription-paid',
);
check(
  'x402-воронка честно объявляет пробелы телеметрии',
  X402_FUNNEL.dataGaps.includes('x402-funnel-since-128') &&
    X402_FUNNEL.dataGaps.includes('x402-request-id-missing') &&
    X402_FUNNEL.dataGaps.includes('x402-no-buyer-identity'),
);

/* -------------------------------------------------------------------------- */
/* 3. AEO: когорта, монотонность, деньги, зависания                           */
/* -------------------------------------------------------------------------- */

const aeoSource = sources({
  aeo: [
    // Оплачен и выдан — успех.
    aeo({
      id: 's1',
      email: 'a@example.com',
      status: 'paid',
      created_at: iso(2 * DAY),
      paid_at: iso(2 * DAY),
      paid_amount_usd: 199,
      email_sent_at: iso(2 * DAY),
      fulfilled_at: iso(DAY),
    }),
    // Оплачен, письмо ушло, аудит не выдан.
    aeo({
      id: 's2',
      email: 'b@example.com',
      status: 'paid',
      amount_usd: 499,
      created_at: iso(3 * DAY),
      paid_at: iso(3 * DAY),
      paid_amount_usd: 499,
      email_sent_at: iso(3 * DAY),
    }),
    // Оплачен, но письма нет — долг доставки.
    aeo({
      id: 's3',
      email: 'c@example.com',
      status: 'paid',
      created_at: iso(4 * DAY),
      paid_at: iso(2 * HOUR),
      paid_amount_usd: 199,
    }),
    // Два зависших счёта (open > 2 ч).
    aeo({ id: 's4', email: 'd@example.com', status: 'open', created_at: iso(5 * HOUR) }),
    aeo({ id: 's5', email: 'e@example.com', status: 'open', created_at: iso(3 * HOUR) }),
    // Свежий pending — ещё не «застрял».
    aeo({ id: 's6', email: 'f@example.com', status: 'pending', created_at: iso(30 * 60 * 1000) }),
    // Истёк — вход был, но дальше не пошёл.
    aeo({ id: 's7', email: 'g@example.com', status: 'expired', created_at: iso(10 * DAY) }),
    // Старая сессия: вход вне окна 30 дней, оплата внутри — когорту не создаёт.
    aeo({
      id: 's8',
      email: 'h@example.com',
      status: 'paid',
      created_at: iso(40 * DAY),
      paid_at: iso(DAY),
      paid_amount_usd: 199,
      email_sent_at: iso(DAY),
    }),
  ],
});

const aeoSnap = computeFunnelSnapshot(AEO_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: aeoSource,
  health: [],
});

check('AEO: вход считается по окну, старая сессия не в когорте', aeoSnap.entries === 7, String(aeoSnap.entries));
check('AEO: оплачено 3 человека', aeoSnap.stages[1].count === 3, String(aeoSnap.stages[1].count));
check('AEO: письмо ушло двум', aeoSnap.stages[2].count === 2, String(aeoSnap.stages[2].count));
check('AEO: выдан один', aeoSnap.stages[3].count === 1, String(aeoSnap.stages[3].count));
check('AEO: успех = выданные', aeoSnap.successCount === 1 && aeoSnap.successPct === 14.3);
check('AEO: деньги оплаченной стадии', aeoSnap.moneyStageUsd === 897, String(aeoSnap.moneyStageUsd));
check('AEO: деньги дошедшие до успеха', aeoSnap.moneySuccessUsd === 199, String(aeoSnap.moneySuccessUsd));
// В работе — деньги по строкам «оплачено, но не выдано», включая старую
// сессию вне окна: это операционный долг, а не выручка когорты.
check('AEO: деньги в работе = сумма невыданных', aeoSnap.moneyInFlightUsd === 897, String(aeoSnap.moneyInFlightUsd));
check('AEO: два зависших счёта', aeoSnap.stages[0].stuck === 2, String(aeoSnap.stages[0].stuck));
check(
  'AEO: узкое место ранжируется по деньгам зависших счетов',
  aeoSnap.bottlenecks[0]?.stageId === 'checkout-paid' && aeoSnap.bottlenecks[0]?.moneyUsd === 398,
  JSON.stringify(aeoSnap.bottlenecks[0]),
);
check(
  'AEO: список на отметку — все оплаченные без выдачи (включая старую сессию)',
  aeoSnap.pendingFulfillment.length === 3,
  String(aeoSnap.pendingFulfillment.length),
);
check('AEO: список отсортирован от самой старой оплаты', aeoSnap.pendingFulfillment[0]?.sessionId === 's2');
check('AEO: PII в снимке нет', !JSON.stringify(aeoSnap.pendingFulfillment).includes('@'));

/* -------------------------------------------------------------------------- */
/* 4. Подписка                                                               */
/* -------------------------------------------------------------------------- */

const subscriptionSnap = computeFunnelSnapshot(SUBSCRIPTION_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: sources({
    accounts: [
      {
        id: 'a1',
        email: 'one@example.com',
        clinicName: 'One',
        domain: '',
        plan: 'free',
        intelligenceLevel: 'standard',
        intelligenceLevelPurchased: null,
        intelligenceExpiresAt: null,
        dialogsUsed: 2,
        dialogLimit: 200,
        status: 'active',
        createdAt: iso(5 * DAY),
        knowledgeLoaded: true,
        onboarding: { clinicName: true, knowledge: true, snippet: false },
        blocked: false,
        blockedReason: '',
        planExpiresAt: null,
        paidUntil: null,
        paidUntilDerived: false,
        keyMasked: 'sk_live_•••••',
        widgetEnabled: true,
      },
      {
        id: 'a2',
        email: 'two@example.com',
        clinicName: 'Two',
        domain: '',
        plan: 'growth',
        intelligenceLevel: 'standard',
        intelligenceLevelPurchased: null,
        intelligenceExpiresAt: null,
        dialogsUsed: 0,
        dialogLimit: 300,
        status: 'active',
        createdAt: iso(4 * DAY),
        knowledgeLoaded: false,
        onboarding: { clinicName: true, knowledge: false, snippet: false },
        blocked: false,
        blockedReason: '',
        planExpiresAt: null,
        paidUntil: null,
        paidUntilDerived: false,
        keyMasked: 'sk_live_•••••',
        widgetEnabled: true,
      },
      {
        id: 'a3',
        email: 'three@example.com',
        clinicName: 'Three',
        domain: '',
        plan: 'start',
        intelligenceLevel: 'standard',
        intelligenceLevelPurchased: null,
        intelligenceExpiresAt: null,
        dialogsUsed: 1,
        dialogLimit: 300,
        status: 'active',
        createdAt: iso(3 * DAY),
        knowledgeLoaded: true,
        onboarding: { clinicName: true, knowledge: true, snippet: false },
        blocked: false,
        blockedReason: '',
        planExpiresAt: null,
        paidUntil: null,
        paidUntilDerived: false,
        keyMasked: 'sk_live_•••••',
        widgetEnabled: true,
      },
      {
        // Платный, но заблокированный: в «активный план» не входит.
        id: 'a4',
        email: 'four@example.com',
        clinicName: 'Four',
        domain: '',
        plan: 'growth',
        intelligenceLevel: 'standard',
        intelligenceLevelPurchased: null,
        intelligenceExpiresAt: null,
        dialogsUsed: 0,
        dialogLimit: 300,
        status: 'blocked',
        createdAt: iso(2 * DAY),
        knowledgeLoaded: false,
        onboarding: { clinicName: true, knowledge: false, snippet: false },
        blocked: true,
        blockedReason: 'demo',
        planExpiresAt: null,
        paidUntil: null,
        paidUntilDerived: false,
        keyMasked: 'sk_live_•••••',
        widgetEnabled: false,
      },
    ] as unknown as FunnelSources['accounts'],
  }),
  health: [],
});

check('Подписка: четыре регистрации', subscriptionSnap.entries === 4, String(subscriptionSnap.entries));

/* Правило MRR совпадает с «Аналитикой»: заблокированный платный аккаунт платит и
   входит в деньги, истёкший — нет. */
check('Подписка: активных платных три', subscriptionSnap.successCount === 3);
check('Подписка: база знаний у двух', subscriptionSnap.stages[1].count === 2);
check('Подписка: диалог у двух', subscriptionSnap.stages[2].count === 2);
check('Подписка: платных по деньгам три', subscriptionSnap.stages[3].count === 3);
check('Подписка: деньги = 49 + 99 + 99', subscriptionSnap.moneyStageUsd === 247, String(subscriptionSnap.moneyStageUsd));
check('Подписка: медианы без настоящего времени не считаются', subscriptionSnap.stages[1].medianHours === null && subscriptionSnap.stages[3].medianHours === null);

/* -------------------------------------------------------------------------- */
/* 5. Маркетплейс: шаблон и успех по прогону                                  */
/* -------------------------------------------------------------------------- */

const marketplaceSnap = computeFunnelSnapshot(MARKETPLACE_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: sources({
    orders: [
      order({ id: 'o1', account_id: 'a', status: 'granted', requested_at: iso(2 * DAY), paid_at: iso(2 * DAY), granted_at: iso(2 * DAY) }),
      order({ id: 'o2', account_id: 'b', status: 'requested', requested_at: iso(3 * DAY) }),
      order({ id: 'o3', account_id: 'c', product_id: 'prod-2', status: 'granted', requested_at: iso(2 * DAY), paid_at: iso(2 * DAY), granted_at: iso(2 * DAY) }),
    ],
    runs: [run({ account_id: 'a', product_id: 'prod-1', created_at: iso(DAY) })],
    products: [
      { id: 'prod-1', slug: 'ax-designer', kind: 'agent', status: 'live', name: 'AX-дизайнер' },
      { id: 'prod-2', slug: 'aeo-auditor', kind: 'agent', status: 'live', name: 'AEO-аудитор' },
    ],
  }),
  health: [],
});

check('Маркетплейс: три заказа', marketplaceSnap.entries === 3, String(marketplaceSnap.entries));
check('Маркетплейс: оплачено два', marketplaceSnap.stages[1].count === 2);
check('Маркетплейс: выдано два', marketplaceSnap.stages[2].count === 2);
check('Маркетплейс: прогон только у одного', marketplaceSnap.stages[3].count === 1);
check('Маркетплейс: успех требует прогона, а не только выдачи', marketplaceSnap.successCount === 1);
check('Маркетплейс: деньги в работе = оплачено минус успех', marketplaceSnap.moneyInFlightUsd === 49, String(marketplaceSnap.moneyInFlightUsd));
check('Маркетплейс: зависший заказ > 24 ч', marketplaceSnap.stages[0].stuck === 1);
check('Маркетплейс: разбивка по продуктам', marketplaceSnap.products.length === 2 && marketplaceSnap.products[0].name === 'AX-дизайнер');

/* -------------------------------------------------------------------------- */
/* 6. Проекты                                                                 */
/* -------------------------------------------------------------------------- */

const projectSnap = computeFunnelSnapshot(PROJECT_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: sources({
    projects: [
      project({ id: 'p1', status: 'delivered', total_value_usd: 10000, created_at: iso(20 * DAY) }),
      project({ id: 'p2', status: 'won', total_value_usd: 5000, created_at: iso(29 * DAY) }),
      project({ id: 'p3', status: 'lead', total_value_usd: 0, created_at: iso(2 * DAY) }),
      // Старше окна: не должно попасть в когорту, даже если статус «сдан».
      project({ id: 'p4', status: 'delivered', total_value_usd: 7000, created_at: iso(60 * DAY) }),
    ],
  }),
  health: [],
});

check('Проекты: вход = созданные в окне', projectSnap.entries === 3, String(projectSnap.entries));
check('Проекты: выигранных два', projectSnap.stages[2].count === 2);
check('Проекты: сдан один', projectSnap.successCount === 1);
check('Проекты: деньги в работе = 5000', projectSnap.moneyInFlightUsd === 5000, String(projectSnap.moneyInFlightUsd));
check('Проекты: SLA сдачи ловит won старше 21 дня', projectSnap.stages[2].stuck === 1);
check('Проекты: проект вне окна не попадает в когорту', projectSnap.entries === 3);

/* -------------------------------------------------------------------------- */
/* 7. Правила                                                                 */
/* -------------------------------------------------------------------------- */

function insightFacts(overrides: {
  aeo?: Partial<InsightFacts['aeo']>;
  payments?: Partial<InsightFacts['payments']>;
  leads?: Partial<InsightFacts['leads']>;
  marketplace?: Partial<InsightFacts['marketplace']>;
  projects?: Partial<InsightFacts['projects']>;
  x402?: Partial<InsightFacts['x402']>;
} = {}): InsightFacts {
  return {
    nowMs: NOW,
    aeo: {
      total: 0,
      openOlder1h: 0,
      openStuck2h: 0,
      openStuckMoneyUsd: 0,
      oldestOpenHours: null,
      paid: 0,
      paidNotFulfilled: 0,
      paidNotFulfilledMoneyUsd: 0,
      oldestPaidNotFulfilledHours: null,
      emailBacklog: 0,
      oldestEmailBacklogHours: null,
      paidIn24h: 0,
      hasAnyPaid: false,
      started7: 0,
      startedPrev7: 0,
      paid7: 0,
      paidPrev7: 0,
      ...overrides.aeo,
    },
    payments: { in24h: 0, ...overrides.payments },
    leads: {
      total30: 0,
      withoutEmail30: 0,
      bySource7: {},
      bySourcePrev7: {},
      ...overrides.leads,
    },
    marketplace: {
      requested7: 0,
      paid7: 0,
      requestedPrev7: 0,
      paidPrev7: 0,
      ...overrides.marketplace,
    },
    projects: {
      wonNotDelivered: 0,
      moneyUsd: 0,
      oldestDays: null,
      ...overrides.projects,
    },
    x402: {
      total: 0,
      settled: 0,
      failed: 0,
      settled24h: 0,
      failed24h: 0,
      lastSettledHours: null,
      lastFailedHours: null,
      hasHistory: false,
      ...overrides.x402,
    },
  };
}

function codes(facts: InsightFacts): string[] {
  return deriveFunnelInsights(facts).map((insight) => insight.code);
}

check(
  'правило: зависший чекаут',
  codes(insightFacts({ aeo: { openStuck2h: 2, oldestOpenHours: 5, openStuckMoneyUsd: 398 } })).includes('stuck-checkout'),
);
check(
  'правило: тишина платежей при открытых счетах',
  codes(insightFacts({ aeo: { openOlder1h: 3, hasAnyPaid: true } })).includes('payment-silent'),
);
check(
  'правило: тишина платежей не срабатывает без истории оплат',
  !codes(insightFacts({ aeo: { openOlder1h: 3, hasAnyPaid: false } })).includes('payment-silent'),
);
check(
  'правило: оплачено, но не выдано (SLA 48 ч)',
  deriveFunnelInsights(
    insightFacts({ aeo: { paidNotFulfilled: 2, oldestPaidNotFulfilledHours: 50, paidNotFulfilledMoneyUsd: 398 } }),
  ).find((insight) => insight.code === 'paid-not-fulfilled')?.severity === 'critical',
);
check(
  'правило: невыданное моложе 48 ч — предупреждение, а не красный',
  deriveFunnelInsights(
    insightFacts({ aeo: { paidNotFulfilled: 1, oldestPaidNotFulfilledHours: 10 } }),
  ).find((insight) => insight.code === 'paid-not-fulfilled')?.severity === 'warning',
);
check(
  'граница SLA: ровно 48 ч — уже критично',
  deriveFunnelInsights(
    insightFacts({ aeo: { paidNotFulfilled: 1, oldestPaidNotFulfilledHours: 48 } }),
  ).find((insight) => insight.code === 'paid-not-fulfilled')?.severity === 'critical',
);
check(
  'правило: долг писем',
  codes(insightFacts({ aeo: { emailBacklog: 1, oldestEmailBacklogHours: 30 } })).includes('email-backlog'),
);
check(
  'правило: замолчавший источник заявок',
  codes(insightFacts({ leads: { bySourcePrev7: { audit: 3 }, bySource7: {} } })).includes('lead-source-silent'),
);
check(
  'правило: падение конверсии на достаточной выборке',
  codes(insightFacts({ aeo: { startedPrev7: 40, paidPrev7: 4, started7: 40, paid7: 1 } })).includes('conversion-drop'),
);
check(
  'правило: падение конверсии не срабатывает на малой выборке',
  !codes(insightFacts({ aeo: { startedPrev7: 5, paidPrev7: 1, started7: 5, paid7: 0 } })).includes('conversion-drop'),
);
check(
  'правило: доля заявок без email',
  codes(insightFacts({ leads: { total30: 10, withoutEmail30: 5 } })).includes('identity-gap'),
);
check(
  'правило: просрочка сдачи проекта',
  codes(insightFacts({ projects: { wonNotDelivered: 2, oldestDays: 30, moneyUsd: 10000 } })).includes('project-delivery-sla'),
);
check(
  'правило: сдача в срок не поднимает флаг',
  !codes(insightFacts({ projects: { wonNotDelivered: 1, oldestDays: 10 } })).includes('project-delivery-sla'),
);
check(
  'правило: x402 — отказы без settle за сутки',
  codes(insightFacts({ x402: { hasHistory: true, failed24h: 3, settled24h: 0 } })).includes(
    'x402-settle-failing',
  ),
);
check(
  'правило: x402 — отказы есть, settle молчит 72 ч',
  codes(
    insightFacts({ x402: { hasHistory: true, failed24h: 1, lastSettledHours: 100 } }),
  ).includes('x402-silent'),
);
check(
  'правила сортируются: critical раньше warning',
  deriveFunnelInsights(
    insightFacts({
      aeo: { openStuck2h: 1, oldestOpenHours: 5, paidNotFulfilled: 1, oldestPaidNotFulfilledHours: 60 },
    }),
  )[0]?.severity === 'critical',
);

/* -------------------------------------------------------------------------- */
/* 8. Health                                                                  */
/* -------------------------------------------------------------------------- */

function healthFacts(
  input: {
    storage?: HealthFacts['storage'];
    warnings?: string[];
    emailConfigured?: boolean;
    blockbeeConfigured?: boolean;
    invoicesTotal?: number;
    paymentsTotal?: number;
    openStuck2h?: number;
    hasAnyPaid?: boolean;
    lastPaidAtMs?: number | null;
    emailBacklog?: number;
    oldestEmailBacklogHours?: number | null;
    emailErrors?: number;
    lastEmailSentAtMs?: number | null;
  } = {},
): HealthFacts {
  return {
    nowMs: NOW,
    storage: input.storage ?? 'supabase',
    warnings: input.warnings ?? [],
    emailConfigured: input.emailConfigured ?? true,
    blockbeeConfigured: input.blockbeeConfigured ?? true,
    invoicesTotal: input.invoicesTotal ?? 0,
    paymentsTotal: input.paymentsTotal ?? 0,
    openStuck2h: input.openStuck2h ?? 0,
    hasAnyPaid: input.hasAnyPaid ?? false,
    lastPaidAtMs: input.lastPaidAtMs ?? null,
    emailBacklog: input.emailBacklog ?? 0,
    oldestEmailBacklogHours: input.oldestEmailBacklogHours ?? null,
    emailErrors: input.emailErrors ?? 0,
    lastEmailSentAtMs: input.lastEmailSentAtMs ?? null,
  };
}

function healthById(facts: HealthFacts) {
  const map = new Map<string, { status: string; reason: string }>();
  for (const item of computeFunnelHealth(facts)) map.set(item.id, { status: item.status, reason: item.reason });
  return map;
}

const notConfigured = healthById(
  healthFacts({ blockbeeConfigured: false, emailConfigured: false, invoicesTotal: 3 }),
);
check('health: BlockBee без ключа — down', notConfigured.get('blockbee')?.status === 'down');
check('health: Resend без ключа — down', notConfigured.get('resend')?.status === 'down');

const noData = healthById(healthFacts());
check('health: без счетов BlockBee — unknown, а не ok', noData.get('blockbee')?.status === 'unknown');
check('health: без счетов Resend — unknown', noData.get('resend')?.status === 'unknown');
check('health: чтение без ошибок — ok', noData.get('supabase')?.status === 'ok');

const invoicesNoPayments = healthById(
  healthFacts({ invoicesTotal: 3, paymentsTotal: 0, hasAnyPaid: false }),
);
check(
  'health: счета есть, оплат нет — Resend unknown, а не ok',
  invoicesNoPayments.get('resend')?.status === 'unknown' &&
    invoicesNoPayments.get('resend')?.reason === 'no-paid-history',
);
check(
  'health: счета есть, оплат нет — свип писем unknown',
  invoicesNoPayments.get('cron-email')?.status === 'unknown',
);

const fileMode = healthById(healthFacts({ storage: 'file', warnings: ['x'] }));
check('health: файловый режим — warn', fileMode.get('supabase')?.status === 'warn');
check('health: ошибки чтения — warn с причиной', fileMode.get('supabase')?.reason === 'file-mode' || fileMode.get('supabase')?.reason === 'read-warnings');

const backlog = healthById(
  healthFacts({
    invoicesTotal: 3,
    paymentsTotal: 1,
    hasAnyPaid: true,
    lastPaidAtMs: NOW - 2 * DAY,
    emailBacklog: 2,
    oldestEmailBacklogHours: 26,
    emailErrors: 1,
  }),
);
check('health: долг писем + ошибки — down у Resend', backlog.get('resend')?.status === 'down');
check('health: свип писем видит долг', backlog.get('cron-email')?.status === 'warn');

const paidButNeverSent = healthById(
  healthFacts({
    invoicesTotal: 3,
    paymentsTotal: 1,
    hasAnyPaid: true,
    lastPaidAtMs: NOW - 2 * HOUR,
    emailBacklog: 0,
    lastEmailSentAtMs: null,
  }),
);
check(
  'health: оплата без единого письма — unknown, а не ok',
  paidButNeverSent.get('resend')?.status === 'unknown' &&
    paidButNeverSent.get('resend')?.reason === 'no-sends',
);

const silentPayments = healthById(
  healthFacts({
    invoicesTotal: 5,
    paymentsTotal: 1,
    hasAnyPaid: true,
    lastPaidAtMs: NOW - 100 * HOUR,
    openStuck2h: 2,
    emailBacklog: 0,
    emailErrors: 0,
    lastEmailSentAtMs: NOW - 2 * HOUR,
  }),
);
check('health: долгая тишина платежей при открытых счетах — warn', silentPayments.get('blockbee')?.status === 'warn');
check('health: причина тишины платежей', silentPayments.get('blockbee')?.reason === 'stale-payments');

/* -------------------------------------------------------------------------- */
/* 8.1. Два счёта одного человека и пустая воронка                             */
/* -------------------------------------------------------------------------- */

const twoInvoices = computeFunnelSnapshot(AEO_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: sources({
    aeo: [
      aeo({
        id: 'd1',
        email: 'same@example.com',
        status: 'paid',
        created_at: iso(5 * DAY),
        paid_at: iso(5 * DAY),
        paid_amount_usd: 199,
        email_sent_at: iso(5 * DAY),
        fulfilled_at: iso(4 * DAY),
      }),
      aeo({
        id: 'd2',
        email: 'same@example.com',
        status: 'paid',
        created_at: iso(3 * DAY),
        paid_at: iso(3 * DAY),
        paid_amount_usd: 199,
        email_sent_at: iso(3 * DAY),
      }),
    ],
  }),
  health: [],
});

check('Два счёта одного email — один человек', twoInvoices.entries === 1);
check('Два счёта: оплаченная стадия = 1 личность', twoInvoices.stages[1].count === 1);
check('Два счёта: деньги оплаченного = 398', twoInvoices.moneyStageUsd === 398, String(twoInvoices.moneyStageUsd));
check('Два счёта: деньги выданного = 199', twoInvoices.moneySuccessUsd === 199, String(twoInvoices.moneySuccessUsd));
check('Два счёта: в работе = 199, а не 0', twoInvoices.moneyInFlightUsd === 199, String(twoInvoices.moneyInFlightUsd));

const emptySnap = computeFunnelSnapshot(AEO_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: sources(),
  health: [],
});
check('Пустая воронка: вход 0', emptySnap.entries === 0);
check('Пустая воронка: все этапы 0', emptySnap.stages.every((stage) => stage.count === 0));
check('Пустая воронка: успех 0, а не NaN', emptySnap.successPct === 0);
check('Пустая воронка: пробел данных empty-window', emptySnap.dataGaps.includes('empty-window'));
check(
  'Пустая воронка: PII в снимке нет',
  !JSON.stringify([emptySnap, aeoSnap, twoInvoices]).includes('@'),
);

/* -------------------------------------------------------------------------- */
/* 8.2. Контактные заявки не считаются «без email»                             */
/* -------------------------------------------------------------------------- */

const widgetLeads = sources({
  leads: Array.from({ length: 12 }, (_, index) =>
    lead({ id: `w${index}`, source: 'widget', email: null }),
  ),
});
check(
  'Правило identity-gap не срабатывает на виджетных заявках',
  !deriveFunnelInsights(buildInsightFacts(widgetLeads, NOW))
    .map((insight) => insight.code)
    .includes('identity-gap'),
);

const landingLeadsNoEmail = sources({
  leads: Array.from({ length: 12 }, (_, index) =>
    lead({ id: `l${index}`, source: 'landing', email: null }),
  ),
});
check(
  'Правило identity-gap срабатывает на формах, где email ожидается',
  deriveFunnelInsights(buildInsightFacts(landingLeadsNoEmail, NOW))
    .map((insight) => insight.code)
    .includes('identity-gap'),
);

/* -------------------------------------------------------------------------- */
/* 9. Вкладка админки                                                         */
/* -------------------------------------------------------------------------- */

function readRepoFile(...parts: string[]): string {
  try {
    return readFileSync(join(process.cwd(), ...parts), 'utf8');
  } catch {
    return '';
  }
}

const dashboardSource = readRepoFile('components', 'admin', 'admin-dashboard.tsx');
const i18nSource = readRepoFile('lib', 'admin-i18n.ts');
const funnelsPage = readRepoFile('app', 'admin', '(panel)', 'funnels', 'page.tsx');

check('вкладка объявлена в AdminTabId', dashboardSource.includes("| 'funnels'"));
check(
  'вкладка есть в TABS с иконкой',
  /id: 'funnels',\s*icon: Filter/.test(dashboardSource),
);
check(
  'панель смонтирована и скрывается по activeTab',
  dashboardSource.includes('id="admin-panel-funnels"') &&
    dashboardSource.includes("hidden={activeTab !== 'funnels'}"),
);
check('прямой адрес /admin/funnels рендерит админку', funnelsPage.includes('initialTab="funnels"'));
check(
  'ключ вкладки есть в обоих словарях',
  (i18nSource.match(/funnels: \{/g) ?? []).length >= 2,
);
check(
  'у вкладки есть label, title и description в RU и EN',
  (i18nSource.match(/title: 'Воронки'/g) ?? []).length === 1 &&
    (i18nSource.match(/title: 'Funnels'/g) ?? []).length === 1,
);

/* -------------------------------------------------------------------------- */
/* 10. Миграция                                                               */
/* -------------------------------------------------------------------------- */

function readMigration(): string {
  try {
    return readFileSync(join(process.cwd(), 'supabase', 'migrations', '097_fulfillment.sql'), 'utf8');
  } catch {
    return '';
  }
}

const migration = readMigration();
check('миграция 097 создаёт fulfilled_at защитно', migration.includes('add column if not exists fulfilled_at'));
check(
  'миграция 097 создаёт индекс (status, fulfilled_at)',
  migration.includes('aeo_checkout_sessions_status_fulfilled_idx') && migration.includes('where status = \'paid\''),
);
check('миграция 097 пишется в журнал', migration.includes("values ('097', '097_fulfillment')"));

// `lead()` используется в правилах через факты, а не напрямую; держим импорт
// живым, чтобы фикстура оставалась рядом с остальными.
// Подписочный контур: интент оплачен — health должен это видеть, не только AEO.
const intentSources = sources({
  intents: [
    {
      id: 'i1',
      status: 'paid',
      created_at: iso(DAY),
      settled_at: iso(2 * HOUR),
      amount_usd: 49,
    },
  ],
});
const intentHealth = buildHealthFacts(intentSources, NOW);
check(
  'health: оплаченный интент делает контур известным',
  intentHealth.hasAnyPaid && intentHealth.invoicesTotal === 1,
);

/* -------------------------------------------------------------------------- */
/* 11. B2A: воронка x402                                                      */
/* -------------------------------------------------------------------------- */

const x402Sources = sources({
  x402Challenges: [
    challenge({ id: 'c1', request_id: 'r1', created_at: iso(2 * DAY) }),
    challenge({ id: 'c2', request_id: 'r2', created_at: iso(DAY) }),
    // Подписи нет: агент увидел цену и ушёл.
    challenge({ id: 'c3', request_id: 'r3', has_signature: false, created_at: iso(3 * HOUR) }),
    // Подпись есть, но settle не прошёл.
    challenge({ id: 'c4', request_id: 'r4', created_at: iso(4 * HOUR) }),
    // Челлендж без request_id: с платежом не сшивается, считается потерей.
    challenge({ id: 'c5', has_signature: true, created_at: iso(5 * HOUR) }),
    // GET-discovery — индексатор, не покупатель: в когорту не входит.
    challenge({ id: 'c6', kind: 'discovery', request_id: 'r6', created_at: iso(6 * HOUR) }),
  ],
  x402: [
    x402({ id: 'p1', request_id: 'r1', created_at: iso(2 * DAY), amount: 1 }),
    x402({ id: 'p2', request_id: 'r2', created_at: iso(DAY), amount: 1 }),
    // Verify прошёл, обработчик упал — денег нет.
    x402({
      id: 'p3',
      request_id: 'r4',
      payer: null,
      status: 'failed',
      tx_hash: null,
      error_reason: 'handler_failed:502',
      created_at: iso(4 * HOUR),
    }),
  ],
});

const x402Snapshot = computeFunnelSnapshot(X402_FUNNEL, {
  windowDays: 30,
  nowMs: NOW,
  sources: x402Sources,
  health: [],
});

check(
  'x402: в когорте 5 paid-челленджей, discovery не считается',
  x402Snapshot.entries === 5,
  String(x402Snapshot.entries),
);
check(
  'x402: подпись предъявлена в 4 из 5',
  x402Snapshot.stages.find((stage) => stage.id === 'challenge-signed')?.count === 4,
  String(x402Snapshot.stages.find((stage) => stage.id === 'challenge-signed')?.count),
);
check(
  'x402: settle прошли 2',
  x402Snapshot.stages.find((stage) => stage.id === 'settled')?.count === 2,
  String(x402Snapshot.stages.find((stage) => stage.id === 'settled')?.count),
);
check(
  'x402: выручка только по успешным',
  x402Snapshot.moneySuccessUsd === 2,
  String(x402Snapshot.moneySuccessUsd),
);
check(
  'x402: транзакции записаны у двух успехов',
  x402Snapshot.stages.find((stage) => stage.id === 'tx-recorded')?.count === 2,
  String(x402Snapshot.stages.find((stage) => stage.id === 'tx-recorded')?.count),
);
check(
  'x402: отказы и несвязанные челленджи видны как потеря',
  x402Snapshot.stages.find((stage) => stage.id === 'settled')?.lossCount === 2,
  String(x402Snapshot.stages.find((stage) => stage.id === 'settled')?.lossCount),
);
check(
  'x402: воронка объявляет, что начинает с 128',
  x402Snapshot.dataGaps.includes('x402-funnel-since-128'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
