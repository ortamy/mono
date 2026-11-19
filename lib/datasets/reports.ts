/**
 * Хранилище микро-датасетов (`datasets` + `dataset_sites`, миграция 129).
 *
 * Почему две таблицы, а не JSONB в одной строке: прогресс обновляется после
 * каждого сайта (перезапись мегабайта на каждый шаг — лишние байты и гонки),
 * UI сортирует/фильтрует таблицу без парсинга блоба, а «скачать CSV/JSON»
 * собирается из строк теми же `datasetCsv`/`datasetJson`, что у CLI. Строки
 * неизменяемы после завершения: перегенерация — новый прогон.
 *
 * Без Supabase — честная 503 с подсказкой про миграцию 129, без файлового
 * fallback: датасет, который есть в памяти одного инстанса и нет в другом, —
 * это баг, который потом ищут по логам.
 *
 * Модуль серверный: Supabase service_role, `node:` нет.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { B2aReport } from '@/lib/aeo-audit/b2a';
import type { AuditBand, AuditResponse } from '@/lib/aeo-audit/types';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import type {
  AdminDatasetDetail,
  AdminDatasetErrorCode,
  AdminDatasetProgress,
  AdminDatasetStatus,
  AdminDatasetSummary,
} from './admin-types';
import type {
  DatasetFactsProjection,
  DatasetMeta,
  DatasetSiteResult,
  DatasetSummary,
} from './types';

const DATASETS_TABLE = 'datasets';
const SITES_TABLE = 'dataset_sites';

/** Две попытки: одна — штатная, вторая — после падения воркера. */
export const DATASET_RUN_MAX_ATTEMPTS = 2;

/** `running` дольше этого — брошенный воркер: строку можно закрыть. */
export const DATASET_RUNNING_STALE_MS = 10 * 60_000;

/** Длиннее в админку и логи не нужно: остальное — в `meta`/`summary`. */
const MAX_ERROR_LENGTH = 500;

export type DatasetStorageErrorCode =
  | 'unconfigured'
  | 'migration_required'
  | 'invalid_input'
  | 'active_exists'
  | 'query_failed';

export class DatasetStorageError extends Error {
  readonly code: DatasetStorageErrorCode;

  constructor(message: string, code: DatasetStorageErrorCode = 'query_failed') {
    super(message);
    this.name = 'DatasetStorageError';
    this.code = code;
  }
}

/* -------------------------------------------------------------------------- */
/* Supabase helpers                                                           */
/* -------------------------------------------------------------------------- */

function storageError(error: { message?: string; code?: string }): DatasetStorageError {
  const message = error.message || 'Не удалось прочитать хранилище датасетов';

  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205' ||
    /does not exist|schema cache|column .*does not exist/i.test(message)
  ) {
    return new DatasetStorageError(
      `${message} — выполните supabase/migrations/129_datasets.sql`,
      'migration_required',
    );
  }
  return new DatasetStorageError(message, 'query_failed');
}

async function requireClient(): Promise<SupabaseClient> {
  if (!(await isSupabaseReady())) {
    throw new DatasetStorageError(
      'Supabase не настроен: датасеты нельзя сохранить (нужны SUPABASE_URL и SUPABASE_SERVICE_KEY)',
      'unconfigured',
    );
  }
  const client = serviceClient();
  if (!client) {
    throw new DatasetStorageError('Supabase не настроен: клиент не создан', 'unconfigured');
  }
  return client;
}

/* -------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* -------------------------------------------------------------------------- */

interface DatasetRowBase {
  id: string;
  niche: string;
  slug: string;
  status: AdminDatasetStatus;
  b2a: boolean;
  concurrency: number;
  total_urls: number;
  processed: number;
  readable: number;
  js_rendered: number;
  errored: number;
  average_score: number | string | null;
  median_score: number | string | null;
  bands: unknown;
  progress: unknown;
  error_code: string | null;
  error_message: string | null;
  attempts: number;
  created_by: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

interface DatasetRow extends DatasetRowBase {
  input_text: string;
  input_hash: string;
  meta: unknown;
  summary: unknown;
}

interface DatasetSiteRow {
  line: number;
  input_url: string;
  requested_url: string | null;
  final_url: string | null;
  status: DatasetSiteResult['status'];
  error_code: string | null;
  error_message: string | null;
  company_name: string | null;
  company_source: string | null;
  score: number | null;
  band: string | null;
  audit: unknown;
  b2a: unknown;
  facts: unknown;
  duration_ms: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numberOr(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function nullableNumber(value: number | string | null): number | null {
  if (value === null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function bandsOf(value: unknown): Record<AuditBand, number> {
  const raw = asRecord(value);
  return {
    critical: numberOr(raw.critical),
    watch: numberOr(raw.watch),
    stable: numberOr(raw.stable),
    strong: numberOr(raw.strong),
  };
}

function progressOf(row: DatasetRowBase): AdminDatasetProgress {
  const raw = asRecord(row.progress);
  return {
    done: numberOr(raw.done, numberOr(row.processed)),
    total: numberOr(raw.total, numberOr(row.total_urls)),
    readable: numberOr(raw.readable, numberOr(row.readable)),
    jsRendered: numberOr(raw.jsRendered, numberOr(row.js_rendered)),
    errored: numberOr(raw.errored, numberOr(row.errored)),
  };
}

function summaryFromRow(row: DatasetRowBase): AdminDatasetSummary {
  return {
    id: row.id,
    niche: row.niche,
    slug: row.slug,
    status: row.status,
    b2a: row.b2a,
    concurrency: row.concurrency,
    totalUrls: numberOr(row.total_urls),
    processed: numberOr(row.processed),
    readable: numberOr(row.readable),
    jsRendered: numberOr(row.js_rendered),
    errored: numberOr(row.errored),
    averageScore: nullableNumber(row.average_score),
    medianScore: nullableNumber(row.median_score),
    bands: bandsOf(row.bands),
    progress: progressOf(row),
    errorCode: (row.error_code as AdminDatasetErrorCode | null) ?? null,
    errorMessage: row.error_message,
    createdBy: row.created_by,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

const COMPANY_SOURCES = new Set(['jsonld', 'og:site_name', 'h1', 'title', 'domain']);

function siteFromRow(row: DatasetSiteRow): DatasetSiteResult {
  const source = row.company_source;
  const company =
    row.company_name && source && COMPANY_SOURCES.has(source)
      ? {
          name: row.company_name,
          source: source as 'jsonld' | 'og:site_name' | 'h1' | 'title' | 'domain',
        }
      : null;

  return {
    line: numberOr(row.line, 1),
    inputUrl: row.input_url,
    requestedUrl: row.requested_url,
    finalUrl: row.final_url,
    status: row.status,
    errorCode: (row.error_code as DatasetSiteResult['errorCode']) ?? null,
    errorMessage: row.error_message,
    company,
    score: row.score,
    band: (row.band as AuditBand | null) ?? null,
    audit: (row.audit as AuditResponse | null) ?? null,
    b2a: (row.b2a as B2aReport | null) ?? null,
    facts: (row.facts as DatasetFactsProjection | null) ?? null,
    durationMs: numberOr(row.duration_ms),
  };
}

/* -------------------------------------------------------------------------- */
/* Прогоны                                                                    */
/* -------------------------------------------------------------------------- */

export interface CreateDatasetInput {
  niche: string;
  slug: string;
  inputText: string;
  inputHash: string;
  totalUrls: number;
  b2a: boolean;
  concurrency: number;
  createdBy: string;
}

export async function createDataset(input: CreateDatasetInput): Promise<AdminDatasetSummary> {
  const client = await requireClient();

  const { data, error } = await client
    .from(DATASETS_TABLE)
    .insert({
      niche: input.niche.trim(),
      slug: input.slug,
      status: 'pending',
      b2a: input.b2a,
      concurrency: input.concurrency,
      input_text: input.inputText,
      input_hash: input.inputHash,
      total_urls: input.totalUrls,
      created_by: input.createdBy,
      progress: {
        done: 0,
        total: input.totalUrls,
        readable: 0,
        jsRendered: 0,
        errored: 0,
      },
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new DatasetStorageError(
        'Уже идёт сборка другого датасета: дождитесь завершения или откройте его.',
        'active_exists',
      );
    }
    throw storageError(error);
  }
  if (!data) throw new DatasetStorageError('Не удалось создать датасет', 'query_failed');

  return summaryFromRow(data as DatasetRow);
}

export async function listDatasets(limit = 50): Promise<AdminDatasetSummary[]> {
  const client = await requireClient();
  const { data, error } = await client
    .from(DATASETS_TABLE)
    .select(
      'id, niche, slug, status, b2a, concurrency, total_urls, processed, readable, ' +
        'js_rendered, errored, average_score, median_score, bands, progress, ' +
        'error_code, error_message, attempts, created_by, created_at, started_at, completed_at',
    )
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 100)));

  if (error) throw storageError(error);
  const rows = (data ?? []) as unknown as DatasetRowBase[];
  return rows.map(summaryFromRow);
}

interface ClaimableView {
  status: AdminDatasetStatus;
  attempts: number;
  startedAt: string | null;
}

/**
 * Чистое условие «этот прогон можно взять в работу»: статус, попытки и время
 * старта. Вынесено, чтобы проверять без БД.
 */
export function isDatasetClaimable(
  row: ClaimableView,
  now: Date,
  maxAttempts = DATASET_RUN_MAX_ATTEMPTS,
): boolean {
  if (row.status === 'completed' || row.status === 'failed') return false;
  if (row.attempts >= maxAttempts) return false;

  if (row.status === 'running') {
    const startedMs = row.startedAt ? Date.parse(row.startedAt) : Number.NaN;
    return !Number.isFinite(startedMs) || now.getTime() - startedMs >= DATASET_RUNNING_STALE_MS;
  }

  // pending: свежий прогон можно брать сразу; повторный — после backoff от
  // предыдущей попытки, иначе цикл падений мгновенно сожжёт все попытки.
  if (!row.startedAt) return true;
  const startedMs = Date.parse(row.startedAt);
  if (!Number.isFinite(startedMs)) return true;
  return now.getTime() - startedMs >= 30_000 * Math.max(1, row.attempts);
}

export interface ClaimedDataset {
  id: string;
  attempts: number;
  niche: string;
  slug: string;
  inputText: string;
  inputHash: string;
  b2a: boolean;
  concurrency: number;
  totalUrls: number;
}

export async function claimDataset(
  id: string,
  options: { now?: Date; maxAttempts?: number } = {},
): Promise<ClaimedDataset | null> {
  const client = await requireClient();
  const now = options.now ?? new Date();
  const maxAttempts = options.maxAttempts ?? DATASET_RUN_MAX_ATTEMPTS;
  const nowIso = now.toISOString();

  const { data: currentData, error: readError } = await client
    .from(DATASETS_TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (readError) throw storageError(readError);
  if (!currentData) return null;

  const current = currentData as DatasetRow;
  if (!isDatasetClaimable(
    {
      status: current.status,
      attempts: current.attempts,
      startedAt: current.started_at,
    },
    now,
    maxAttempts,
  )) {
    // Попытки исчерпаны, а строка всё ещё активна: воркер умер после claim.
    // Закрываем её здесь, иначе partial unique не даст запустить следующий.
    if (current.attempts >= maxAttempts && (current.status === 'pending' || current.status === 'running')) {
      await client
        .from(DATASETS_TABLE)
        .update({
          status: 'failed',
          error_code: 'timeout',
          error_message: 'воркер не завершил последнюю попытку',
          completed_at: nowIso,
        })
        .eq('id', id)
        .eq('attempts', current.attempts)
        .in('status', ['pending', 'running']);
    }
    return null;
  }

  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({
      status: 'running',
      attempts: current.attempts + 1,
      started_at: nowIso,
      completed_at: null,
      error_code: null,
      error_message: null,
      progress: {
        done: 0,
        total: current.total_urls,
        readable: 0,
        jsRendered: 0,
        errored: 0,
      },
    })
    .eq('id', id)
    .eq('attempts', current.attempts)
    .in('status', ['pending', 'running'])
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  if (!first) return null;

  const claimed = first as DatasetRow;
  return {
    id: claimed.id,
    attempts: claimed.attempts,
    niche: claimed.niche,
    slug: claimed.slug,
    inputText: claimed.input_text,
    inputHash: claimed.input_hash,
    b2a: claimed.b2a,
    concurrency: claimed.concurrency,
    totalUrls: claimed.total_urls,
  };
}

export async function updateDatasetProgress(
  id: string,
  progress: AdminDatasetProgress,
): Promise<boolean> {
  const client = await requireClient();
  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({
      progress,
      processed: progress.done,
      readable: progress.readable,
      js_rendered: progress.jsRendered,
      errored: progress.errored,
      // Heartbeat: живой прогон дольше 10 минут не должен выглядеть брошенным.
      started_at: new Date().toISOString(),
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .select('id');

  if (error) throw storageError(error);
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

export async function saveSiteResult(
  datasetId: string,
  row: DatasetSiteResult,
): Promise<void> {
  const client = await requireClient();
  const { error } = await client.from(SITES_TABLE).upsert(
    {
      dataset_id: datasetId,
      line: row.line,
      input_url: row.inputUrl,
      requested_url: row.requestedUrl,
      final_url: row.finalUrl,
      status: row.status,
      error_code: row.errorCode,
      error_message: row.errorMessage,
      company_name: row.company?.name ?? null,
      company_source: row.company?.source ?? null,
      score: row.score,
      band: row.band,
      audit: row.audit,
      b2a: row.b2a,
      facts: row.facts,
      duration_ms: row.durationMs,
    },
    { onConflict: 'dataset_id,line' },
  );

  if (error) throw storageError(error);
}

export interface CompleteDatasetInput {
  meta: DatasetMeta;
  summary: DatasetSummary;
  attempts: number;
}

export async function completeDataset(
  id: string,
  input: CompleteDatasetInput,
): Promise<boolean> {
  const client = await requireClient();
  const { summary } = input;
  const nowIso = new Date().toISOString();

  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({
      status: 'completed',
      processed: summary.sites,
      readable: summary.ok,
      js_rendered: summary.jsRendered,
      errored: summary.errors,
      average_score: summary.score.average,
      median_score: summary.score.median,
      bands: summary.bands,
      progress: {
        done: summary.sites,
        total: summary.sites,
        readable: summary.ok,
        jsRendered: summary.jsRendered,
        errored: summary.errors,
      },
      meta: input.meta,
      summary,
      completed_at: nowIso,
      error_code: null,
      error_message: null,
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .eq('attempts', input.attempts)
    .select('id');

  if (error) throw storageError(error);
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

export async function failDataset(
  id: string,
  input: {
    code: AdminDatasetErrorCode;
    message: string;
    attempts: number;
  },
): Promise<boolean> {
  const client = await requireClient();
  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({
      status: 'failed',
      error_code: input.code,
      error_message: input.message.slice(0, MAX_ERROR_LENGTH),
      completed_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('attempts', input.attempts)
    .in('status', ['pending', 'running'])
    .select('id');

  if (error) throw storageError(error);
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

/** Переименование: меняет только нишу и заголовок индекса, слаг/файл остаются. */
export async function renameDataset(
  id: string,
  niche: string,
): Promise<AdminDatasetSummary | null> {
  const client = await requireClient();
  const trimmed = niche.trim();

  const { data: currentData, error: readError } = await client
    .from(DATASETS_TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (readError) throw storageError(readError);
  if (!currentData) return null;

  const current = currentData as DatasetRow;
  const meta =
    current.meta && typeof current.meta === 'object' && !Array.isArray(current.meta)
      ? {
          ...(current.meta as Record<string, unknown>),
          title: `AEO Readiness Index for ${trimmed}`,
        }
      : current.meta;

  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({ niche: trimmed, meta })
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) throw storageError(error);
  return data ? summaryFromRow(data as DatasetRow) : null;
}

/**
 * Удаление датасета и всех его строк (cascade). Активный прогон удалять нельзя:
 * воркер продолжит писать в удалённые строки. Сначала `cancelDataset`.
 */
export async function deleteDataset(id: string): Promise<boolean | null> {
  const client = await requireClient();

  const { data: currentData, error: readError } = await client
    .from(DATASETS_TABLE)
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (readError) throw storageError(readError);
  if (!currentData) return null;

  const current = currentData as unknown as { id: string; status: AdminDatasetStatus };
  if (current.status === 'pending' || current.status === 'running') {
    throw new DatasetStorageError(
      'Нельзя удалить активный прогон: сначала отмените его.',
      'active_exists',
    );
  }

  const { error } = await client.from(DATASETS_TABLE).delete().eq('id', id);
  if (error) throw storageError(error);
  return true;
}

/**
 * Отмена: `failed` + `error_code = canceled`. Отдельный статус потребовал бы
 * миграции ради одного UI-состояния; код ошибки различает «отменили» и «упало».
 * Воркер увидит, что `updateDatasetProgress` больше не обновляет строку, и
 * остановится, не затирая уже собранные сайты.
 */
export async function cancelDataset(id: string): Promise<AdminDatasetSummary | null> {
  const client = await requireClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await client
    .from(DATASETS_TABLE)
    .update({
      status: 'failed',
      error_code: 'canceled',
      error_message: 'прогон отменён',
      completed_at: nowIso,
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? summaryFromRow(first as DatasetRow) : null;
}

export interface RetrySource {
  niche: string;
  slug: string;
  b2a: boolean;
  concurrency: number;
  urls: string[];
}

/**
 * Источник для «повторить только ошибки»: новый датасет из строк `error`
 * прошлого прогона. JS-каркасы и `unreadable` сюда не входят — повтор их не
 * исправит, а пользователь просил именно ошибки.
 */
export async function getRetrySource(id: string): Promise<RetrySource | null> {
  const client = await requireClient();

  const { data: rowData, error: rowError } = await client
    .from(DATASETS_TABLE)
    .select('id, niche, slug, b2a, concurrency')
    .eq('id', id)
    .maybeSingle();

  if (rowError) throw storageError(rowError);
  if (!rowData) return null;

  const row = rowData as unknown as {
    id: string;
    niche: string;
    slug: string;
    b2a: boolean;
    concurrency: number;
  };

  const { data: siteData, error: siteError } = await client
    .from(SITES_TABLE)
    .select('input_url')
    .eq('dataset_id', id)
    .eq('status', 'error')
    .order('line', { ascending: true });

  if (siteError) throw storageError(siteError);

  const urls = (siteData ?? [])
    .map((site) => (site as unknown as { input_url: string }).input_url)
    .filter((url) => typeof url === 'string' && url.trim().length > 0);

  if (urls.length === 0) {
    throw new DatasetStorageError('В датасете нет строк Error — повторять нечего.', 'invalid_input');
  }

  const niche = `${row.niche} · повтор`.slice(0, 80).trim();
  const slug = `${row.slug}-retry`.slice(0, 60).replace(/-+$/, '');

  return {
    niche,
    slug: slug || 'retry',
    b2a: row.b2a,
    concurrency: row.concurrency,
    urls,
  };
}

export async function getDataset(id: string): Promise<AdminDatasetDetail | null> {
  const client = await requireClient();

  const { data: rowData, error: rowError } = await client
    .from(DATASETS_TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (rowError) throw storageError(rowError);
  if (!rowData) return null;

  let row = rowData as DatasetRow;

  // Ленивый свип: детальную страницу открывают и после падения воркера.
  // Закрываем брошенный `running`, иначе он навсегда занимает активный слот.
  if (row.status === 'running') {
    const startedMs = row.started_at ? Date.parse(row.started_at) : Number.NaN;
    if (!Number.isFinite(startedMs) || Date.now() - startedMs >= DATASET_RUNNING_STALE_MS) {
      const closedAt = new Date().toISOString();
      const { error: closeError } = await client
        .from(DATASETS_TABLE)
        .update({
          status: 'failed',
          error_code: 'timeout',
          error_message: 'воркер не завершил прогон',
          completed_at: closedAt,
        })
        .eq('id', id)
        .eq('status', 'running')
        .eq('attempts', row.attempts);
      if (!closeError) {
        row = {
          ...row,
          status: 'failed',
          error_code: 'timeout',
          error_message: 'воркер не завершил прогон',
          completed_at: closedAt,
        };
      }
    }
  }

  const { data: siteData, error: siteError } = await client
    .from(SITES_TABLE)
    .select('*')
    .eq('dataset_id', id)
    .order('line', { ascending: true });

  if (siteError) throw storageError(siteError);

  return {
    ...summaryFromRow(row),
    meta: (row.meta as DatasetMeta | null) ?? null,
    summary: (row.summary as DatasetSummary | null) ?? null,
    sites: (siteData ?? []).map((site) => siteFromRow(site as DatasetSiteRow)),
  };
}
