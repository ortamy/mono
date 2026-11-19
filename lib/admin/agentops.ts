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
/** Ключ «без identity» в фильтрах и паспорте. */
export const UNKNOWN_AGENT_KEY = '__unknown__';

export interface AgentOpsAdminEventRow {
  id: string;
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
  raw_claims: Record<string, string> | null;
}

export interface AgentOpsAdminActorRow {
  id: string;
  identity_key: string;
  display_name: string;
  operator: string | null;
  framework: string | null;
  trust_tier: number;
  identity_source: string;
  first_seen_at: string;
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
  /** `agent_actor_id` или `__unknown__`: ссылка на паспорт агента. */
  agentKey: string;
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

/** Окно из запроса: только закрытый список 7/30/90, иначе 30. */
export function normalizeAdminWindow(days: number | undefined): AgentOpsAdminWindow {
  return (AGENTOPS_ADMIN_WINDOWS as readonly number[]).indexOf(days ?? 30) >= 0
    ? ((days ?? 30) as AgentOpsAdminWindow)
    : 30;
}

function eventInWindow(occurredAt: string, from: number, to: number): boolean {
  const at = Date.parse(occurredAt);
  return Number.isFinite(at) && at >= from && at < to;
}

/** Строка последних запросов из события: один маппинг для обзора, списка и CSV. */
function toRecentRow(
  event: AgentOpsAdminEventRow,
  actorById: Record<string, AgentOpsAdminActorRow>,
): AgentOpsRecentRow {
  const actor = event.agent_actor_id ? actorById[event.agent_actor_id] : null;
  return {
    id: event.id,
    agentKey: event.agent_actor_id ?? UNKNOWN_AGENT_KEY,
    occurredAt: event.occurred_at,
    route: event.route,
    method: event.method,
    statusCode: event.status_code,
    statusClass: event.status_class,
    latencyMs: event.latency_ms,
    agentName: actor ? actor.display_name || actor.identity_key : AGENTOPS_UNKNOWN_AGENT,
    tier: actor ? actor.trust_tier : 0,
    paymentStatus: event.payment_status,
    amountUsd: typeof event.amount_usd === 'number' ? roundMoney(event.amount_usd) : null,
    declineCode: event.decline_code,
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
    .map((event) => toRecentRow(event, actorById));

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
  'id, occurred_at, status_code, status_class, route, method, latency_ms, ' +
  'agent_actor_id, identity_tier, identity_source, payment_status, amount_usd, ' +
  'decline_code, raw_claims';

const ACTOR_COLUMNS =
  'id, identity_key, display_name, operator, framework, trust_tier, identity_source, first_seen_at, last_seen_at';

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

/* ------------------------------ Запросы ----------------------------------- */

export interface AgentOpsRequestFilters {
  agents: { key: string; name: string; calls: number }[];
  statusClasses: { value: string; calls: number }[];
  declineCodes: { value: string; calls: number }[];
}

export interface AgentOpsRequestQuery {
  agentKey?: string;
  statusClass?: string;
  declineCode?: string;
  route?: string;
  offset?: number;
  limit?: number;
}

export interface AgentOpsRequestPage {
  total: number;
  offset: number;
  limit: number;
  rows: AgentOpsRecentRow[];
  filters: AgentOpsRequestFilters;
}

export interface AgentOpsRequestsResponse extends AgentOpsRequestPage {
  source: 'supabase' | 'unavailable';
  windowDays: number;
  project: AgentOpsAdminProject | null;
  truncated: boolean;
}

const STATUS_CLASS_ORDER = ['2xx', '3xx', '4xx', '5xx', '1xx'];

function normalizePaging(query: AgentOpsRequestQuery): { offset: number; limit: number } {
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const limit = Math.min(50_000, Math.max(1, Math.floor(query.limit ?? 25)));
  return { offset, limit };
}

function matchesRequestQuery(event: AgentOpsAdminEventRow, query: AgentOpsRequestQuery): boolean {
  if (query.agentKey) {
    if (query.agentKey === UNKNOWN_AGENT_KEY) {
      if (event.agent_actor_id) return false;
    } else if (event.agent_actor_id !== query.agentKey) {
      return false;
    }
  }
  if (query.statusClass && event.status_class !== query.statusClass) return false;
  if (query.declineCode && event.decline_code !== query.declineCode) return false;
  if (query.route) {
    const needle = query.route.trim().toLowerCase();
    if (needle && event.route.toLowerCase().indexOf(needle) < 0) return false;
  }
  return true;
}

export interface BuildAgentOpsRequestsInput {
  events: readonly AgentOpsAdminEventRow[];
  actors: readonly AgentOpsAdminActorRow[];
  windowDays: number;
  now: Date;
  query?: AgentOpsRequestQuery;
}

/**
 * Список запросов с фильтрами. Чистая функция: фильтры считаются по всему окну
 * (фацеты), а применяются к строкам уже после — иначе выбранный фильтр
 * вычищал бы собственный список значений.
 */
export function buildAgentOpsRequests(input: BuildAgentOpsRequestsInput): AgentOpsRequestPage {
  const query = input.query ?? {};
  const windowDays = input.windowDays;
  const nowMs = input.now.getTime();
  const from = nowMs - windowDays * DAY_MS;
  const to = nowMs + 1;

  const actorById: Record<string, AgentOpsAdminActorRow> = {};
  input.actors.forEach((actor) => {
    actorById[actor.id] = actor;
  });

  const inWindow = input.events.filter((event) => eventInWindow(event.occurred_at, from, to));

  const agentCounts: Record<string, number> = {};
  const statusCounts: Record<string, number> = {};
  const declineCounts: Record<string, number> = {};

  inWindow.forEach((event) => {
    const key = event.agent_actor_id ?? UNKNOWN_AGENT_KEY;
    agentCounts[key] = (agentCounts[key] ?? 0) + 1;
    statusCounts[event.status_class] = (statusCounts[event.status_class] ?? 0) + 1;
    if (event.decline_code) {
      declineCounts[event.decline_code] = (declineCounts[event.decline_code] ?? 0) + 1;
    }
  });

  const filters: AgentOpsRequestFilters = {
    agents: Object.keys(agentCounts)
      .map((key) => {
        const actor = key === UNKNOWN_AGENT_KEY ? null : actorById[key];
        return {
          key,
          name: actor ? actor.display_name || actor.identity_key : AGENTOPS_UNKNOWN_AGENT,
          calls: agentCounts[key],
        };
      })
      .sort((left, right) => right.calls - left.calls)
      .slice(0, 20),
    statusClasses: STATUS_CLASS_ORDER.filter((value) => (statusCounts[value] ?? 0) > 0).map(
      (value) => ({ value, calls: statusCounts[value] }),
    ),
    declineCodes: Object.keys(declineCounts)
      .map((value) => ({ value, calls: declineCounts[value] }))
      .sort((left, right) => right.calls - left.calls)
      .slice(0, 20),
  };

  const matched = inWindow
    .filter((event) => matchesRequestQuery(event, query))
    .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at));

  const { offset, limit } = normalizePaging(query);

  return {
    total: matched.length,
    offset,
    limit,
    rows: matched.slice(offset, offset + limit).map((event) => toRecentRow(event, actorById)),
    filters,
  };
}

/* ------------------------------ Паспорт агента ----------------------------- */

export interface AgentOpsAgentRouteRow {
  route: string;
  method: string;
  calls: number;
  errors: number;
  p95Ms: number | null;
}

export interface AgentOpsAgentClaim {
  field: string;
  values: string[];
}

export interface AgentOpsAgentDetail {
  key: string;
  name: string;
  operator: string | null;
  framework: string | null;
  tier: number;
  identityKey: string | null;
  identitySource: string;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  calls: number;
  errors: number;
  successRatePct: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  sharePct: number;
  settledUsd: number;
  settledCalls: number;
  claims: AgentOpsAgentClaim[];
  routes: AgentOpsAgentRouteRow[];
  failures: AgentOpsFailureRow[];
  daily: AgentOpsDailyPoint[];
  recent: AgentOpsRecentRow[];
}

export interface AgentOpsAgentResponse {
  source: 'supabase' | 'unavailable';
  windowDays: number;
  project: AgentOpsAdminProject | null;
  truncated: boolean;
  detail: AgentOpsAgentDetail | null;
}

const CLAIM_FIELDS = ['id', 'name', 'operator', 'version', 'framework', 'run_id', 'signature_agent'];

export interface BuildAgentOpsAgentInput {
  events: readonly AgentOpsAdminEventRow[];
  actors: readonly AgentOpsAdminActorRow[];
  agentKey: string;
  windowDays: number;
  now: Date;
}

/**
 * Паспорт агента: доказательства identity, маршруты, ошибки, деньги.
 * `null` — такого агента нет ни среди акторов, ни среди событий окна (404).
 */
export function buildAgentOpsAgentDetail(
  input: BuildAgentOpsAgentInput,
): AgentOpsAgentDetail | null {
  const windowDays = input.windowDays;
  const nowMs = input.now.getTime();
  const from = nowMs - windowDays * DAY_MS;
  const to = nowMs + 1;

  const actorById: Record<string, AgentOpsAdminActorRow> = {};
  input.actors.forEach((actor) => {
    actorById[actor.id] = actor;
  });

  const isUnknown = input.agentKey === UNKNOWN_AGENT_KEY;
  const actor = isUnknown ? null : actorById[input.agentKey] ?? null;

  const inWindow = input.events.filter((event) => eventInWindow(event.occurred_at, from, to));
  const agentEvents = inWindow.filter((event) =>
    isUnknown ? !event.agent_actor_id : event.agent_actor_id === input.agentKey,
  );

  if (!actor && agentEvents.length === 0) return null;

  let success = 0;
  let errors = 0;
  let settledCalls = 0;
  let settledUsd = 0;
  let firstSeen: string | null = actor ? actor.first_seen_at : null;
  let lastSeen: string | null = actor ? actor.last_seen_at : null;
  let tier = actor ? actor.trust_tier : 0;
  let identitySource = actor ? actor.identity_source : 'none';

  const latencies: number[] = [];
  const routeStats: Record<
    string,
    { route: string; method: string; calls: number; errors: number; latencies: number[] }
  > = {};
  const failureStats: Record<string, { calls: number; lastSeenAt: string }> = {};
  const claims: Record<string, Record<string, true>> = {};

  const dailyKeys = lastDateKeys(input.now, windowDays);
  const dailyByKey: Record<string, AgentOpsDailyPoint> = {};
  dailyKeys.forEach((date) => {
    dailyByKey[date] = { date, calls: 0, errors: 0, settledUsd: 0 };
  });

  agentEvents.forEach((event) => {
    if (event.status_class === '2xx') success += 1;
    const isError = event.status_class === '4xx' || event.status_class === '5xx';
    if (isError) errors += 1;

    if (event.identity_tier > tier) {
      tier = event.identity_tier;
      identitySource = event.identity_source;
    }
    if (!firstSeen || event.occurred_at < firstSeen) firstSeen = event.occurred_at;
    if (!lastSeen || event.occurred_at > lastSeen) lastSeen = event.occurred_at;

    if (event.payment_status === 'settled') {
      settledCalls += 1;
      settledUsd += Math.max(0, Number(event.amount_usd) || 0);
    }

    if (typeof event.latency_ms === 'number' && Number.isFinite(event.latency_ms)) {
      latencies.push(event.latency_ms);
    }

    const routeKey = `${event.method} ${event.route}`;
    const routeStat = routeStats[routeKey] ?? {
      route: event.route,
      method: event.method,
      calls: 0,
      errors: 0,
      latencies: [],
    };
    routeStat.calls += 1;
    if (isError) routeStat.errors += 1;
    if (typeof event.latency_ms === 'number' && Number.isFinite(event.latency_ms)) {
      routeStat.latencies.push(event.latency_ms);
    }
    routeStats[routeKey] = routeStat;

    if (isError && event.decline_code) {
      const failure = failureStats[event.decline_code] ?? {
        calls: 0,
        lastSeenAt: event.occurred_at,
      };
      failure.calls += 1;
      if (event.occurred_at > failure.lastSeenAt) failure.lastSeenAt = event.occurred_at;
      failureStats[event.decline_code] = failure;
    }

    const day = dailyByKey[dateKeyOf(event.occurred_at)];
    if (day) {
      day.calls += 1;
      if (isError) day.errors += 1;
      if (event.payment_status === 'settled') {
        day.settledUsd = roundMoney(day.settledUsd + Math.max(0, Number(event.amount_usd) || 0));
      }
    }

    if (event.raw_claims) {
      CLAIM_FIELDS.forEach((field) => {
        const value = event.raw_claims ? event.raw_claims[field] : undefined;
        if (typeof value !== 'string' || !value.trim()) return;
        const bucket = claims[field] ?? {};
        bucket[value.trim()] = true;
        claims[field] = bucket;
      });
    }
  });

  const calls = agentEvents.length;

  return {
    key: input.agentKey,
    name: actor ? actor.display_name || actor.identity_key : AGENTOPS_UNKNOWN_AGENT,
    operator: actor ? actor.operator : null,
    framework: actor ? actor.framework : null,
    tier,
    identityKey: actor ? actor.identity_key : null,
    identitySource,
    firstSeenAt: firstSeen,
    lastSeenAt: lastSeen,
    calls,
    errors,
    successRatePct: calls > 0 ? roundRate((success / calls) * 100) : null,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    sharePct: inWindow.length > 0 ? roundRate((calls / inWindow.length) * 100) : 0,
    settledUsd: roundMoney(settledUsd),
    settledCalls,
    claims: CLAIM_FIELDS.filter((field) => claims[field]).map((field) => ({
      field,
      values: Object.keys(claims[field]).slice(0, 5),
    })),
    routes: Object.keys(routeStats)
      .map((key) => {
        const stat = routeStats[key];
        return {
          route: stat.route,
          method: stat.method,
          calls: stat.calls,
          errors: stat.errors,
          p95Ms: percentile(stat.latencies, 95),
        };
      })
      .sort((left, right) => right.calls - left.calls)
      .slice(0, 10),
    failures: Object.keys(failureStats)
      .map((code) => ({
        code,
        calls: failureStats[code].calls,
        sharePct: errors > 0 ? roundRate((failureStats[code].calls / errors) * 100) : 0,
        lastSeenAt: failureStats[code].lastSeenAt,
      }))
      .sort((left, right) => right.calls - left.calls)
      .slice(0, TOP_FAILURES),
    daily: dailyKeys.map((key) => dailyByKey[key] as AgentOpsDailyPoint),
    recent: agentEvents
      .slice()
      .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at))
      .slice(0, RECENT_ROWS)
      .map((event) => toRecentRow(event, actorById)),
  };
}

/* --------------------------- Загрузчики Phase 2 ---------------------------- */

interface AdminScope {
  projects: AgentOpsProject[];
  project: AgentOpsProject;
  events: AgentOpsAdminEventRow[];
  actors: AgentOpsAdminActorRow[];
  truncated: boolean;
  windowDays: AgentOpsAdminWindow;
  now: Date;
}

function pickProject(
  projects: readonly AgentOpsProject[],
  slug: string | undefined,
): AgentOpsProject | null {
  return (
    projects.find((item) => item.slug === slug) ??
    projects.find((item) => item.slug === 'mono-main') ??
    projects[0] ??
    null
  );
}

/** `null` — Supabase не настроен; пустой список проектов — не ошибка. */
async function readAdminScope(query: AgentOpsAdminQuery): Promise<AdminScope | null> {
  const client = serviceClient();
  if (!client) return null;

  const projects = await listStudioAgentOpsProjects();
  const project = pickProject(projects, query.projectSlug);
  if (!project) return null;

  const windowDays = normalizeAdminWindow(query.days);
  const now = new Date();
  const since = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
  const [{ events, truncated }, actors] = await Promise.all([
    readEvents(project.id, since),
    readActors(project.id),
  ]);

  return { projects, project, events, actors, truncated, windowDays, now };
}

export async function loadAgentOpsAdminRequests(
  query: AgentOpsAdminQuery & AgentOpsRequestQuery = {},
): Promise<AgentOpsRequestsResponse> {
  const windowDays = normalizeAdminWindow(query.days);
  const scope = await readAdminScope(query);

  if (!scope) {
    return {
      source: 'unavailable',
      windowDays,
      project: null,
      truncated: false,
      total: 0,
      offset: 0,
      limit: 25,
      rows: [],
      filters: { agents: [], statusClasses: [], declineCodes: [] },
    };
  }

  const page = buildAgentOpsRequests({
    events: scope.events,
    actors: scope.actors,
    windowDays: scope.windowDays,
    now: scope.now,
    query,
  });

  return {
    source: 'supabase',
    windowDays: scope.windowDays,
    project: projectDto(scope.project),
    truncated: scope.truncated,
    ...page,
  };
}

export async function loadAgentOpsAgentDetail(
  query: AgentOpsAdminQuery & { agentKey?: string } = {},
): Promise<AgentOpsAgentResponse> {
  const windowDays = normalizeAdminWindow(query.days);
  const scope = await readAdminScope(query);

  if (!scope) {
    return {
      source: 'unavailable',
      windowDays,
      project: null,
      truncated: false,
      detail: null,
    };
  }

  return {
    source: 'supabase',
    windowDays: scope.windowDays,
    project: projectDto(scope.project),
    truncated: scope.truncated,
    detail: buildAgentOpsAgentDetail({
      events: scope.events,
      actors: scope.actors,
      agentKey: query.agentKey ?? UNKNOWN_AGENT_KEY,
      windowDays: scope.windowDays,
      now: scope.now,
    }),
  };
}
