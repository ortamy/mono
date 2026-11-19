import { DAY_MS, lastDateKeys } from '@/lib/admin/time';
import {
  SERVICE_CHECK_TARGETS,
  listServiceChecks,
  type ServiceCheckRow,
  type ServiceCheckTarget,
} from '@/lib/admin/service-checks';
import { loadAgentOpsAdminOverview } from '@/lib/admin/agentops';
import { serviceClient } from '@/lib/store/supabase';

/**
 * Публичный Status Page AgentOps: безопасный DTO и два источника данных.
 *
 * Правила, которые нельзя нарушить:
 *   1. Наружу уходят только агрегаты. Ни `payer`, ни `tx_hash`, ни `account_id`,
 *      ни маршрутов, ни IP — проверяется тестом на отсутствие ключей.
 *   2. Uptime — из независимых проб (`service_checks`), а не из платежей:
 *      успешный платёж — спрос, а не аптайм.
 *   3. Нет проб — `unknown`, а не «100%»: пустой знаменатель не измерение.
 *   4. Demo-режим детерминирован (seeded): страница-витрина не должна мигать
 *      разными цифрами на каждом рендере.
 */

export const STATUS_SLUGS = ['mono', 'demo'] as const;
export type StatusSlug = (typeof STATUS_SLUGS)[number];

export type StatusLevel =
  | 'operational'
  | 'degraded'
  | 'partial_outage'
  | 'major_outage'
  | 'unknown';

export interface StatusComponent {
  key: string;
  name: string;
  level: StatusLevel;
  uptimePct: number | null;
  lastCheckedAt: string | null;
}

export interface StatusIncident {
  id: string;
  title: string;
  impact: 'minor' | 'major' | 'critical';
  status: 'investigating' | 'resolved';
  startedAt: string;
  resolvedAt: string | null;
  summary: string;
}

export interface StatusSeries {
  days: string[];
  calls: number[];
  errors: number[];
  paymentsUsd: number[];
}

export interface AgentOpsStatusDto {
  slug: string;
  title: string;
  description: string;
  demo: boolean;
  generatedAt: string;
  overall: StatusLevel;
  components: StatusComponent[];
  series: StatusSeries;
  incidents: StatusIncident[];
  summary: {
    calls90d: number;
    successRatePct: number | null;
    p95Ms: number | null;
    settledUsd90d: number;
    uniqueAgents: number;
    identityCoveragePct: number | null;
  };
  meta: {
    windowDays: 90;
    source: 'probes' | 'events' | 'mixed' | 'demo';
    freshness: string | null;
  };
}

/** Порог статуса по uptime. Возвращает `unknown`, если измерений не было. */
export function levelForUptime(uptimePct: number | null): StatusLevel {
  if (uptimePct === null || !Number.isFinite(uptimePct)) return 'unknown';
  if (uptimePct >= 99.5) return 'operational';
  if (uptimePct >= 99) return 'degraded';
  if (uptimePct >= 95) return 'partial_outage';
  return 'major_outage';
}

const LEVEL_SEVERITY: Record<StatusLevel, number> = {
  operational: 0,
  unknown: 1,
  degraded: 2,
  partial_outage: 3,
  major_outage: 4,
};

/** Общий статус — худший известный компонент; `unknown` не перебивает отказ. */
export function worstLevel(levels: readonly StatusLevel[]): StatusLevel {
  let worst: StatusLevel = 'operational';
  levels.forEach((level) => {
    if (LEVEL_SEVERITY[level] > LEVEL_SEVERITY[worst]) worst = level;
  });
  return levels.length === 0 ? 'unknown' : worst;
}

const COMPONENT_NAMES: Record<ServiceCheckTarget, string> = {
  paid_api: 'API',
  health: 'Health',
  openapi: 'OpenAPI',
  '402index_file': 'x402 discovery',
};

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function componentFromChecks(
  target: ServiceCheckTarget,
  checks: readonly ServiceCheckRow[],
): StatusComponent {
  const rows = checks.filter((row) => row.target === target);
  const last = rows
    .slice()
    .sort((left, right) => right.checked_at.localeCompare(left.checked_at))[0];
  const ok = rows.filter((row) => row.ok).length;
  const uptimePct = rows.length > 0 ? roundPct((ok / rows.length) * 100) : null;

  return {
    key: target,
    name: COMPONENT_NAMES[target],
    level: levelForUptime(uptimePct),
    uptimePct,
    lastCheckedAt: last?.checked_at ?? null,
  };
}

export interface LiveStatusInput {
  checks: readonly ServiceCheckRow[] | null;
  overview: Awaited<ReturnType<typeof loadAgentOpsAdminOverview>> | null;
  now: Date;
}

/** Сборка публичного DTO из проб и агрегатов. Чистая функция. */
export function buildLiveAgentOpsStatus(input: LiveStatusInput): AgentOpsStatusDto {
  const checks = input.checks ?? [];
  const overview = input.overview;
  const components = SERVICE_CHECK_TARGETS.map((target) => componentFromChecks(target, checks));
  const known = components.filter((component) => component.level !== 'unknown');

  const generatedAt = input.now.toISOString();
  const freshness =
    components
      .map((component) => component.lastCheckedAt)
      .filter((value): value is string => typeof value === 'string')
      .sort()
      .pop() ?? overview?.generatedAt ?? null;

  const daily = overview?.daily ?? [];
  const series: StatusSeries = {
    days: daily.map((point) => point.date),
    calls: daily.map((point) => point.calls),
    errors: daily.map((point) => point.errors),
    paymentsUsd: daily.map((point) => point.settledUsd),
  };

  return {
    slug: 'mono',
    title: 'mono. AgentOps',
    description:
      'Доступность API, задержки и агентские платежи. Агрегаты без персональных данных и кошельков.',
    demo: false,
    generatedAt,
    overall: known.length === 0 ? 'unknown' : worstLevel(known.map((component) => component.level)),
    components,
    series,
    incidents: [],
    summary: {
      calls90d: overview?.totals.calls ?? 0,
      successRatePct: overview?.totals.successRatePct ?? null,
      p95Ms: overview?.totals.p95Ms ?? null,
      settledUsd90d: overview?.totals.settledUsd ?? 0,
      uniqueAgents: overview?.totals.uniqueAgents ?? 0,
      identityCoveragePct: overview?.totals.identityCoveragePct ?? null,
    },
    meta: {
      windowDays: 90,
      source: checks.length > 0 && overview ? 'mixed' : checks.length > 0 ? 'probes' : 'events',
      freshness,
    },
  };
}

/* --------------------------------- Demo ----------------------------------- */

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Детерминированная витрина: меняются только даты (они зависят от `now`),
 * числа — от seed. Один и тот же день даёт один и тот же график.
 */
export function buildDemoAgentOpsStatus(now: Date): AgentOpsStatusDto {
  const random = seeded(20261119);
  const days = lastDateKeys(now, 90);
  const calls: number[] = [];
  const errors: number[] = [];
  const paymentsUsd: number[] = [];

  days.forEach((_, index) => {
    const weekday = new Date(`${days[index]}T12:00:00`).getDay();
    const weekendDip = weekday === 0 || weekday === 6 ? 0.72 : 1;
    const trend = 1 + index / 400;
    const base = Math.round(900 * weekendDip * trend * (0.85 + random() * 0.3));
    const failed = Math.round(base * (0.008 + random() * 0.03));
    const settled = Math.round(base * (0.38 + random() * 0.12));
    calls.push(base);
    errors.push(failed);
    paymentsUsd.push(settled);
  });

  const totalCalls = calls.reduce((sum, value) => sum + value, 0);
  const totalErrors = errors.reduce((sum, value) => sum + value, 0);
  const totalPayments = paymentsUsd.reduce((sum, value) => sum + value, 0);
  const incidentStart = new Date(now.getTime() - 12 * DAY_MS);
  const incidentEnd = new Date(incidentStart.getTime() + 47 * 60 * 1000);

  return {
    slug: 'demo',
    title: 'Acme API · Status',
    description:
      'Demo: так выглядит публичная страница статуса AgentOps у клиента. Данные синтетические.',
    demo: true,
    generatedAt: now.toISOString(),
    overall: 'operational',
    components: [
      { key: 'api', name: 'API', level: 'operational', uptimePct: 99.97, lastCheckedAt: now.toISOString() },
      { key: 'payments', name: 'Agent payments', level: 'operational', uptimePct: 99.94, lastCheckedAt: now.toISOString() },
      { key: 'discovery', name: 'x402 discovery', level: 'operational', uptimePct: 100, lastCheckedAt: now.toISOString() },
      { key: 'dashboard', name: 'Dashboard', level: 'operational', uptimePct: 99.99, lastCheckedAt: now.toISOString() },
    ],
    series: { days, calls, errors, paymentsUsd },
    incidents: [
      {
        id: 'demo-incident-1',
        title: 'Задержки в расчетах агентских платежей',
        impact: 'minor',
        status: 'resolved',
        startedAt: incidentStart.toISOString(),
        resolvedAt: incidentEnd.toISOString(),
        summary:
          'Часть settle-подтверждений пришла с задержкой до 40 минут. Деньги не потеряны, статус уточнён вручную.',
      },
    ],
    summary: {
      calls90d: totalCalls,
      successRatePct: roundPct(((totalCalls - totalErrors) / totalCalls) * 100),
      p95Ms: 240,
      settledUsd90d: totalPayments,
      uniqueAgents: 7,
      identityCoveragePct: 78.4,
    },
    meta: { windowDays: 90, source: 'demo', freshness: now.toISOString() },
  };
}

/* -------------------------------- Загрузка -------------------------------- */

export async function loadAgentOpsStatus(slug: string): Promise<AgentOpsStatusDto | null> {
  const now = new Date();

  if (slug === 'demo') return buildDemoAgentOpsStatus(now);
  if (slug !== 'mono') return null;

  const client = serviceClient();
  if (!client) {
    // Без БД честно показываем unknown, а не выдуманный аптайм.
    return buildLiveAgentOpsStatus({ checks: null, overview: null, now });
  }

  const [overview, checks] = await Promise.all([
    loadAgentOpsAdminOverview({ days: 90, projectSlug: 'mono-main' }),
    listServiceChecks({ days: 90, limit: 5000 }),
  ]);

  return buildLiveAgentOpsStatus({ checks, overview, now });
}
