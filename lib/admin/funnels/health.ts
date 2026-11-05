import type { FunnelHealthCheck, FunnelSources, HealthStatus } from './types';

/**
 * Health-полоса воронки.
 *
 * Здесь принципиально нет сетевых пингов: дашборд не должен сам создавать
 * нагрузку на BlockBee или Resend, а «провайдер жив» без heartbeat всё равно
 * не проверить. Поэтому статус выводится из фактов: возраст открытых счетов,
 * последний платёж, долг писем, ошибки отправки и `warnings` загрузчика.
 *
 * Если данных нет — статус `unknown`, а не `ok`. Зелёный цвет без наблюдения
 * хуже серого: он создаёт ложное чувство, что контур проверен.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Через сколько часов после последней оплаты молчание провайдера — сигнал. */
const PAYMENT_SILENCE_HOURS = 72;

export interface HealthFacts {
  nowMs: number;
  storage: 'supabase' | 'file';
  warnings: string[];
  emailConfigured: boolean;
  blockbeeConfigured: boolean;
  aeo: {
    total: number;
    openStuck2h: number;
    hasAnyPaid: boolean;
    lastPaidAtMs: number | null;
    emailBacklog: number;
    oldestEmailBacklogHours: number | null;
    emailErrors: number;
    lastEmailSentAtMs: number | null;
  };
}

function parseMs(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hoursSince(nowMs: number, atMs: number | null): number {
  if (atMs === null) return 0;
  return Math.round(((nowMs - atMs) / HOUR_MS) * 10) / 10;
}

function check(
  id: FunnelHealthCheck['id'],
  status: HealthStatus,
  reason: string,
  params: Record<string, string | number> = {},
): FunnelHealthCheck {
  return { id, status, reason, params };
}

export function buildHealthFacts(sources: FunnelSources, nowMs: number): HealthFacts {
  let openStuck2h = 0;
  let hasAnyPaid = false;
  let lastPaidAtMs: number | null = null;
  let emailBacklog = 0;
  let oldestEmailBacklogMs: number | null = null;
  let emailErrors = 0;
  let lastEmailSentAtMs: number | null = null;

  sources.aeo.forEach((row) => {
    const createdAt = parseMs(row.created_at);
    const paidAt = parseMs(row.paid_at);
    const sentAt = parseMs(row.email_sent_at);

    if ((row.status === 'open' || row.status === 'pending') && createdAt !== null) {
      if (createdAt <= nowMs - 2 * HOUR_MS) openStuck2h += 1;
    }

    if (row.status === 'paid') {
      hasAnyPaid = true;
      if (paidAt !== null && (lastPaidAtMs === null || paidAt > lastPaidAtMs)) {
        lastPaidAtMs = paidAt;
      }
      if (!row.email_sent_at && paidAt !== null && paidAt <= nowMs - HOUR_MS) {
        emailBacklog += 1;
        if (oldestEmailBacklogMs === null || paidAt < oldestEmailBacklogMs) {
          oldestEmailBacklogMs = paidAt;
        }
      }
      if (!row.email_sent_at && row.email_attempts > 0) emailErrors += 1;
    }

    if (sentAt !== null && (lastEmailSentAtMs === null || sentAt > lastEmailSentAtMs)) {
      lastEmailSentAtMs = sentAt;
    }
  });

  return {
    nowMs,
    storage: sources.storage,
    warnings: sources.warnings,
    emailConfigured: sources.emailConfigured,
    blockbeeConfigured: sources.blockbeeConfigured,
    aeo: {
      total: sources.aeo.length,
      openStuck2h,
      hasAnyPaid,
      lastPaidAtMs,
      emailBacklog,
      oldestEmailBacklogHours:
        oldestEmailBacklogMs === null ? null : hoursSince(nowMs, oldestEmailBacklogMs),
      emailErrors,
      lastEmailSentAtMs,
    },
  };
}

export function computeFunnelHealth(facts: HealthFacts): FunnelHealthCheck[] {
  const db: FunnelHealthCheck =
    facts.storage === 'file'
      ? check('supabase', 'warn', 'file-mode')
      : facts.warnings.length > 0
        ? check('supabase', 'warn', 'read-warnings', { count: facts.warnings.length })
        : check('supabase', 'ok', 'ok');

  let blockbee: FunnelHealthCheck;
  if (!facts.blockbeeConfigured) {
    blockbee = check('blockbee', 'down', 'not-configured');
  } else if (facts.aeo.total === 0) {
    blockbee = check('blockbee', 'unknown', 'no-sessions');
  } else if (!facts.aeo.hasAnyPaid || facts.aeo.lastPaidAtMs === null) {
    // Оплат не было ни разу: это не «контур сломан», а «истории нет».
    blockbee = check('blockbee', 'unknown', 'no-paid-history');
  } else {
    const silenceHours = hoursSince(facts.nowMs, facts.aeo.lastPaidAtMs);
    if (silenceHours > PAYMENT_SILENCE_HOURS && facts.aeo.openStuck2h > 0) {
      blockbee = check('blockbee', 'warn', 'stale-payments', {
        hours: silenceHours,
        openCount: facts.aeo.openStuck2h,
      });
    } else if (facts.aeo.openStuck2h > 0) {
      blockbee = check('blockbee', 'warn', 'open-sessions', {
        count: facts.aeo.openStuck2h,
      });
    } else {
      blockbee = check('blockbee', 'ok', 'ok');
    }
  }

  let resend: FunnelHealthCheck;
  if (!facts.emailConfigured) {
    resend = check('resend', 'down', 'not-configured');
  } else if (facts.aeo.total === 0) {
    resend = check('resend', 'unknown', 'no-sessions');
  } else if (facts.aeo.emailBacklog > 0 && facts.aeo.emailErrors > 0) {
    resend = check('resend', 'down', 'backlog-and-errors', {
      count: facts.aeo.emailBacklog,
      errors: facts.aeo.emailErrors,
    });
  } else if (facts.aeo.emailBacklog > 0) {
    resend = check('resend', 'warn', 'backlog', {
      count: facts.aeo.emailBacklog,
      oldestHours: facts.aeo.oldestEmailBacklogHours ?? 0,
    });
  } else if (facts.aeo.emailErrors > 0) {
    resend = check('resend', 'warn', 'send-errors', { errors: facts.aeo.emailErrors });
  } else if (facts.aeo.lastEmailSentAtMs === null && facts.aeo.hasAnyPaid) {
    resend = check('resend', 'warn', 'no-sends');
  } else {
    resend = check('resend', 'ok', 'ok');
  }

  let emailCron: FunnelHealthCheck;
  if (!facts.emailConfigured) {
    emailCron = check('cron-email', 'unknown', 'not-configured');
  } else if (facts.aeo.total === 0) {
    emailCron = check('cron-email', 'unknown', 'no-sessions');
  } else if (facts.aeo.emailBacklog > 0) {
    // Свип идёт каждые 5 минут: если долг висит дольше часа, он не справляется.
    emailCron = check('cron-email', 'warn', 'backlog-not-drained', {
      count: facts.aeo.emailBacklog,
      oldestHours: facts.aeo.oldestEmailBacklogHours ?? 0,
    });
  } else {
    emailCron = check('cron-email', 'ok', 'ok', {
      lastSentHours:
        facts.aeo.lastEmailSentAtMs === null
          ? 0
          : Math.max(0, Math.round(((facts.nowMs - facts.aeo.lastEmailSentAtMs) / DAY_MS) * 10) / 10),
    });
  }

  return [blockbee, resend, emailCron, db];
}
