import { serviceClient } from '@/lib/store/supabase';
import { AgentOpsStoreError, listStudioAgentOpsProjects } from '@/lib/agentops/store';
import type { AgentOpsProject } from '@/lib/agentops/types';
import { DAY_MS, dateKeyOf, lastDateKeys } from './time';

/**
 * Дашборд AgentOps для админки: чтение `agentops_events` и агрегаты.
 *
 * Правила:
 *   1. Агрегаты — чистая функция (`buildAgentOpsAdminOverview`): её проверяет
 *      тест без Supabase, а роут только подставляет строки.
 *   2. Источник правды по деньгам — `payment_status = 'settled'`; у `failed`
 *      сумма может быть объявленной ценой, поэтому выручку по ним не считаем.
 *   3. Пустая таблица и отсутствующая таблица — разные состояния: второе даёт
 *      `AgentOpsStoreError('MISSING_TABLE')` и 503 с номером миграции.
 *   4. Окно — календарные дни Тбилиси (как остальные метрики админки).
 */

export const AGENTOPS_ADMIN_WINDOWS = [7, 30, 90] as const;
export type AgentOpsAdminWindow = (typeof AGENTOPS_ADMIN_WINDOWS)[number];

/** Потолок строк за окно: при объёме выше панель честно помечает `truncated`. */
const MAX_EVENTS = 20_000;
const PAGE_SIZE = 1_000;
const MAX_ACTORS = 5_000;
const TOP_AGENTS = 5;
const TOP_FAILURES = 8;
const RECENT_ROWS = 12;

export const AGENTOPS_UNKNOWN_AGENT = 'Unknown agent';

export interface AgentOpsAdminEventRow {
  occurred_at: string;
  status_code: number;
  status_class: string;
  route: string;
  method: string;
  latency_ms: number | null;
  agent_actor_id: string | null;
  identity_tier: number;
  identity_source: string;
  payment_status: string;
  amount_usd: number | null;
  decline_code: string | null;
}

export interface AgentOpsAdminActorRow {
  id: string;
  identity_key: string;
  display_name: string;
  operator: string | null;
  framework: string | null;
  trust_tier: number;
  identity_source: string;
  last_seen_at: string;
}

export interface AgentOpsAdminProject {
  id: string;
  slug: string;
  name: string;
  environment: string;
}

export interface AgentOpsDailyPoint {
  date: string;
  calls: number;
  errors: number;
  settledUsd: number;
}

export interface AgentOpsTopAgent {
  key: string;
  name: string;
  operator: string | null;
  /** 0 — нет identity, 1 — claim, 2+ — проверено. */
  tier: number;
  calls: number;
  sharePct: number;
  errors: number;
  p95Ms: number | null;
  settledUsd: number;
  lastSeenAt: string | null;
}

export interface AgentOpsFailureRow {
  code: string;
  calls: number;
  /** Доля от всех ошибок окна, а не от всех вызовов. */
  sharePct: number;
  lastSeenAt: string;
}

export interface AgentOpsRecentRow {
  id: string;
  occurredAt: string;
  route: string;
  method: string;
  statusCode: number;
  statusClass: string;
  latencyMs: number | null;
  agentName: string;
  tier: number;
  paymentStatus: string;
  amountUsd: number | null;
  declineCode: string | null;
}

export interface AgentOpsAdminTotals {
  calls: number;
  success: number;
  errors: number;
  successRatePct: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  uniqueAgents: number;
  unknownCalls: number;
  identityCoveragePct: number | null;
  verifiedCoveragePct: number | null;
  settledCalls: number;
  settledUsd: number;
  requiredCalls: number;
  failedCalls: number;
}

export interface AgentOpsAdminOverview {
  source: 'supabase' | 'unavailable';
  windowDays: number;
  generatedAt: string;
  project: AgentOpsAdminProject | null;
  projects: AgentOpsAdminProject[];
  truncated: boolean;
  totals: AgentOpsAdminTotals;
  daily: AgentOpsDailyPoint[];
  topAgents: AgentOpsTopAgent[];
  failures: AgentOpsFailureRow[];
  recent: AgentOpsRecentRow[];
}

export interface BuildAgentOpsInput {
  events: readonly AgentOpsAdminEventRow[];
  actors: readonly AgentOpsAdminActorRow[];
  projects: readonly AgentOpsProject[];
  project: AgentOpsProject | null;
  windowDays: number;
  now: Date;
  truncated: boolean;
  source?: 'supabase' | 'unavailable';
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundRate(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Перцентиль по значениям; `null` — данных нет (а не «0 ms»). */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] as number);
}

function projectDto(project: AgentOpsProject): AgentOpsAdminProject {
  return {
    id: project.id,
    slug: project.slug,
    name: project.name,
    environment: project.environment,
  };
}

function emptyTotals(): AgentOpsAdminTotals {
  return {
    calls: 0,
    success: 0,
    errors: 0,
    successRatePct: null,
    p50Ms: null,
    p95Ms: null,
    uniqueAgents: 0,
    unknownCalls: 0,
    identityCoveragePct: null,
    verifiedCoveragePct: null,
    settledCalls: 0,
    settledUsd: 0,
    requiredCalls: 0,
    failedCalls: 0,
  };
}

/**
 * Чистый агрегат. Вход — уже прочитанные строки, выход — DTO панели.
 * Никакой сети: поэтому тест проверяет цифры без Supabase.
 */
export function buildAgentOpsAdminOverview(input: BuildAgentOpsInput): AgentOpsAdminOverview {
  const now = input.now;
  const windowDays = input.windowDays;
  const nowMs = now.getTime();
  const to = nowMs + 1;
  const from = nowMs - windowDays * DAY_MS;

  const actorById: Record<string, AgentOpsAdminActorRow> = {};
  input.actors.forEach((actor) => {
    actorById[actor.id] = actor;
  });

  const keys = lastDateKeys(now, windowDays);
  const dailyByKey: Record<string, AgentOpsDailyPoint> = {};
  keys.forEach((date) => {
    dailyByKey[date] = { date, calls: 0, errors: 0, settledUsd: 0 };
  });

  let success = 0;
  let errors = 0;
  let calls = 0;
  let unknownCalls = 0;
  let identityCalls = 0;
  let verifiedCalls = 0;
  let settledCalls = 0;
  let settledUsd = 0;
  let requiredCalls = 0;
  let failedCalls = 0;

  const latencies: number[] = [];
  const agentStats: Record<
    string,
    { calls: number; errors: number; settledUsd: number; latencies: number[]; lastSeenAt: string | null }
  > = {};
  const failureStats: Record<string, { calls: number; lastSeenAt: string }> = {};

  for (let index = 0; index < input.events.length; index += 1) {
    const event = input.events[index];
    const at = Date.parse(event.occurred_at);
    if (!Number.isFinite(at) || at < from || at >= to) continue;

    const isError = event.status_class === '4xx' || event.status_class === '5xx';
    const isSuccess = event.status_class === '2xx';

    calls += 1;
    if (isSuccess) success += 1;
    if (isError) errors += 1;

    if (event.identity_tier >= 1) identityCalls += 1;
    else if (!event.agent_actor_id) unknownCalls += 1;
    if (event.identity_tier >= 2) verifiedCalls += 1;

    if (event.payment_status === 'settled') {
      settledCalls += 1;
      settledUsd += Math.max(0, Number(event.amount_usd) || 0);
    } else if (event.payment_status === 'required') {
      requiredCalls += 1;
    } else if (event.payment_status === 'failed') {
      failedCalls += 1;
    }

    if (typeof event.latency_ms === 'number' && Number.isFinite(event.latency_ms)) {
      latencies.push(event.latency_ms);
    }

    const key = event.agent_actor_id ?? '__unknown__';
    const stats = agentStats[key] ?? {
      calls: 0,
      errors: 0,
      settledUsd: 0,
      latencies: [],
      lastSeenAt: null,
    };
    stats.calls += 1;
    if (isError) stats.errors += 1;
    if (event.payment_status === 'settled') {
      stats.settledUsd += Math.max(0, Number(event.amount_usd) || 0);
    }
    if (typeof event.latency_ms === 'number' && Number.isFinite(event.latency_ms)) {
      stats.latencies.push(event.latency_ms);
    }
    if (!stats.lastSeenAt || event.occurred_at > stats.lastSeenAt) {
      stats.lastSeenAt = event.occurred_at;
    }
    agentStats[key] = stats;

    const dayKey = dateKeyOf(event.occurred_at);
    const day = dailyByKey[dayKey];
    if (day) {
      day.calls += 1;
      if (isError) day.errors += 1;
      if (event.payment_status === 'settled') {
        day.settledUsd = roundMoney(day.settledUsd + Math.max(0, Number(event.amount_usd) || 0));
      }
    }

    if (isError && event.decline_code) {
      const failure = failureStats[event.decline_code] ?? {
        calls: 0,
        lastSeenAt: event.occurred_at,
      };
      failure.calls += 1;
      if (event.occurred_at > failure.lastSeenAt) failure.lastSeenAt = event.occurred_at;
      failureStats[event.decline_code] = failure;
    }
  }

  const agentKeys = Object.keys(agentStats);
  const topAgents: AgentOpsTopAgent[] = agentKeys
    .map((key) => {
      const stats = agentStats[key];
      const actor = key === '__unknown__' ? null : actorById[key];
      return {
        key,
        name: actor ? actor.display_name || actor.identity_key : AGENTOPS_UNKNOWN_AGENT,
        operator: actor ? actor.operator : null,
        tier: actor ? actor.trust_tier : 0,
        calls: stats.calls,
        sharePct: calls > 0 ? roundRate((stats.calls / calls) * 100) : 0,
        errors: stats.errors,
        p95Ms: percentile(stats.latencies, 95),
        settledUsd: roundMoney(stats.settledUsd),
        lastSeenAt: stats.lastSeenAt,
      };
    })
    .sort((left, right) => right.calls - left.calls || right.settledUsd - left.settledUsd)
    .slice(0, TOP_AGENTS);

  const failures: AgentOpsFailureRow[] = Object.keys(failureStats)
    .map((code) => ({
      code,
      calls: failureStats[code].calls,
      sharePct: errors > 0 ? roundRate((failureStats[code].calls / errors) * 100) : 0,
      lastSeenAt: failureStats[code].lastSeenAt,
    }))
    .sort((left, right) => right.calls - left.calls)
    .slice(0, TOP_FAILURES);

  const recent: AgentOpsRecentRow[] = input.events
    .filter((event) => {
      const at = Date.parse(event.occurred_at);
      return Number.isFinite(at) && at >= from && at < to;
    })
    .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at))
    .slice(0, RECENT_ROWS)
    .map((event, index) => {
      const actor = event.agent_actor_id ? actorById[event.agent_actor_id] : null;
      return {
        id: `${event.occurred_at}-${event.route}-${index}`,
        occurredAt: event.occurred_at,
        route: event.route,
        method: event.method,
        statusCode: event.status_code,
        statusClass: event.status_class,
        latencyMs: event.latency_ms,
        agentName: actor ? actor.display_name || actor.identity_key : AGENTOPS_UNKNOWN_AGENT,
        tier: actor ? actor.trust_tier : 0,
        paymentStatus: event.payment_status,
        amountUsd:
          typeof event.amount_usd === 'number' ? roundMoney(event.amount_usd) : null,
        declineCode: event.decline_code,
      };
    });

  return {
    source: input.source ?? 'supabase',
    windowDays,
    generatedAt: now.toISOString(),
    project: input.project ? projectDto(input.project) : null,
    projects: input.projects.map(projectDto),
    truncated: input.truncated,
    totals: {
      calls,
      success,
      errors,
      successRatePct: calls > 0 ? roundRate((success / calls) * 100) : null,
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95),
      uniqueAgents: agentKeys.filter((key) => key !== '__unknown__').length,
      unknownCalls,
      identityCoveragePct: calls > 0 ? roundRate((identityCalls / calls) * 100) : null,
      verifiedCoveragePct: calls > 0 ? roundRate((verifiedCalls / calls) * 100) : null,
      settledCalls,
      settledUsd: roundMoney(settledUsd),
      requiredCalls,
      failedCalls,
    },
    daily: keys.map((key) => dailyByKey[key] as AgentOpsDailyPoint),
    topAgents,
    failures,
    recent,
  };
}

/** Пустой ответ: «нет данных» без нулей, которые выглядят как измерение. */
function emptyOverview(
  windowDays: number,
  now: Date,
  source: 'supabase' | 'unavailable',
  projects: readonly AgentOpsProject[] = [],
  project: AgentOpsProject | null = null,
): AgentOpsAdminOverview {
  return {
    source,
    windowDays,
    generatedAt: now.toISOString(),
    project: project ? projectDto(project) : null,
    projects: projects.map(projectDto),
    truncated: false,
    totals: emptyTotals(),
    daily: lastDateKeys(now, windowDays).map((date) => ({
      date,
      calls: 0,
      errors: 0,
      settledUsd: 0,
    })),
    topAgents: [],
    failures: [],
    recent: [],
  };
}

const MISSING_TABLE_RE = /does not exist|schema cache|Could not find the table|42P01/i;

const EVENT_COLUMNS =
  'occurred_at, status_code, status_class, route, method, latency_ms, ' +
  'agent_actor_id, identity_tier, identity_source, payment_status, amount_usd, decline_code';

const ACTOR_COLUMNS =
  'id, identity_key, display_name, operator, framework, trust_tier, identity_source, last_seen_at';

function isMissingTable(error: { code?: string | null; message: string }): boolean {
  return error.code === '42P01' || MISSING_TABLE_RE.test(error.message);
}

async function readEvents(
  projectId: string,
  since: string,
): Promise<{ events: AgentOpsAdminEventRow[]; truncated: boolean }> {
  const client = serviceClient();
  if (!client) throw new AgentOpsStoreError('Supabase не настроен', 'READ_FAILED');

  const events: AgentOpsAdminEventRow[] = [];
  let offset = 0;

  while (events.length < MAX_EVENTS) {
    const { data, error } = await client
      .from('agentops_events')
      .select(EVENT_COLUMNS)
      .eq('project_id', projectId)
      .gte('occurred_at', since)
      .order('occurred_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      if (isMissingTable(error)) {
        throw new AgentOpsStoreError(
          'AgentOps хранилище не инициализировано: примените миграцию 130_agentops_foundation.sql',
          'MISSING_TABLE',
        );
      }
      throw new AgentOpsStoreError('Не удалось прочитать события AgentOps', 'READ_FAILED');
    }

    const page = (data ?? []) as unknown as AgentOpsAdminEventRow[];
    events.push(...page);
    if (page.length < PAGE_SIZE) return { events, truncated: false };
    offset += PAGE_SIZE;
  }

  return { events, truncated: true };
}

async function readActors(projectId: string): Promise<AgentOpsAdminActorRow[]> {
  const client = serviceClient();
  if (!client) return [];

  const { data, error } = await client
    .from('agentops_agent_actors')
    .select(ACTOR_COLUMNS)
    .eq('project_id', projectId)
    .order('last_seen_at', { ascending: false })
    .limit(MAX_ACTORS);

  if (error) {
    if (isMissingTable(error)) return [];
    throw new AgentOpsStoreError('Не удалось прочитать агентов AgentOps', 'READ_FAILED');
  }

  return (data ?? []) as unknown as AgentOpsAdminActorRow[];
}

export interface AgentOpsAdminQuery {
  days?: number;
  /** Слаг проекта; неизвестный — молча берём mono-main/первый студийный. */
  projectSlug?: string;
}

/**
 * Данные панели. `source: 'unavailable'` — Supabase не настроен, а не ошибка:
 * статическая сборка не должна показывать красный алерт.
 */
export async function loadAgentOpsAdminOverview(
  query: AgentOpsAdminQuery = {},
): Promise<AgentOpsAdminOverview> {
  const now = new Date();
  const windowDays = AGENTOPS_ADMIN_WINDOWS.indexOf(
    (query.days ?? 30) as AgentOpsAdminWindow,
  ) >= 0
    ? (query.days as AgentOpsAdminWindow)
    : 30;

  const client = serviceClient();
  if (!client) return emptyOverview(windowDays, now, 'unavailable');

  const projects = await listStudioAgentOpsProjects();

  if (projects.length === 0) {
    return emptyOverview(windowDays, now, 'supabase');
  }

  const project =
    projects.find((item) => item.slug === query.projectSlug) ??
    projects.find((item) => item.slug === 'mono-main') ??
    projects[0];

  const since = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
  const [{ events, truncated }, actors] = await Promise.all([
    readEvents(project.id, since),
    readActors(project.id),
  ]);

  return buildAgentOpsAdminOverview({
    events,
    actors,
    projects,
    project,
    windowDays,
    now,
    truncated,
  });
}
