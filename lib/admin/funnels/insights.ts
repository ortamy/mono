import type { FunnelInsight, FunnelSources, InsightSeverity } from './types';

/**
 * Детерминированные сигналы воронки.
 *
 * Это не «AI-аналитика»: правила считаются здесь и сейчас, без модели, поэтому
 * одинаковые данные всегда дают одинаковый ответ, а тест может проверить порог.
 * Модель получает уже готовый снимок и объясняет причину — но не ищет аномалию.
 *
 * Главная защита от ложных тревог — история: правило «нет оплат за 24 часа» не
 * срабатывает, если оплат не было никогда. Иначе новый проект показывал бы
 * вечный красный флаг вместо честного «данных пока нет».
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Источники, где email не спрашивают по устройству формы.
 *
 * Виджет собирает телефон/Telegram, `/api/design-lead` — контакт для дизайн-
 * студии и пишет один из семи тегов. Если такие заявки попадают в «долю без
 * email», предупреждение горит всегда и перестаёт что-либо значить. Реестр
 * явный, а не эвристика: новый контактный источник добавляется одной строкой.
 */
export const CONTACT_ONLY_LEAD_SOURCES: ReadonlySet<string> = new Set([
  'widget',
  'design',
  'home',
  'contact',
  'solutions',
  'en_landing',
  'en_concierge',
  'en_web',
]);

export interface InsightFacts {
  nowMs: number;
  aeo: {
    total: number;
    openOlder1h: number;
    openStuck2h: number;
    openStuckMoneyUsd: number;
    oldestOpenHours: number | null;
    paid: number;
    paidNotFulfilled: number;
    paidNotFulfilledMoneyUsd: number;
    oldestPaidNotFulfilledHours: number | null;
    emailBacklog: number;
    oldestEmailBacklogHours: number | null;
    paidIn24h: number;
    hasAnyPaid: boolean;
    started7: number;
    startedPrev7: number;
    paid7: number;
    paidPrev7: number;
  };
  payments: { in24h: number };
  leads: {
    total30: number;
    withoutEmail30: number;
    bySource7: Record<string, number>;
    bySourcePrev7: Record<string, number>;
  };
  marketplace: {
    requested7: number;
    paid7: number;
    requestedPrev7: number;
    paidPrev7: number;
  };
  projects: {
    wonNotDelivered: number;
    moneyUsd: number;
    oldestDays: number | null;
  };
  x402: {
    total: number;
    settled: number;
    failed: number;
    settled24h: number;
    failed24h: number;
    lastSettledHours: number | null;
    lastFailedHours: number | null;
    hasHistory: boolean;
  };
}

function parseMs(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hoursSince(nowMs: number, atMs: number | null): number | null {
  if (atMs === null) return null;
  return Math.max(0, Math.round((nowMs - atMs) / HOUR_MS));
}

function ageLimitMs(hours: number): number {
  return hours * HOUR_MS;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

/** Собрать факты для правил из уже прочитанных источников. Чистая функция. */
export function buildInsightFacts(sources: FunnelSources, nowMs: number): InsightFacts {
  const dayStart24 = nowMs - DAY_MS;
  const dayStart7 = nowMs - 7 * DAY_MS;
  const dayStartPrev7 = nowMs - 14 * DAY_MS;
  const dayStart30 = nowMs - 30 * DAY_MS;
  const hourStart1 = nowMs - HOUR_MS;

  let openOlder1h = 0;
  let openStuck2h = 0;
  let openStuckMoneyUsd = 0;
  let oldestOpenMs: number | null = null;
  let paid = 0;
  let paidNotFulfilled = 0;
  let paidNotFulfilledMoneyUsd = 0;
  let oldestPaidNotFulfilledMs: number | null = null;
  let emailBacklog = 0;
  let oldestEmailBacklogMs: number | null = null;
  let paidIn24h = 0;
  let hasAnyPaid = false;
  let started7 = 0;
  let startedPrev7 = 0;
  let paid7 = 0;
  let paidPrev7 = 0;

  sources.aeo.forEach((row) => {
    const createdAt = parseMs(row.created_at);
    const paidAt = parseMs(row.paid_at);
    const isOpen = row.status === 'open' || row.status === 'pending';
    const isPaid = row.status === 'paid';

    if (isOpen && createdAt !== null) {
      if (createdAt <= hourStart1) openOlder1h += 1;
      if (createdAt <= nowMs - ageLimitMs(2)) {
        openStuck2h += 1;
        openStuckMoneyUsd += row.amount_usd;
      }
      if (oldestOpenMs === null || createdAt < oldestOpenMs) oldestOpenMs = createdAt;
    }

    if (isPaid) {
      hasAnyPaid = true;
      paid += 1;
      if (paidAt !== null && paidAt >= dayStart24) paidIn24h += 1;

      if (!row.fulfilled_at && paidAt !== null) {
        paidNotFulfilled += 1;
        paidNotFulfilledMoneyUsd += row.paid_amount_usd ?? row.amount_usd;
        if (oldestPaidNotFulfilledMs === null || paidAt < oldestPaidNotFulfilledMs) {
          oldestPaidNotFulfilledMs = paidAt;
        }
      }

      if (!row.email_sent_at && paidAt !== null && paidAt <= hourStart1) {
        emailBacklog += 1;
        if (oldestEmailBacklogMs === null || paidAt < oldestEmailBacklogMs) {
          oldestEmailBacklogMs = paidAt;
        }
      }
    }

    if (createdAt !== null) {
      if (createdAt >= dayStart7) started7 += 1;
      else if (createdAt >= dayStartPrev7) startedPrev7 += 1;
      if (isPaid && paidAt !== null) {
        if (paidAt >= dayStart7) paid7 += 1;
        else if (paidAt >= dayStartPrev7) paidPrev7 += 1;
      }
    }
  });

  let paymentsIn24h = 0;
  sources.payments.forEach((row) => {
    const at = parseMs(row.createdAt);
    if (at !== null && at >= dayStart24) paymentsIn24h += 1;
  });

  // Подписочные счета живут в `payment_intents`, а не в AEO-сессиях. Для
  // правила «контур молчит» важны оба контура: открытый счёт без оплаты —
  // это тот же сигнал, независимо от того, гостевой он или подписочный.
  sources.intents.forEach((row) => {
    const createdAt = parseMs(row.created_at);
    if (row.status === 'open' && createdAt !== null && createdAt <= hourStart1) {
      openOlder1h += 1;
    }
    const settledAt = parseMs(row.settled_at);
    if (settledAt !== null && settledAt >= dayStart24) paymentsIn24h += 1;
  });

  let leadsTotal30 = 0;
  let leadsWithoutEmail30 = 0;
  const bySource7: Record<string, number> = {};
  const bySourcePrev7: Record<string, number> = {};

  // Контактные формы (виджет, дизайн-лиды) email не собирают — считать их в
  // «доле без email» значит держать вечное предупреждение.
  sources.leads.forEach((row) => {
    const at = parseMs(row.created_at);
    if (at === null) return;

    if (at >= dayStart30 && !CONTACT_ONLY_LEAD_SOURCES.has(row.source)) {
      leadsTotal30 += 1;
      if (!row.email) leadsWithoutEmail30 += 1;
    }
    if (at >= dayStart7) bySource7[row.source] = (bySource7[row.source] ?? 0) + 1;
    else if (at >= dayStartPrev7) bySourcePrev7[row.source] = (bySourcePrev7[row.source] ?? 0) + 1;
  });

  let requested7 = 0;
  let requestedPrev7 = 0;
  let paidOrders7 = 0;
  let paidOrdersPrev7 = 0;
  sources.orders.forEach((row) => {
    const requestedAt = parseMs(row.requested_at);
    if (requestedAt === null) return;
    if (requestedAt >= dayStart7) requested7 += 1;
    else if (requestedAt >= dayStartPrev7) requestedPrev7 += 1;

    const paidAt = parseMs(row.paid_at);
    if (paidAt === null || (row.status !== 'paid' && row.status !== 'granted')) return;
    if (paidAt >= dayStart7) paidOrders7 += 1;
    else if (paidAt >= dayStartPrev7) paidOrdersPrev7 += 1;
  });

  let wonNotDelivered = 0;
  let wonNotDeliveredMoney = 0;
  let oldestWonMs: number | null = null;
  sources.projects.forEach((row) => {
    if (row.status !== 'won') return;
    wonNotDelivered += 1;
    wonNotDeliveredMoney += row.total_value_usd;
    const createdAt = parseMs(row.created_at);
    if (createdAt !== null && (oldestWonMs === null || createdAt < oldestWonMs)) {
      oldestWonMs = createdAt;
    }
  });

  let x402Total = 0;
  let x402Settled = 0;
  let x402Failed = 0;
  let x402Settled24h = 0;
  let x402Failed24h = 0;
  let x402LastSettledMs: number | null = null;
  let x402LastFailedMs: number | null = null;

  sources.x402.forEach((row) => {
    const at = parseMs(row.created_at);
    if (at === null) return;
    x402Total += 1;

    if (row.status === 'success') {
      x402Settled += 1;
      if (at >= dayStart24) x402Settled24h += 1;
      if (x402LastSettledMs === null || at > x402LastSettledMs) x402LastSettledMs = at;
      return;
    }

    x402Failed += 1;
    if (at >= dayStart24) x402Failed24h += 1;
    if (x402LastFailedMs === null || at > x402LastFailedMs) x402LastFailedMs = at;
  });

  return {
    nowMs,
    aeo: {
      total: sources.aeo.length,
      openOlder1h,
      openStuck2h,
      openStuckMoneyUsd: roundMoney(openStuckMoneyUsd),
      oldestOpenHours: hoursSince(nowMs, oldestOpenMs),
      paid,
      paidNotFulfilled,
      paidNotFulfilledMoneyUsd: roundMoney(paidNotFulfilledMoneyUsd),
      oldestPaidNotFulfilledHours: hoursSince(nowMs, oldestPaidNotFulfilledMs),
      emailBacklog,
      oldestEmailBacklogHours: hoursSince(nowMs, oldestEmailBacklogMs),
      paidIn24h,
      hasAnyPaid,
      started7,
      startedPrev7,
      paid7,
      paidPrev7,
    },
    payments: { in24h: paymentsIn24h },
    leads: {
      total30: leadsTotal30,
      withoutEmail30: leadsWithoutEmail30,
      bySource7,
      bySourcePrev7,
    },
    marketplace: {
      requested7,
      paid7: paidOrders7,
      requestedPrev7,
      paidPrev7: paidOrdersPrev7,
    },
    projects: {
      wonNotDelivered,
      moneyUsd: roundMoney(wonNotDeliveredMoney),
      oldestDays:
        oldestWonMs === null
          ? null
          : Math.round(((nowMs - oldestWonMs) / DAY_MS) * 10) / 10,
    },
    x402: {
      total: x402Total,
      settled: x402Settled,
      failed: x402Failed,
      settled24h: x402Settled24h,
      failed24h: x402Failed24h,
      lastSettledHours: hoursSince(nowMs, x402LastSettledMs),
      lastFailedHours: hoursSince(nowMs, x402LastFailedMs),
      hasHistory: x402Total > 0,
    },
  };
}

function severityRank(severity: InsightSeverity): number {
  if (severity === 'critical') return 2;
  if (severity === 'warning') return 1;
  return 0;
}

export function deriveFunnelInsights(facts: InsightFacts): FunnelInsight[] {
  const insights: FunnelInsight[] = [];

  if (facts.aeo.openStuck2h > 0) {
    const critical = (facts.aeo.oldestOpenHours ?? 0) > 24;
    insights.push({
      id: 'stuck-checkout',
      code: 'stuck-checkout',
      severity: critical ? 'critical' : 'warning',
      funnelId: 'aeo-audit',
      params: {
        count: facts.aeo.openStuck2h,
        oldestHours: facts.aeo.oldestOpenHours ?? 0,
      },
      moneyUsd: facts.aeo.openStuckMoneyUsd,
      actionTab: 'payments',
    });
  }

  // «Нет pending→paid за 24 часа при открытых счетах» — ровно этот случай:
  // молчит либо спрос, либо контур. Отличить помогает история оплат.
  const transitions24h = facts.aeo.paidIn24h + facts.payments.in24h;
  if (
    transitions24h === 0 &&
    facts.aeo.openOlder1h > 0 &&
    facts.aeo.hasAnyPaid
  ) {
    insights.push({
      id: 'payment-silent',
      code: 'payment-silent',
      severity: 'critical',
      funnelId: 'aeo-audit',
      params: {
        openCount: facts.aeo.openOlder1h,
        hours: 24,
      },
      moneyUsd: facts.aeo.openStuckMoneyUsd,
      actionTab: 'payments',
    });
  }

  if (facts.aeo.paidNotFulfilled > 0) {
    const critical = (facts.aeo.oldestPaidNotFulfilledHours ?? 0) >= 48;
    insights.push({
      id: 'paid-not-fulfilled',
      code: 'paid-not-fulfilled',
      severity: critical ? 'critical' : 'warning',
      funnelId: 'aeo-audit',
      params: {
        count: facts.aeo.paidNotFulfilled,
        oldestHours: facts.aeo.oldestPaidNotFulfilledHours ?? 0,
        slaHours: 48,
      },
      moneyUsd: facts.aeo.paidNotFulfilledMoneyUsd,
      actionTab: 'funnels',
    });
  }

  if (facts.aeo.emailBacklog > 0) {
    const critical = (facts.aeo.oldestEmailBacklogHours ?? 0) > 24;
    insights.push({
      id: 'email-backlog',
      code: 'email-backlog',
      severity: critical ? 'critical' : 'warning',
      funnelId: 'aeo-audit',
      params: {
        count: facts.aeo.emailBacklog,
        oldestHours: facts.aeo.oldestEmailBacklogHours ?? 0,
      },
      moneyUsd: null,
      actionTab: 'funnels',
    });
  }

  const silentSources = Object.keys(facts.leads.bySourcePrev7)
    .filter(
      (source) =>
        (facts.leads.bySourcePrev7[source] ?? 0) > 0 && (facts.leads.bySource7[source] ?? 0) === 0,
    )
    .sort();
  silentSources.slice(0, 2).forEach((source) => {
    insights.push({
      id: `lead-source-silent:${source}`,
      code: 'lead-source-silent',
      severity: 'warning',
      funnelId: null,
      params: {
        source,
        prev7: facts.leads.bySourcePrev7[source] ?? 0,
        current7: 0,
      },
      moneyUsd: null,
      actionTab: 'leads',
    });
  });

  // Конверсия падает — только когда выборка достаточная. На двух заявках
  // «падение на 50%» означает одного человека, и алерт был бы шумом.
  if (facts.aeo.startedPrev7 >= 20 && facts.aeo.started7 >= 10) {
    const current = pct(facts.aeo.paid7, facts.aeo.started7);
    const previous = pct(facts.aeo.paidPrev7, facts.aeo.startedPrev7);
    if (previous > 0 && current < previous * 0.5) {
      insights.push({
        id: 'conversion-drop:aeo',
        code: 'conversion-drop',
        severity: 'warning',
        funnelId: 'aeo-audit',
        params: {
          currentPct: current,
          previousPct: previous,
          started: facts.aeo.started7,
        },
        moneyUsd: null,
        actionTab: 'funnels',
      });
    }
  }

  if (facts.marketplace.requestedPrev7 >= 10 && facts.marketplace.requested7 >= 5) {
    const current = pct(facts.marketplace.paid7, facts.marketplace.requested7);
    const previous = pct(facts.marketplace.paidPrev7, facts.marketplace.requestedPrev7);
    if (previous > 0 && current < previous * 0.5) {
      insights.push({
        id: 'conversion-drop:marketplace',
        code: 'conversion-drop',
        severity: 'warning',
        funnelId: 'marketplace-agent',
        params: {
          currentPct: current,
          previousPct: previous,
          started: facts.marketplace.requested7,
        },
        moneyUsd: null,
        actionTab: 'funnels',
      });
    }
  }

  if (facts.leads.total30 >= 10) {
    const share = pct(facts.leads.withoutEmail30, facts.leads.total30);
    if (share > 20) {
      insights.push({
        id: 'identity-gap',
        code: 'identity-gap',
        severity: 'warning',
        funnelId: null,
        params: {
          withoutEmail: facts.leads.withoutEmail30,
          total: facts.leads.total30,
          sharePct: share,
        },
        moneyUsd: null,
        actionTab: 'leads',
      });
    }
  }

  if (facts.projects.wonNotDelivered > 0 && (facts.projects.oldestDays ?? 0) > 21) {
    insights.push({
      id: 'project-delivery-sla',
      code: 'project-delivery-sla',
      severity: 'warning',
      funnelId: 'project-impl',
      params: {
        count: facts.projects.wonNotDelivered,
        oldestDays: facts.projects.oldestDays ?? 0,
        slaDays: 21,
      },
      moneyUsd: facts.projects.moneyUsd,
      actionTab: 'projects',
    });
  }

  /*
   * B2A: отказы x402. Порог 3 — чтобы одна неудачная попытка не поднимала
   * критический сигнал: при потоке в единицы вызовов это была бы случайность,
   * а не сбой. «Нет ни одного settle за сутки при отказах» — уже сбой контура.
   */
  if (facts.x402.failed24h >= 3 && facts.x402.settled24h === 0) {
    insights.push({
      id: 'x402-settle-failing',
      code: 'x402-settle-failing',
      severity: 'critical',
      funnelId: 'x402-payments',
      params: {
        failed: facts.x402.failed24h,
        settled: facts.x402.settled24h,
      },
      moneyUsd: null,
      actionTab: 'payments',
    });
  } else if (facts.x402.failed24h >= 3) {
    insights.push({
      id: 'x402-settle-failing',
      code: 'x402-settle-failing',
      severity: 'warning',
      funnelId: 'x402-payments',
      params: {
        failed: facts.x402.failed24h,
        settled: facts.x402.settled24h,
      },
      moneyUsd: null,
      actionTab: 'payments',
    });
  }

  if (
    facts.x402.hasHistory &&
    facts.x402.failed24h > 0 &&
    (facts.x402.lastSettledHours === null || facts.x402.lastSettledHours >= 72)
  ) {
    insights.push({
      id: 'x402-silent',
      code: 'x402-silent',
      severity: 'warning',
      funnelId: 'x402-payments',
      params: {
        failed: facts.x402.failed24h,
        hours: facts.x402.lastSettledHours ?? 72,
      },
      moneyUsd: null,
      actionTab: 'payments',
    });
  }

  return insights.sort(
    (left, right) =>
      severityRank(right.severity) - severityRank(left.severity) ||
      (right.moneyUsd ?? 0) - (left.moneyUsd ?? 0) ||
      left.id.localeCompare(right.id),
  );
}
