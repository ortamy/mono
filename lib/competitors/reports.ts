/**
 * Хранилище конкурентной разведки (`competitors` + `competitor_reports`, 114).
 *
 * Почему отдельная таблица прогонов, а не JSONB в досье: прогон живёт своим
 * жизненным циклом pending → running → completed | failed, у него своя история,
 * свой FinOps и свои индексы. Досье (имя, теги, заметки) не перезаписывается
 * анализом.
 *
 * Почему нет файлового fallback, как у AEO-отчётов: это админ-инструмент с
 * поллингом статуса из отдельного HTTP-запроса. Файл в `data/` не переживает
 * второй инстанс, а «строка есть в одном хранилище и нет в другом» — ровно тот
 * баг, который потом ищут по логам. Нет Supabase — честный 503 с подсказкой
 * про миграцию 114.
 *
 * Захват зависших прогонов — та же механика, что в 101: `attempts` +
 * `started_at` + backoff, атомарный UPDATE с проверкой версии строки. Redis в
 * инфраструктуре нет, единственный арбитр — Postgres.
 */

import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import {
  COMPETITOR_INITIAL_PROGRESS,
  COMPETITOR_PROMPT_VERSION,
  COMPETITOR_REPORT_VERSION,
  COMPETITORS_MAX,
  CompetitorRunError,
  type Competitor,
  type CompetitorCard,
  type CompetitorDetail,
  type CompetitorErrorCode,
  type CompetitorFacts,
  type CompetitorFinops,
  type CompetitorLifecycleStatus,
  type CompetitorProgress,
  type CompetitorReport,
  type CompetitorRun,
  type CompetitorRunStatus,
  type CompetitorRunSummary,
} from './types';

const COMPETITORS_TABLE = 'competitors';
const RUNS_TABLE = 'competitor_reports';

/** Из-за `after()` прогон стартует сразу; двух попыток хватает до «нужен человек». */
export const COMPETITOR_RUN_MAX_ATTEMPTS = 2;

/** `running` дольше этого — брошенный воркер: строку можно перехватить поллингом. */
export const COMPETITOR_RUNNING_STALE_MS = 10 * 60_000;

/** База backoff перед перехватом неудачной попытки: 30 с, потолок 5 мин. */
const RETRY_BACKOFF_BASE_MS = 30_000;
const RETRY_BACKOFF_MAX_MS = 5 * 60_000;

/** Длиннее в админку и логи не нужно: остальное — в `tech_report`. */
const MAX_ERROR_LENGTH = 500;

export type CompetitorStorageErrorCode =
  | 'unconfigured'
  | 'migration_required'
  | 'invalid_input'
  | 'query_failed';

export class CompetitorStorageError extends Error {
  readonly code: CompetitorStorageErrorCode;

  constructor(message: string, code: CompetitorStorageErrorCode = 'query_failed') {
    super(message);
    this.name = 'CompetitorStorageError';
    this.code = code;
  }
}

/* -------------------------------------------------------------------------- */
/* Supabase helpers                                                           */
/* -------------------------------------------------------------------------- */

function storageError(error: { message?: string; code?: string }): CompetitorStorageError {
  const message = error.message || 'Не удалось прочитать хранилище конкурентов';

  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205' ||
    /does not exist|schema cache|column .*does not exist/i.test(message)
  ) {
    return new CompetitorStorageError(
      `${message} — выполните supabase/migrations/114_competitors.sql`,
      'migration_required',
    );
  }
  return new CompetitorStorageError(message, 'query_failed');
}

async function requireClient(): Promise<SupabaseClient> {
  if (!(await isSupabaseReady())) {
    throw new CompetitorStorageError(
      'Supabase не настроен: конкурентов нельзя сохранить (нужны SUPABASE_URL и SUPABASE_SERVICE_KEY)',
      'unconfigured',
    );
  }
  const client = serviceClient();
  if (!client) {
    throw new CompetitorStorageError('Supabase не настроен: клиент не создан', 'unconfigured');
  }
  return client;
}

/* -------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* -------------------------------------------------------------------------- */

interface CompetitorRow {
  id: string;
  url: string;
  origin: string;
  name: string | null;
  segment: string | null;
  tags: string[] | null;
  notes: string | null;
  status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface RunRow {
  id: string;
  competitor_id: string;
  status: string;
  report_lang: string | null;
  score: number | string | null;
  band: string | null;
  takeaways_count: number | string | null;
  report: unknown;
  facts: unknown;
  tech_report: unknown;
  finops: unknown;
  tokens_total: number | string | null;
  cost_usd: number | string | null;
  prompt_version: string | null;
  report_version: string | null;
  rubric_version: string | null;
  progress: unknown;
  attempts: number | string | null;
  error_code: string | null;
  error_message: string | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

const SUMMARY_COLUMNS =
  'id, competitor_id, status, report_lang, score, band, takeaways_count, progress, attempts, started_at, created_at, completed_at, error_code, error_message';

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nonNegativeInt(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function isRunStatus(value: unknown): value is CompetitorRunStatus {
  return (
    value === 'pending' || value === 'running' || value === 'completed' || value === 'failed'
  );
}

function isLifecycleStatus(value: unknown): value is CompetitorLifecycleStatus {
  return value === 'active' || value === 'paused' || value === 'archived';
}

function isErrorCode(value: unknown): value is CompetitorErrorCode {
  return (
    value === 'site_unreadable' ||
    value === 'llm_failed' ||
    value === 'invalid_report' ||
    value === 'timeout' ||
    value === 'storage' ||
    value === 'internal'
  );
}

function parseJson(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  return value;
}

function parseProgress(value: unknown): CompetitorProgress {
  const parsed = parseJson(value);
  if (!parsed || typeof parsed !== 'object') return COMPETITOR_INITIAL_PROGRESS;

  const record = parsed as Record<string, unknown>;
  const phase = record.phase;
  const validPhase =
    phase === 'fetch' || phase === 'pages' || phase === 'analyze' || phase === 'build'
      ? phase
      : 'fetch';

  return {
    phase: validPhase,
    done: nonNegativeInt(record.done),
    total: Math.max(1, nonNegativeInt(record.total)),
  };
}

function competitorFromRow(row: CompetitorRow): Competitor {
  return {
    id: row.id,
    url: row.url,
    origin: row.origin,
    name: row.name ?? '',
    segment: row.segment ?? '',
    tags: Array.isArray(row.tags) ? row.tags.filter((tag) => typeof tag === 'string') : [],
    notes: row.notes ?? '',
    status: isLifecycleStatus(row.status) ? row.status : 'active',
    createdBy: row.created_by ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function runSummaryFromRow(row: RunRow): CompetitorRunSummary {
  return {
    id: row.id,
    competitorId: row.competitor_id,
    status: isRunStatus(row.status) ? row.status : 'pending',
    reportLang: row.report_lang === 'en' ? 'en' : 'ru',
    score: numberOrNull(row.score),
    band: row.band,
    takeawaysCount: nonNegativeInt(row.takeaways_count),
    progress: parseProgress(row.progress),
    attempts: nonNegativeInt(row.attempts),
    startedAt: row.started_at ?? null,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? null,
    errorCode: isErrorCode(row.error_code) ? row.error_code : null,
    errorMessage: row.error_message ?? null,
  };
}

function runFromRow(row: RunRow): CompetitorRun {
  return {
    ...runSummaryFromRow(row),
    report: (parseJson(row.report) as CompetitorReport | null) ?? null,
    facts: (parseJson(row.facts) as CompetitorFacts | null) ?? null,
    techReport:
      (parseJson(row.tech_report) as Record<string, unknown> | null) ?? {},
    finops:
      (parseJson(row.finops) as CompetitorFinops | null) ?? {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        steps: [],
      },
    tokensTotal: nonNegativeInt(row.tokens_total),
    costUsd: numberOrNull(row.cost_usd) ?? 0,
    promptVersion: row.prompt_version ?? COMPETITOR_PROMPT_VERSION,
    reportVersion: row.report_version ?? COMPETITOR_REPORT_VERSION,
    rubricVersion: row.rubric_version ?? 'aeo-readiness-v1',
    createdBy: row.created_by ?? '',
  };
}

/* -------------------------------------------------------------------------- */
/* Досье                                                                      */
/* -------------------------------------------------------------------------- */

export interface CreateCompetitorInput {
  url: string;
  origin: string;
  name?: string;
  segment?: string;
  tags?: string[];
  notes?: string;
  createdBy?: string;
}

export interface CreateCompetitorResult {
  competitor: Competitor;
  deduped: boolean;
}

function normalizeTags(tags: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags ?? []) {
    const tag = raw.trim().slice(0, 40);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= 5) break;
  }
  return result;
}

export async function listCompetitors(): Promise<Competitor[]> {
  const client = await requireClient();
  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(COMPETITORS_MAX);

  if (error) throw storageError(error);
  return (data ?? []).map((row) => competitorFromRow(row as CompetitorRow));
}

export async function getCompetitor(id: string): Promise<Competitor | null> {
  if (!id) return null;
  const client = await requireClient();
  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? competitorFromRow(data as CompetitorRow) : null;
}

export async function findCompetitorByOrigin(origin: string): Promise<Competitor | null> {
  if (!origin) return null;
  const client = await requireClient();
  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .select('*')
    .eq('origin', origin)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? competitorFromRow(data as CompetitorRow) : null;
}

export async function countCompetitors(): Promise<number> {
  const client = await requireClient();
  const { count, error } = await client
    .from(COMPETITORS_TABLE)
    .select('id', { count: 'exact', head: true });
  if (error) throw storageError(error);
  return count ?? 0;
}

export async function createCompetitor(
  input: CreateCompetitorInput,
): Promise<CreateCompetitorResult> {
  const origin = input.origin.trim().toLowerCase().replace(/^www\./, '');
  if (!origin) {
    throw new CompetitorStorageError('Не удалось выделить домен из адреса', 'invalid_input');
  }

  const found = await findCompetitorByOrigin(origin);
  if (found) return { competitor: found, deduped: true };

  const client = await requireClient();
  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .insert({
      id: randomUUID(),
      url: input.url,
      origin,
      name: (input.name ?? '').trim().slice(0, 120),
      segment: (input.segment ?? '').trim().slice(0, 80),
      tags: normalizeTags(input.tags),
      notes: (input.notes ?? '').trim().slice(0, 500),
      status: 'active',
      created_by: input.createdBy ?? '',
    })
    .select('*')
    .single();

  if (error) {
    // 23505 — параллельный запрос успел первым. Это не ошибка: читаем победителя.
    if (error.code === '23505') {
      const raced = await findCompetitorByOrigin(origin);
      if (raced) return { competitor: raced, deduped: true };
    }
    throw storageError(error);
  }

  return { competitor: competitorFromRow(data as CompetitorRow), deduped: false };
}

export interface UpdateCompetitorInput {
  name?: string;
  segment?: string;
  tags?: string[];
  notes?: string;
  status?: CompetitorLifecycleStatus;
}

export async function updateCompetitor(
  id: string,
  input: UpdateCompetitorInput,
): Promise<Competitor | null> {
  const client = await requireClient();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (typeof input.name === 'string') patch.name = input.name.trim().slice(0, 120);
  if (typeof input.segment === 'string') patch.segment = input.segment.trim().slice(0, 80);
  if (Array.isArray(input.tags)) patch.tags = normalizeTags(input.tags);
  if (typeof input.notes === 'string') patch.notes = input.notes.trim().slice(0, 500);
  if (input.status && isLifecycleStatus(input.status)) patch.status = input.status;

  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .update(patch)
    .eq('id', id)
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? competitorFromRow(first as CompetitorRow) : null;
}

export async function deleteCompetitor(id: string): Promise<boolean> {
  const client = await requireClient();
  const { data, error } = await client
    .from(COMPETITORS_TABLE)
    .delete()
    .eq('id', id)
    .select('id');

  if (error) throw storageError(error);
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

/* -------------------------------------------------------------------------- */
/* Прогоны                                                                    */
/* -------------------------------------------------------------------------- */

export interface CreateRunInput {
  competitorId: string;
  lang: 'ru' | 'en';
  createdBy?: string;
}

export interface CreateRunResult {
  run: CompetitorRun;
  deduped: boolean;
}

export async function createRun(input: CreateRunInput): Promise<CreateRunResult> {
  const active = await findActiveRun(input.competitorId);
  if (active) return { run: await readRunOrThrow(active.id), deduped: true };

  const client = await requireClient();
  const { data, error } = await client
    .from(RUNS_TABLE)
    .insert({
      id: randomUUID(),
      competitor_id: input.competitorId,
      status: 'pending',
      report_lang: input.lang,
      progress: COMPETITOR_INITIAL_PROGRESS,
      prompt_version: COMPETITOR_PROMPT_VERSION,
      report_version: COMPETITOR_REPORT_VERSION,
      created_by: input.createdBy ?? '',
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      const raced = await findActiveRun(input.competitorId);
      if (raced) return { run: await readRunOrThrow(raced.id), deduped: true };
    }
    throw storageError(error);
  }

  return { run: runFromRow(data as RunRow), deduped: false };
}

async function readRunOrThrow(id: string): Promise<CompetitorRun> {
  const run = await getRun(id);
  if (!run) throw new CompetitorStorageError(`Прогон ${id} исчез между запросами`, 'query_failed');
  return run;
}

export async function getRun(id: string): Promise<CompetitorRun | null> {
  if (!id) return null;
  const client = await requireClient();
  const { data, error } = await client.from(RUNS_TABLE).select('*').eq('id', id).maybeSingle();
  if (error) throw storageError(error);
  return data ? runFromRow(data as RunRow) : null;
}

export async function getRunSummary(id: string): Promise<CompetitorRunSummary | null> {
  if (!id) return null;
  const client = await requireClient();
  const { data, error } = await client
    .from(RUNS_TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? runSummaryFromRow(data as RunRow) : null;
}

export async function listRunSummaries(
  competitorId: string,
  limit = 10,
): Promise<CompetitorRunSummary[]> {
  if (!competitorId) return [];
  const client = await requireClient();
  const capped = Math.min(Math.max(limit, 1), 50);
  const { data, error } = await client
    .from(RUNS_TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('competitor_id', competitorId)
    .order('created_at', { ascending: false })
    .limit(capped);
  if (error) throw storageError(error);
  return (data ?? []).map((row) => runSummaryFromRow(row as RunRow));
}

export async function latestRunSummary(
  competitorId: string,
): Promise<CompetitorRunSummary | null> {
  const rows = await listRunSummaries(competitorId, 1);
  return rows[0] ?? null;
}

export async function findActiveRun(
  competitorId: string,
): Promise<CompetitorRunSummary | null> {
  if (!competitorId) return null;
  const client = await requireClient();
  const { data, error } = await client
    .from(RUNS_TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('competitor_id', competitorId)
    .in('status', ['pending', 'running'])
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? runSummaryFromRow(data as RunRow) : null;
}

/** Последний завершённый прогон: его отчёт показывает страница. */
export async function latestCompletedRun(competitorId: string): Promise<CompetitorRun | null> {
  if (!competitorId) return null;
  const client = await requireClient();
  const { data, error } = await client
    .from(RUNS_TABLE)
    .select('*')
    .eq('competitor_id', competitorId)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? runFromRow(data as RunRow) : null;
}

/** Список карточек: досье + последний прогон каждого. */
export async function listCompetitorCards(): Promise<CompetitorCard[]> {
  const client = await requireClient();
  const { data: competitorRows, error } = await client
    .from(COMPETITORS_TABLE)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(COMPETITORS_MAX);

  if (error) throw storageError(error);
  const competitors = (competitorRows ?? []).map((row) => competitorFromRow(row as CompetitorRow));
  if (competitors.length === 0) return [];

  const ids = competitors.map((competitor) => competitor.id);
  const { data: runRows, error: runsError } = await client
    .from(RUNS_TABLE)
    .select(SUMMARY_COLUMNS)
    .in('competitor_id', ids)
    .order('created_at', { ascending: false })
    .limit(COMPETITORS_MAX * 10);

  if (runsError) throw storageError(runsError);

  const latest = new Map<string, CompetitorRunSummary>();
  for (const row of runRows ?? []) {
    const summary = runSummaryFromRow(row as RunRow);
    if (!latest.has(summary.competitorId)) latest.set(summary.competitorId, summary);
  }

  return competitors.map((competitor) => ({
    competitor,
    latest: latest.get(competitor.id) ?? null,
  }));
}

export async function getCompetitorDetail(id: string): Promise<CompetitorDetail | null> {
  const competitor = await getCompetitor(id);
  if (!competitor) return null;

  const [latest, history] = await Promise.all([
    latestRunSummary(id),
    listRunSummaries(id, 10),
  ]);

  return { competitor, latest, history };
}

/* -------------------------------------------------------------------------- */
/* Захват прогона                                                             */
/* -------------------------------------------------------------------------- */

type ClaimableView = Pick<CompetitorRunSummary, 'status' | 'attempts' | 'startedAt'>;

function isStaleRunning(run: ClaimableView, now: Date): boolean {
  const startedMs = run.startedAt ? Date.parse(run.startedAt) : Number.NaN;
  if (!Number.isFinite(startedMs)) return true;
  return now.getTime() - startedMs >= COMPETITOR_RUNNING_STALE_MS;
}

/**
 * Чистое условие «прогон можно взять в работу»: статус, попытки и время старта —
 * единственные входы. Вынесено из claim, чтобы тестировать без БД.
 */
export function isCompetitorRunClaimable(
  run: ClaimableView,
  now: Date,
  maxAttempts: number,
): boolean {
  if (run.status === 'completed' || run.status === 'failed') return false;
  if (run.attempts >= maxAttempts) return false;

  const startedMs = run.startedAt ? Date.parse(run.startedAt) : Number.NaN;
  const nowMs = now.getTime();
  const hasStarted = Number.isFinite(startedMs);

  if (run.status === 'running') {
    return !hasStarted || nowMs - startedMs >= COMPETITOR_RUNNING_STALE_MS;
  }

  if (!hasStarted) return true;

  const backoff = Math.min(
    RETRY_BACKOFF_BASE_MS * Math.max(1, run.attempts),
    RETRY_BACKOFF_MAX_MS,
  );
  return nowMs - startedMs >= backoff;
}

export interface ClaimedRun {
  id: string;
  attempts: number;
  reportLang: 'ru' | 'en';
  competitor: Competitor;
}

/**
 * Атомарный захват: pending|running → running, `attempts + 1`.
 *
 * `null` — «делать нечего»: строка завершена, занята или в backoff. Это не
 * ошибка, а сигнал вызывающему вернуть текущее состояние.
 */
export async function claimRun(
  id: string,
  options: { now?: Date; maxAttempts?: number } = {},
): Promise<ClaimedRun | null> {
  const now = options.now ?? new Date();
  const maxAttempts = options.maxAttempts ?? COMPETITOR_RUN_MAX_ATTEMPTS;
  const nowIso = now.toISOString();

  const current = await getRunSummary(id);
  if (!current) return null;

  const client = await requireClient();

  // Попытки исчерпаны, но строка всё ещё активна: воркер умер после последнего
  // claim и `failRun` уже не вызовет. Пока строка активна, partial unique не
  // даёт запустить конкурента заново — финализируем её здесь.
  if (current.attempts >= maxAttempts) {
    const orphaned = current.status === 'pending' || isStaleRunning(current, now);
    if (orphaned) {
      const { error } = await client
        .from(RUNS_TABLE)
        .update({
          status: 'failed',
          error_code: 'timeout',
          error_message: 'воркер не завершил последнюю попытку',
          completed_at: nowIso,
        })
        .eq('id', id)
        .eq('attempts', current.attempts)
        .in('status', ['pending', 'running']);
      if (error) throw storageError(error);
    }
    return null;
  }

  if (!isCompetitorRunClaimable(current, now, maxAttempts)) return null;

  const { data, error } = await client
    .from(RUNS_TABLE)
    .update({
      status: 'running',
      attempts: current.attempts + 1,
      started_at: nowIso,
      completed_at: null,
      error_code: null,
      error_message: null,
      progress: COMPETITOR_INITIAL_PROGRESS,
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .eq('attempts', current.attempts)
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  if (!first) return null;

  const run = runFromRow(first as RunRow);
  const competitor = await getCompetitor(run.competitorId);
  if (!competitor) return null;

  return {
    id: run.id,
    attempts: run.attempts,
    reportLang: run.reportLang,
    competitor,
  };
}

export async function updateRunProgress(
  id: string,
  progress: CompetitorProgress,
): Promise<boolean> {
  const client = await requireClient();
  const { data, error } = await client
    .from(RUNS_TABLE)
    .update({
      progress,
      // Heartbeat: `started_at` — «последняя активность», а не «время claim».
      // Без него живой прогон дольше 10 минут выглядит брошенным.
      started_at: new Date().toISOString(),
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .select('id');

  if (error) throw storageError(error);
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

export interface CompleteRunInput {
  score: number | null;
  band: string | null;
  report: CompetitorReport;
  facts: CompetitorFacts;
  techReport: Record<string, unknown>;
  finops: CompetitorFinops;
  tokensTotal: number;
  costUsd: number;
  takeawaysCount: number;
  reportLang: 'ru' | 'en';
  attempts: number;
}

export async function completeRun(
  id: string,
  input: CompleteRunInput,
): Promise<CompetitorRun | null> {
  const client = await requireClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await client
    .from(RUNS_TABLE)
    .update({
      status: 'completed',
      score: input.score,
      band: input.band,
      report: input.report,
      facts: input.facts,
      tech_report: input.techReport,
      finops: input.finops,
      tokens_total: Math.max(0, Math.floor(input.tokensTotal)),
      cost_usd: Math.max(0, input.costUsd),
      takeaways_count: Math.max(0, Math.floor(input.takeawaysCount)),
      report_lang: input.reportLang,
      progress: { phase: 'build', done: 1, total: 1 },
      completed_at: nowIso,
      error_code: null,
      error_message: null,
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .eq('attempts', input.attempts)
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? runFromRow(first as RunRow) : null;
}

export async function failRun(
  id: string,
  input: { code: CompetitorErrorCode; message: string; attempts: number; maxAttempts?: number },
): Promise<CompetitorRun | null> {
  const maxAttempts = input.maxAttempts ?? COMPETITOR_RUN_MAX_ATTEMPTS;
  const exhausted = input.attempts >= maxAttempts;
  const nowIso = new Date().toISOString();
  const client = await requireClient();

  const { data, error } = await client
    .from(RUNS_TABLE)
    .update({
      status: exhausted ? 'failed' : 'pending',
      error_code: input.code,
      error_message: input.message.slice(0, MAX_ERROR_LENGTH),
      completed_at: exhausted ? nowIso : null,
      // Backoff считается от времени ошибки, иначе долгая попытка сразу
      // перехватывалась бы поллингом и жгла токены в цикле.
      started_at: nowIso,
    })
    .eq('id', id)
    .eq('attempts', input.attempts)
    .in('status', ['pending', 'running'])
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? runFromRow(first as RunRow) : null;
}

/** Текст ошибки для UI: код + сообщение, но без стека. */
export function runErrorMessage(error: unknown): string {
  if (error instanceof CompetitorRunError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
