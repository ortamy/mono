/**
 * Хранилище AEO-отчётов (`aeo_reports`, миграция 101).
 *
 * Почему отдельная таблица, а не JSONB в `agents`/`aeo_checkout_sessions`:
 * прогон живёт своим жизненным циклом pending → running → completed | failed,
 * у него свои индексы, свой тренд (много строк на один сайт) и разные по весу
 * блоки: клиентский отчёт читают всегда, сырые ответы LLM — только Tech Ops.
 *
 * Почему нет файлового fallback, в отличие от `lib/competitor/reports.ts`:
 * это админ-инструмент с поллингом статуса из отдельного HTTP-запроса. Файл в
 * `data/` переживает перезапуск процесса, но не переживает второй инстанс, а
 * «строка есть в одном хранилище и нет в другом» — ровно тот баг, который
 * конкурентный стор лечит комментарием «тихо уходить в файл нельзя». Здесь
 * вместо двух путей один: нет Supabase — честный 503 с кодом
 * `supabase_not_configured`, а не отчёт в никуда.
 *
 * Захват зависших прогонов — та же механика, что в 099: `attempts` + `started_at`
 * + backoff, атомарный UPDATE с проверкой версии строки. Redis в инфраструктуре
 * нет, поэтому единственный арбитр — Postgres.
 */

import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { AEO_AUDIT_VERSION } from '@/lib/aeo-audit/rubric';
import type { AuditBand } from '@/lib/aeo-audit/types';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import {
  AEO_BENCHMARK_MIN_SAMPLE,
  AEO_BENCHMARK_SAMPLE,
  AEO_INITIAL_PROGRESS,
  AEO_MAX_COMPETITORS,
  AEO_REPORT_VERSION,
  AEO_RUN_PHASES,
  aeoOriginKey,
  type AeoBenchmark,
  type AeoClientReport,
  type AeoErrorCode,
  type AeoFinops,
  type AeoHistoryPoint,
  type AeoProgress,
  type AeoReport,
  type AeoReportProfileId,
  type AeoReportStatus,
  type AeoReportSummary,
  type AeoRunPhase,
  type AeoTechnicalReport,
} from './types';
import { profileById } from './profiles';

const TABLE = 'aeo_reports';

/** Из-за `after()` прогон стартует сразу; двух попыток хватает до «нужен человек». */
export const AEO_RUN_MAX_ATTEMPTS = 2;

/** `running` дольше этого — брошенный воркер: строку можно перехватить поллингом. */
export const AEO_RUNNING_STALE_MS = 10 * 60_000;

/** База backoff перед перехватом неудачной попытки: 30с, потолок 5 мин. */
const RETRY_BACKOFF_BASE_MS = 30_000;
const RETRY_BACKOFF_MAX_MS = 5 * 60_000;

/** Длиннее в админку и логи не нужно: остальное — в `tech_report`. */
const MAX_ERROR_LENGTH = 500;

export type AeoStorageErrorCode =
  | 'unconfigured'
  | 'migration_required'
  | 'invalid_input'
  | 'order_used'
  | 'query_failed';

export class AeoStorageError extends Error {
  readonly code: AeoStorageErrorCode;

  constructor(message: string, code: AeoStorageErrorCode = 'query_failed') {
    super(message);
    this.name = 'AeoStorageError';
    this.code = code;
  }
}

/* -------------------------------------------------------------------------- */
/* Supabase helpers                                                           */
/* -------------------------------------------------------------------------- */

function storageError(error: { message?: string; code?: string }): AeoStorageError {
  const message = error.message || 'Не удалось прочитать хранилище AEO-отчётов';

  // PostgREST отдаёт 42P01 на отсутствующую таблицу и PGRST205 на «нет в schema
  // cache»: и то и другое значит «миграция не применена», а не «сломался запрос».
  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205' ||
    /does not exist|schema cache|column .*does not exist/i.test(message)
  ) {
    return new AeoStorageError(
      `${message} — выполните supabase/migrations/101_aeo_reports.sql`,
      'migration_required',
    );
  }
  return new AeoStorageError(message, 'query_failed');
}

async function requireClient(): Promise<SupabaseClient> {
  if (!(await isSupabaseReady())) {
    throw new AeoStorageError(
      'Supabase не настроен: отчёт нельзя сохранить (нужны SUPABASE_URL и SUPABASE_SERVICE_KEY)',
      'unconfigured',
    );
  }
  const client = serviceClient();
  if (!client) {
    throw new AeoStorageError('Supabase не настроен: клиент не создан', 'unconfigured');
  }
  return client;
}

/* -------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* -------------------------------------------------------------------------- */

interface AeoReportRow {
  id: string;
  site_url: string;
  site_origin: string;
  client_label: string | null;
  account_id: string | null;
  order_id: string | null;
  notified_at: string | null;
  status: string;
  score: number | string | null;
  band: string | null;
  rubric_version: string;
  report_version: string;
  /** Колонка 120. Старая строка без неё читается как `aeo`. */
  profile: string | null;
  competitor_urls: string[] | null;
  client_report: unknown;
  tech_report: unknown;
  finops: unknown;
  progress: unknown;
  tokens_total: number | string | null;
  cost_usd: number | string | null;
  attempts: number | string | null;
  error_code: string | null;
  error_message: string | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

/** Узкая выборка списка: без `client_report`/`tech_report`. */
type AeoSummaryRow = Pick<
  AeoReportRow,
  | 'id'
  | 'site_origin'
  | 'client_label'
  | 'account_id'
  | 'order_id'
  | 'profile'
  | 'status'
  | 'score'
  | 'band'
  | 'progress'
  | 'attempts'
  | 'started_at'
  | 'created_at'
  | 'completed_at'
  | 'error_code'
  | 'error_message'
>;

const SUMMARY_COLUMNS =
  'id, site_origin, client_label, account_id, order_id, profile, status, score, band, progress, attempts, started_at, created_at, completed_at, error_code, error_message';

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nonNegativeInt(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function isStatus(value: unknown): value is AeoReportStatus {
  return (
    value === 'pending' || value === 'running' || value === 'completed' || value === 'failed'
  );
}

function isPhase(value: unknown): value is AeoRunPhase {
  return typeof value === 'string' && (AEO_RUN_PHASES as readonly string[]).includes(value);
}

function parseBand(value: unknown): AuditBand | null {
  return value === 'critical' || value === 'watch' || value === 'stable' || value === 'strong'
    ? value
    : null;
}

function parseErrorCode(value: unknown): AeoErrorCode | null {
  switch (value) {
    case 'site_unreadable':
    case 'probe_failed':
    case 'storage':
    case 'timeout':
    case 'internal':
      return value;
    default:
      return null;
  }
}

/** JSONB приходит объектом; строку разбираем на случай старых дампов. */
function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * Прогресс нормализуем, а не доверяем JSONB: карточка рисует `done/total`, и
 * `NaN` из ручной правки БД превратился бы в «0 из NaN» на экране.
 */
function parseProgress(value: unknown): AeoProgress {
  const raw = parseJsonObject(value);
  if (!raw) return { ...AEO_INITIAL_PROGRESS };

  const phase = isPhase(raw.phase) ? raw.phase : AEO_INITIAL_PROGRESS.phase;
  const total = Number(raw.total);
  const done = Number(raw.done);

  return {
    phase,
    done: Number.isFinite(done) && done > 0 ? Math.floor(done) : 0,
    total: Number.isFinite(total) && total > 0 ? Math.floor(total) : 1,
  };
}

const EMPTY_FINOPS: AeoFinops = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  costUsd: 0,
  steps: [],
};

function parseFinops(value: unknown): AeoFinops {
  const raw = parseJsonObject(value);
  if (!raw) return { ...EMPTY_FINOPS };

  const steps = Array.isArray(raw.steps)
    ? raw.steps.flatMap((step): AeoFinops['steps'] => {
        const item = parseJsonObject(step);
        if (!item || !isPhase(item.phase)) return [];
        return [
          {
            phase: item.phase,
            tokens: nonNegativeInt(item.tokens),
            costUsd: Number(item.costUsd) || 0,
            durationMs: nonNegativeInt(item.durationMs),
          },
        ];
      })
    : [];

  return {
    promptTokens: nonNegativeInt(raw.promptTokens),
    completionTokens: nonNegativeInt(raw.completionTokens),
    totalTokens: nonNegativeInt(raw.totalTokens),
    costUsd: Number(raw.costUsd) || 0,
    steps,
  };
}

/** Клиентский блок без осей — битый JSON: показывать половину отчёта нельзя. */
function parseClientReport(value: unknown): AeoClientReport | null {
  const raw = parseJsonObject(value);
  if (!raw || !Array.isArray(raw.axes) || !Array.isArray(raw.competitors)) return null;
  return raw as unknown as AeoClientReport;
}

function parseTechnicalReport(value: unknown): AeoTechnicalReport | null {
  const raw = parseJsonObject(value);
  if (!raw || !Array.isArray(raw.failedChecks) || !Array.isArray(raw.probes)) return null;
  return raw as unknown as AeoTechnicalReport;
}

function reportFromRow(row: AeoReportRow): AeoReport {
  return {
    id: row.id,
    siteUrl: row.site_url,
    siteOrigin: row.site_origin,
    clientLabel: row.client_label ?? '',
    accountId: row.account_id ?? null,
    orderId: row.order_id ?? null,
    notifiedAt: row.notified_at ?? null,
    status: isStatus(row.status) ? row.status : 'pending',
    score: numberOrNull(row.score),
    band: parseBand(row.band),
    rubricVersion: row.rubric_version,
    reportVersion: row.report_version,
    // Незнакомое значение (или старая строка до 120) — безопасный AEO-профиль,
    // а не падение: отчёт всё равно читается и печатается.
    profile: profileById(row.profile).id,
    competitorUrls: Array.isArray(row.competitor_urls) ? row.competitor_urls : [],
    clientReport: parseClientReport(row.client_report),
    techReport: parseTechnicalReport(row.tech_report),
    finops: parseFinops(row.finops),
    progress: parseProgress(row.progress),
    tokensTotal: nonNegativeInt(row.tokens_total),
    costUsd: Number(row.cost_usd) || 0,
    attempts: nonNegativeInt(row.attempts),
    errorCode: parseErrorCode(row.error_code),
    errorMessage: row.error_message ?? null,
    createdBy: row.created_by ?? '',
    createdAt: row.created_at,
    startedAt: row.started_at ?? null,
    completedAt: row.completed_at ?? null,
  };
}

function summaryFromRow(row: AeoSummaryRow): AeoReportSummary {
  return {
    id: row.id,
    siteOrigin: row.site_origin,
    clientLabel: row.client_label ?? '',
    accountId: row.account_id ?? null,
    orderId: row.order_id ?? null,
    // Незнакомое значение — безопасный AEO, как и у полной строки.
    profile: profileById(row.profile).id,
    status: isStatus(row.status) ? row.status : 'pending',
    score: numberOrNull(row.score),
    band: parseBand(row.band),
    progress: parseProgress(row.progress),
    attempts: nonNegativeInt(row.attempts),
    startedAt: row.started_at ?? null,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? null,
    errorCode: parseErrorCode(row.error_code),
    errorMessage: row.error_message ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Создание и чтение                                                          */
/* -------------------------------------------------------------------------- */

export interface CreateAeoReportInput {
  siteUrl: string;
  /** Нормализованный хост без схемы и www — ключ тренда и идемпотентности. */
  siteOrigin: string;
  clientLabel?: string;
  competitorUrls?: string[];
  /**
   * Аккаунт-владелец. Для клиентской заявки и админского запуска по заказу;
   * `null` — студийный прогон «с улицы».
   */
  accountId?: string | null;
  /**
   * Оплаченный заказ. Для разового AEO-отчёта UNIQUE: второй отчёт по тому же
   * заказу не создаётся, вызывающий получает существующий (`deduped: true`).
   */
  orderId?: string | null;
  /**
   * Лицо отчёта. Приходит из слага оплаченного товара (`web3-trust`) или
   * остаётся дефолтным `aeo`. Невалидное значение нормализуется в `aeo`.
   */
  profile?: AeoReportProfileId;
  /** Логин админа из `adminRequestLogin(request)` или `client` для заявки. */
  createdBy: string;
}

export interface CreateAeoReportResult {
  report: AeoReport;
  /** `true` — прогон по этому сайту уже идёт; новый не создавали. */
  deduped: boolean;
}

/** Пустые и дубли убираем, порядок сохраняем, потолок — 3. */
function normalizeCompetitors(urls: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of urls ?? []) {
    const url = raw.trim();
    if (!url) continue;
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(url);
    if (result.length >= AEO_MAX_COMPETITORS) break;
  }

  return result;
}

/**
 * Создать прогон. Идемпотентность держит уникальный частичный индекс
 * `one_active_per_site` (миграция 101): второй POST получает 23505 и читает
 * активную строку, а не запускает второй скан.
 */
export async function createAeoReport(
  input: CreateAeoReportInput,
): Promise<CreateAeoReportResult> {
  // Ключ идемпотентности нормализуем здесь, а не в роуте: если он окажется
  // пустым, insert создал бы строку с `site_origin = ''`, и второй такой запрос
  // падал бы сырым 23505 в обход обработки.
  const siteOrigin = aeoOriginKey(input.siteOrigin);
  if (!siteOrigin) {
    throw new AeoStorageError(
      'Не удалось выделить домен из адреса сайта',
      'invalid_input',
    );
  }

  const client = await requireClient();

  /*
   * Заказ — сильнее сайта: один order_id = ровно один отчёт. Проверяем до
   * вставки, чтобы вернуть существующий отчёт человеческим `deduped`, а не
   * сырым 23505. Гонку всё равно решает UNIQUE-индекс.
   */
  if (input.orderId) {
    const existingOrderReport = await findAeoReportByOrderId(input.orderId);
    if (existingOrderReport) return { report: existingOrderReport, deduped: true };
  }

  /*
   * Дедуп по сайту — только для студийных прогонов без аккаунта. Клиентские
   * pending-заявки по разным заказам не должны блокировать друг друга: каждый
   * оплаченный заказ имеет право на свой отчёт.
   */
  if (!input.accountId) {
    const active = await findActiveAeoReportByOrigin(siteOrigin);
    if (active) return { report: await readFullOrThrow(active.id), deduped: true };
  }

  const id = randomUUID();
  const { data, error } = await client
    .from(TABLE)
    .insert({
      id,
      site_url: input.siteUrl,
      site_origin: siteOrigin,
      client_label: input.clientLabel ?? '',
      account_id: input.accountId ?? null,
      order_id: input.orderId ?? null,
      status: 'pending',
      rubric_version: AEO_AUDIT_VERSION,
      report_version: AEO_REPORT_VERSION,
      profile: profileById(input.profile).id,
      competitor_urls: normalizeCompetitors(input.competitorUrls),
      progress: AEO_INITIAL_PROGRESS,
      created_by: input.createdBy,
    })
    .select('*')
    .single();

  if (error) {
    // 23505 — параллельный запрос успел первым. Для заказа побеждает
    // `order_id` (один заказ = один отчёт), для студийного прогона — сайт.
    if (error.code === '23505') {
      if (input.orderId) {
        const racedOrder = await findAeoReportByOrderId(input.orderId);
        if (racedOrder) return { report: racedOrder, deduped: true };
      }
      if (!input.accountId) {
        const raced = await findActiveAeoReportByOrigin(siteOrigin);
        if (raced) return { report: await readFullOrThrow(raced.id), deduped: true };
      }
    }
    throw storageError(error);
  }

  return { report: reportFromRow(data as AeoReportRow), deduped: false };
}

async function readFullOrThrow(id: string): Promise<AeoReport> {
  const report = await getAeoReport(id);
  if (!report) {
    throw new AeoStorageError(`AEO-отчёт ${id} исчез между запросами`, 'query_failed');
  }
  return report;
}

export async function getAeoReport(id: string): Promise<AeoReport | null> {
  if (!id) return null;
  const client = await requireClient();

  const { data, error } = await client.from(TABLE).select('*').eq('id', id).maybeSingle();
  if (error) throw storageError(error);
  return data ? reportFromRow(data as AeoReportRow) : null;
}

/**
 * Последний завершённый отчёт аккаунта — для кнопки «Открыть последний отчёт»
 * в «Моих агентах». Узкая проекция: карточке нужен только id.
 */
export async function getLatestCompletedAeoReportForAccount(
  accountId: string,
): Promise<AeoReportSummary | null> {
  if (!accountId) return null;
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('account_id', accountId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? summaryFromRow(data as AeoSummaryRow) : null;
}

/**
 * Клиентский доступ: отчёт только владельцу. `null` для чужого/несуществующего
 * id — роут отвечает 404, не подтверждая существование чужой строки.
 */
export async function getAeoReportForAccount(
  id: string,
  accountId: string,
): Promise<AeoReport | null> {
  if (!id || !accountId) return null;
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .eq('account_id', accountId)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? reportFromRow(data as AeoReportRow) : null;
}

/** Узкая проекция для опроса статуса: без тяжёлых блоков отчёта. */
export async function getAeoReportSummary(id: string): Promise<AeoReportSummary | null> {
  if (!id) return null;
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? summaryFromRow(data as AeoSummaryRow) : null;
}

/** Зафиксировать успешную отправку письма: повторный прогон не шлёт второе. */
export async function markAeoReportNotified(id: string): Promise<void> {
  if (!id) return;
  const client = await requireClient();
  const { error } = await client
    .from(TABLE)
    .update({ notified_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw storageError(error);
}

/**
 * Отчёт по оплаченному заказу. UNIQUE-индекс `aeo_reports_order_uidx` держит
 * «один заказ = один отчёт», поэтому `.maybeSingle()` здесь безопасен.
 */
export async function findAeoReportByOrderId(orderId: string): Promise<AeoReport | null> {
  if (!orderId) return null;
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select('*')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? reportFromRow(data as AeoReportRow) : null;
}

/**
 * Какие заказы аккаунта уже превратились в отчёт. Нужен заявке, чтобы выбрать
 * самый старый оплаченный и ещё не использованный заказ, не делая N запросов
 * `findAeoReportByOrderId` по каждому.
 */
export async function listAeoReportOrderIds(accountId: string): Promise<string[]> {
  if (!accountId) return [];
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select('order_id')
    .eq('account_id', accountId)
    .not('order_id', 'is', null);
  if (error) throw storageError(error);

  return (data ?? [])
    .map((row) => (row as { order_id: unknown }).order_id)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
}

/** Активный прогон по сайту: единственная строка, которую держит partial unique. */
export async function findActiveAeoReportByOrigin(
  siteOrigin: string,
): Promise<AeoReportSummary | null> {
  if (!siteOrigin) return null;
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .select(SUMMARY_COLUMNS)
    .eq('site_origin', siteOrigin)
    // Только студийные прогоны: клиентский pending по тому же сайту не должен
    // перехватывать админский «с улицы» и наоборот.
    .is('account_id', null)
    .in('status', ['pending', 'running'])
    .maybeSingle();
  if (error) throw storageError(error);
  return data ? summaryFromRow(data as AeoSummaryRow) : null;
}

export async function listAeoReportSummaries(
  options: { siteOrigin?: string; limit?: number } = {},
): Promise<AeoReportSummary[]> {
  const client = await requireClient();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);

  let query = client.from(TABLE).select(SUMMARY_COLUMNS).order('created_at', { ascending: false }).limit(limit);
  if (options.siteOrigin) query = query.eq('site_origin', options.siteOrigin);

  const { data, error } = await query;
  if (error) throw storageError(error);
  return (data ?? []).map((row) => summaryFromRow(row as AeoSummaryRow));
}

/**
 * Сколько аудитов завершено: карточке это число нужно для метрики «Ценность»
 * (`Отчётов: N`). Считаем `completed`, а не все строки: `pending`/`failed` —
 * это попытки, а не отчёты, и `valueCount` у обычных ролей тоже учитывает
 * только успешные прогоны.
 */
export async function countCompletedAeoReports(
  options: { siteOrigin?: string } = {},
): Promise<number> {
  const client = await requireClient();

  let query = client
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('status', 'completed');
  if (options.siteOrigin) query = query.eq('site_origin', options.siteOrigin);

  const { count, error } = await query;
  if (error) throw storageError(error);
  return count ?? 0;
}

/** Последний прогон по сайту (любой статус) — карточка показывает его. */
export async function latestAeoReportSummaryByOrigin(
  siteOrigin: string,
): Promise<AeoReportSummary | null> {
  if (!siteOrigin) return null;
  const rows = await listAeoReportSummaries({ siteOrigin, limit: 1 });
  return rows[0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Захват прогона                                                             */
/* -------------------------------------------------------------------------- */

type ClaimableView = Pick<AeoReport, 'status' | 'attempts' | 'startedAt'>;

/** `running` без `started_at` — тоже брошенная строка: захватывать можно. */
function isStaleRunning(report: ClaimableView, now: Date): boolean {
  const startedMs = report.startedAt ? Date.parse(report.startedAt) : Number.NaN;
  if (!Number.isFinite(startedMs)) return true;
  return now.getTime() - startedMs >= AEO_RUNNING_STALE_MS;
}

/**
 * Чистое условие «прогон можно взять в работу». Вынесено отдельно, чтобы
 * тестировать без БД: статус, попытки и время старта — единственные входы.
 *
 * - `completed`/`failed` — делать нечего;
 * - `attempts` исчерпаны — нужен человек (финализацию добивает `claimAeoReport`);
 * - `running` — чужой воркер, пока не истёк stale-таймаут;
 * - `pending` — ждём backoff после неудачи, иначе поллинг устроит цикл ретраев
 *   по мёртвому сайту и сожжёт токены пробы.
 */
export function isAeoReportClaimable(
  report: ClaimableView,
  now: Date,
  maxAttempts: number,
): boolean {
  if (report.status === 'completed' || report.status === 'failed') return false;
  if (report.attempts >= maxAttempts) return false;

  const startedMs = report.startedAt ? Date.parse(report.startedAt) : Number.NaN;
  const nowMs = now.getTime();
  const hasStarted = Number.isFinite(startedMs);

  if (report.status === 'running') {
    return !hasStarted || nowMs - startedMs >= AEO_RUNNING_STALE_MS;
  }

  if (!hasStarted) return true;

  const backoff = Math.min(
    RETRY_BACKOFF_BASE_MS * Math.max(1, report.attempts),
    RETRY_BACKOFF_MAX_MS,
  );
  return nowMs - startedMs >= backoff;
}

/**
 * Атомарный захват: pending|running → running, `attempts + 1`.
 *
 * `null` — «делать нечего»: строка завершена, занята или в backoff. Это не
 * ошибка, а сигнал вызывающему вернуть текущее состояние.
 *
 * Условие проверяет UPDATE, а предварительное чтение — только чтобы знать
 * ожидаемую версию `attempts`; Postgres перепроверит `.eq('attempts', …)`.
 */
export async function claimAeoReport(
  id: string,
  options: { now?: Date; maxAttempts?: number } = {},
): Promise<AeoReport | null> {
  const now = options.now ?? new Date();
  const maxAttempts = options.maxAttempts ?? AEO_RUN_MAX_ATTEMPTS;
  const nowIso = now.toISOString();

  const current = await getAeoReportSummary(id);
  if (!current) return null;

  const client = await requireClient();

  // Попытки исчерпаны, но строка всё ещё активна: воркер умер после последнего
  // claim и `failAeoReport` уже не вызовет. Пока строка в pending/running, её
  // держит partial unique-индекс — сайт нельзя запустить заново. Добиваем
  // финализацию здесь, иначе прогон «висит» навсегда.
  if (current.attempts >= maxAttempts) {
    // `pending` без воркера и протухший `running` одинаково осиротели: пока
    // строка активна, сайт нельзя запустить заново.
    const orphaned = current.status === 'pending' || isStaleRunning(current, now);
    if (orphaned) {
      const { error } = await client
        .from(TABLE)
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

  if (!isAeoReportClaimable(current, now, maxAttempts)) return null;

  const { data, error } = await client
    .from(TABLE)
    .update({
      status: 'running',
      attempts: current.attempts + 1,
      started_at: nowIso,
      completed_at: null,
      error_code: null,
      error_message: null,
      progress: AEO_INITIAL_PROGRESS,
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .eq('attempts', current.attempts)
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? reportFromRow(first as AeoReportRow) : null;
}

/* -------------------------------------------------------------------------- */
/* Прогресс, завершение, ошибка                                               */
/* -------------------------------------------------------------------------- */

/**
 * Обновить прогресс. Отдельный лёгкий UPDATE на границе фазы — карточка
 * опрашивает статус каждые 2 секунды и не должна тянуть весь отчёт.
 */
export async function updateAeoProgress(id: string, progress: AeoProgress): Promise<boolean> {
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .update({
      progress,
      // Heartbeat: `started_at` — это «последняя активность», а не «время claim».
      // Без него живой прогон дольше AEO_RUNNING_STALE_MS выглядит брошенным и
      // поллинг запускает второй скан параллельно с первым (двойная цена пробы).
      started_at: new Date().toISOString(),
    })
    .eq('id', id)
    .in('status', ['pending', 'running'])
    .select('id');

  if (error) throw storageError(error);
  // `false` — строку перехватили или закрыли: воркер обязан остановиться, а не
  // продолжать жечь токены пробы в чужом прогоне.
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

export interface CompleteAeoReportInput {
  score: number | null;
  band: AuditBand | null;
  clientReport: AeoClientReport;
  technicalReport: AeoTechnicalReport;
  finops: AeoFinops;
  tokensTotal: number;
  costUsd: number;
  /** Номер попытки, которую держит воркер: финиш не должен закрыть чужой claim. */
  attempts?: number;
}

/** Один UPDATE на финише: отчёт, балл, FinOps и статус меняются вместе. */
export async function completeAeoReport(
  id: string,
  input: CompleteAeoReportInput,
): Promise<AeoReport | null> {
  const client = await requireClient();
  const nowIso = new Date().toISOString();

  let query = client
    .from(TABLE)
    .update({
      status: 'completed',
      score: input.score,
      band: input.band,
      client_report: input.clientReport,
      tech_report: input.technicalReport,
      finops: input.finops,
      tokens_total: Math.max(0, Math.floor(input.tokensTotal)),
      cost_usd: Math.max(0, input.costUsd),
      progress: { phase: 'build', done: 1, total: 1 },
      completed_at: nowIso,
      error_code: null,
      error_message: null,
    })
    .eq('id', id)
    // Завершить можно только незавершённый прогон: брошенный воркер, который
    // очнулся после перехвата строки поллингом, не должен перезаписать чужой
    // результат или `failed`.
    .in('status', ['pending', 'running']);

  // Номер попытки — вторая половина замка: перехваченный прогон уже имеет
  // `attempts + 1`, и старый воркер не должен закрыть его своим отчётом.
  if (typeof input.attempts === 'number') {
    query = query.eq('attempts', input.attempts);
  }

  const { data, error } = await query.select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? reportFromRow(first as AeoReportRow) : null;
}

/**
 * Неудачная попытка: вернуть в `pending` (если попытки остались) или навсегда
 * пометить `failed`.
 *
 * `started_at` ставится заново на момент ошибки: по нему считается backoff
 * перед следующей попыткой. Иначе долгая (или повисшая) попытка сразу же
 * перехватывалась бы поллингом и жгла токены пробы в цикле.
 *
 * `error_message` обрезается: в админке нужен диагноз, а не стек.
 */
export async function failAeoReport(
  id: string,
  input: { code: AeoErrorCode; message: string; maxAttempts?: number; attempts?: number },
): Promise<AeoReport | null> {
  const maxAttempts = input.maxAttempts ?? AEO_RUN_MAX_ATTEMPTS;
  const current = await getAeoReportSummary(id);
  if (!current) return null;

  // Попытку берём у воркера, а не из свежего чтения: если строку уже перехватил
  // поллинг, `current.attempts` больше, и старый воркер не должен её закрыть.
  const attempt = typeof input.attempts === 'number' ? input.attempts : current.attempts;
  const exhausted = attempt >= maxAttempts;
  const nowIso = new Date().toISOString();
  const client = await requireClient();

  const { data, error } = await client
    .from(TABLE)
    .update({
      status: exhausted ? 'failed' : 'pending',
      error_code: input.code,
      error_message: input.message.slice(0, MAX_ERROR_LENGTH),
      completed_at: exhausted ? nowIso : null,
      started_at: nowIso,
    })
    .eq('id', id)
    .eq('attempts', attempt)
    .in('status', ['pending', 'running'])
    .select('*');

  if (error) throw storageError(error);
  const first = Array.isArray(data) ? data[0] : data;
  return first ? reportFromRow(first as AeoReportRow) : null;
}

/* -------------------------------------------------------------------------- */
/* История и бенчмарк                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Тренд по сайту: завершённые прогоны за последние `days` дней, по возрастанию.
 *
 * Один день — одна точка: повторный аудит в тот же день не должен ломать
 * график двумя подписями подряд, поэтому побеждает последний по времени.
 * Дата — UTC (`toISOString().slice(0, 10)`): сервер и график считают одинаково,
 * без зависимости от таймзоны Render.
 */
export async function getAeoHistory(
  siteOrigin: string,
  options: { days?: number; limit?: number } = {},
): Promise<AeoHistoryPoint[]> {
  const origin = aeoOriginKey(siteOrigin);
  if (!origin) return [];

  const days = Math.min(Math.max(options.days ?? 30, 1), 365);
  const limit = Math.min(Math.max(options.limit ?? 60, 1), 200);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const client = await requireClient();
  const { data, error } = await client
    .from(TABLE)
    .select('score, completed_at')
    .eq('site_origin', origin)
    .eq('status', 'completed')
    .not('score', 'is', null)
    .gte('completed_at', since)
    .order('completed_at', { ascending: true })
    .limit(limit);

  if (error) throw storageError(error);

  const byDate = new Map<string, number>();
  for (const row of data ?? []) {
    const score = numberOrNull((row as { score: unknown }).score);
    const completedAt = (row as { completed_at: unknown }).completed_at;
    if (score === null || typeof completedAt !== 'string' || completedAt.length < 10) continue;
    byDate.set(completedAt.slice(0, 10), score);
  }

  // Map.forEach вместо Array.from(map): в проекте target ниже ES2015 для
  // итерации Map, а порядок вставки здесь и есть хронология.
  const points: AeoHistoryPoint[] = [];
  byDate.forEach((score, date) => points.push({ date, score }));
  return points;
}

/* -------------------------------------------------------------------------- */
/* Бенчмарк                                                                   */
/* -------------------------------------------------------------------------- */

function percentile(sorted: readonly number[], fraction: number): number {
  const index = Math.max(0, Math.ceil(fraction * sorted.length) - 1);
  return sorted[Math.min(index, sorted.length - 1)];
}

/**
 * Перцентиль по нашим же завершённым прогонам: «ваш балл — 22-й перцентиль из
 * N сайтов». Это единственный бенчмарк, который мы можем утверждать, не выдумывая
 * цифру; при маленькой выборке честно возвращаем `null`.
 *
 * Ошибка чтения не роняет дашборд: бенчмарк — украшение, отчёт важнее.
 */
export async function getScoreBenchmark(): Promise<AeoBenchmark | null> {
  if (!(await isSupabaseReady())) return null;

  try {
    const client = await requireClient();
    const { data, error } = await client
      .from(TABLE)
      .select('score')
      .eq('status', 'completed')
      .not('score', 'is', null)
      .order('created_at', { ascending: false })
      .limit(AEO_BENCHMARK_SAMPLE);

    if (error) throw storageError(error);

    const scores = (data ?? [])
      .map((row) => numberOrNull((row as { score: unknown }).score))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);

    if (scores.length < AEO_BENCHMARK_MIN_SAMPLE) return null;

    return {
      p75: percentile(scores, 0.75),
      median: percentile(scores, 0.5),
      sampleSize: scores.length,
    };
  } catch (error) {
    console.warn(
      '[admin/aeo/reports] benchmark is unavailable:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
