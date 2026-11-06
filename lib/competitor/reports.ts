/**
 * Хранилище конкурентных отчётов (`aeo_competitor_reports`, миграция 099).
 *
 * Почему не в `aeo_checkout_sessions` JSONB-полем: сессия — платёжный реестр
 * (деньги, адрес, статус), а отчёт живёт своим жизненным циклом
 * pending → running → completed | failed, у него свои индексы и свой кэш.
 *
 * Кэш на MVP — UNIQUE (checkout_id, competitor_url): повторный GET по оплаченной
 * сессии читает строку, а не гоняет сканер. Redis в инфраструктуре нет, поэтому
 * защита от повторного сканирования держится на БД.
 *
 * Хранилище — Supabase с файловым fallback, как у остальных сторов проекта.
 * Если Supabase настроен, а таблицы нет — `CompetitorStorageError`: тихо уходить
 * в файл нельзя, иначе вебхук и поллинг увидят разные данные.
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import type { ComparisonData, CompetitorReport, CompetitorScanStatus } from './types';

const FILE_PATH =
  process.env.MONO_COMPETITOR_STORE ||
  join(process.cwd(), 'data', 'aeo-competitor-reports.json');

const MAX_FILE_REPORTS = 2000;

/** Сколько раз пробуем скан, прежде чем честно сказать «не получилось». */
export const COMPETITOR_SCAN_MAX_ATTEMPTS = 3;

/** `running` дольше этого — брошенный воркер: строку можно перехватить. */
export const COMPETITOR_RUNNING_STALE_MS = 10 * 60_000;

/** База backoff между попытками: 30с, 60с, 120с (потолок — 5 мин). */
const RETRY_BACKOFF_BASE_MS = 30_000;
const RETRY_BACKOFF_MAX_MS = 5 * 60_000;

export class CompetitorStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompetitorStorageError';
  }
}

function storageError(error: { message?: string; code?: string }): CompetitorStorageError {
  const message = error.message || 'Не удалось прочитать хранилище конкурентных отчётов';

  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    /does not exist|schema cache|column .*does not exist/i.test(message)
  ) {
    return new CompetitorStorageError(
      `${message} — выполните supabase/migrations/099_aeo_competitor_reports.sql`,
    );
  }
  return new CompetitorStorageError(message);
}

function isScanStatus(value: unknown): value is CompetitorScanStatus {
  return value === 'pending' || value === 'running' || value === 'completed' || value === 'failed';
}

function parseComparison(value: unknown): ComparisonData | null {
  if (!value || typeof value !== 'object') return null;
  // JSONB возвращает объект; файловый стор — тоже. Строку разбираем на случай
  // старых дампов, где jsonb пришёл текстом.
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as ComparisonData;
    } catch {
      return null;
    }
  }
  return value as ComparisonData;
}

function toIso(value: string | null | undefined): string | null {
  return value ? value : null;
}

/* -------------------------------------------------------------------------- */
/* Supabase row mapping                                                       */
/* -------------------------------------------------------------------------- */

interface CompetitorRow {
  id: string;
  checkout_id: string;
  audit_session_id: string | null;
  audit_url: string | null;
  user_score: number | null;
  competitor_url: string;
  competitor_score: number | null;
  comparison_data: unknown;
  scan_status: string;
  scan_attempts: number | string | null;
  scan_error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

function reportFromRow(row: CompetitorRow): CompetitorReport {
  return {
    id: row.id,
    checkoutId: row.checkout_id,
    auditSessionId: row.audit_session_id ?? null,
    auditUrl: row.audit_url ?? null,
    userScore: row.user_score === null || row.user_score === undefined ? null : Number(row.user_score),
    competitorUrl: row.competitor_url,
    competitorScore:
      row.competitor_score === null || row.competitor_score === undefined
        ? null
        : Number(row.competitor_score),
    comparisonData: parseComparison(row.comparison_data),
    scanStatus: isScanStatus(row.scan_status) ? row.scan_status : 'pending',
    scanAttempts: Number(row.scan_attempts) || 0,
    scanError: row.scan_error ?? null,
    createdAt: row.created_at,
    startedAt: toIso(row.started_at),
    completedAt: toIso(row.completed_at),
  };
}

/* -------------------------------------------------------------------------- */
/* Файловый fallback                                                          */
/* -------------------------------------------------------------------------- */

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileReports(): CompetitorReport[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as CompetitorReport[]) : [];
  } catch (error) {
    console.warn(
      '[competitor/reports] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFileReports(reports: CompetitorReport[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(reports, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

function mutate<T>(change: (reports: CompetitorReport[]) => T): Promise<T> {
  const result = writeQueue.then(() => {
    const reports = readFileReports();
    const value = change(reports);
    writeFileReports(reports.slice(-MAX_FILE_REPORTS));
    return value;
  });
  writeQueue = result.catch(() => undefined);
  return result;
}

/* -------------------------------------------------------------------------- */
/* CRUD                                                                       */
/* -------------------------------------------------------------------------- */

export interface EnsureCompetitorReportInput {
  checkoutId: string;
  competitorUrl: string;
  auditSessionId?: string | null;
  auditUrl?: string | null;
  userScore?: number | null;
}

/**
 * Идемпотентная выдача строки отчёта: create-if-absent.
 *
 * Гонка «вебхук и первый GET одновременно» разрешается UNIQUE-констрейнтом:
 * проигравший insert получает 23505 и дочитывает существующую строку.
 */
export async function ensureCompetitorReport(
  input: EnsureCompetitorReportInput,
): Promise<CompetitorReport> {
  const existing = await findCompetitorReportByCheckout(input.checkoutId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const report: CompetitorReport = {
    id: randomUUID(),
    checkoutId: input.checkoutId,
    auditSessionId: input.auditSessionId ?? null,
    auditUrl: input.auditUrl ?? null,
    userScore: typeof input.userScore === 'number' ? input.userScore : null,
    competitorUrl: input.competitorUrl,
    competitorScore: null,
    comparisonData: null,
    scanStatus: 'pending',
    scanAttempts: 0,
    scanError: null,
    createdAt: now,
    startedAt: null,
    completedAt: null,
  };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_competitor_reports')
      .insert({
        id: report.id,
        checkout_id: report.checkoutId,
        audit_session_id: report.auditSessionId,
        audit_url: report.auditUrl,
        user_score: report.userScore,
        competitor_url: report.competitorUrl,
        scan_status: report.scanStatus,
      })
      .select('*')
      .single();

    if (error) {
      // 23505 — строку уже создал параллельный запрос. Это не ошибка: читаем.
      if (error.code === '23505') {
        const raced = await findCompetitorReportByCheckout(input.checkoutId);
        if (raced) return raced;
      }
      throw storageError(error);
    }
    return reportFromRow(data as CompetitorRow);
  }

  return mutate((reports) => {
    const raced = reports.find((item) => item.checkoutId === input.checkoutId);
    if (raced) return { ...raced };
    reports.push(report);
    return { ...report };
  });
}

export async function findCompetitorReportByCheckout(
  checkoutId: string,
): Promise<CompetitorReport | null> {
  if (!checkoutId) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_competitor_reports')
      .select('*')
      .eq('checkout_id', checkoutId)
      .maybeSingle();
    if (error) throw storageError(error);
    return data ? reportFromRow(data as CompetitorRow) : null;
  }

  return readFileReports().find((item) => item.checkoutId === checkoutId) ?? null;
}

/* -------------------------------------------------------------------------- */
/* Захват скана                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Чистое условие «скан можно взять в работу». Вынесено из claim, чтобы
 * тестировать без БД: статус, попытки и backoff — единственные входы.
 *
 * - `completed` — сканировать нечего;
 * - `failed` — попытки исчерпаны, нужен человек;
 * - `running` — чужой воркер, пока не истёк stale-таймаут;
 * - `pending` — ждём backoff после неудачной попытки (иначе GET-поллинг устроит
 *   цикл ретраев по мёртвому сайту).
 */
export function isScanClaimable(
  report: CompetitorReport,
  now: Date,
  maxAttempts: number,
): boolean {
  if (report.scanStatus === 'completed' || report.scanStatus === 'failed') return false;
  if (report.scanAttempts >= maxAttempts) return false;

  const startedAt = report.startedAt ? Date.parse(report.startedAt) : Number.NaN;
  const startedMs = Number.isFinite(startedAt) ? startedAt : 0;
  const nowMs = now.getTime();

  if (report.scanStatus === 'running') {
    return nowMs - startedMs >= COMPETITOR_RUNNING_STALE_MS;
  }

  if (!Number.isFinite(startedAt)) return true;
  const backoff = Math.min(
    RETRY_BACKOFF_BASE_MS * Math.max(1, report.scanAttempts),
    RETRY_BACKOFF_MAX_MS,
  );
  return nowMs - startedMs >= backoff;
}

/**
 * Атомарный захват: pending/running → running, `scan_attempts + 1`.
 *
 * null — «делать нечего»: строка уже завершена, занята или в backoff. Это не
 * ошибка, а сигнал вызывающему вернуть текущее состояние.
 */
export async function claimCompetitorScan(
  id: string,
  options: { now?: Date; maxAttempts?: number } = {},
): Promise<CompetitorReport | null> {
  const now = options.now ?? new Date();
  const maxAttempts = options.maxAttempts ?? COMPETITOR_SCAN_MAX_ATTEMPTS;
  const nowIso = now.toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    // Предварительное чтение — только для проверки условия. Решает UPDATE:
    // его WHERE проверяется Postgres-ом заново, поэтому гонка безопасна.
    const current = await findById(id);
    if (!current || !isScanClaimable(current, now, maxAttempts)) return null;

    const { data, error } = await client
      .from('aeo_competitor_reports')
      .update({
        scan_status: 'running',
        scan_attempts: current.scanAttempts + 1,
        started_at: nowIso,
        scan_error: null,
      })
      .eq('id', id)
      .in('scan_status', ['pending', 'running'])
      .eq('scan_attempts', current.scanAttempts)
      .select('*');

    if (error) throw storageError(error);
    const first = Array.isArray(data) ? data[0] : data;
    return first ? reportFromRow(first as CompetitorRow) : null;
  }

  return mutate((reports) => {
    const found = reports.find((item) => item.id === id);
    if (!found || !isScanClaimable(found, now, maxAttempts)) return null;

    found.scanStatus = 'running';
    found.scanAttempts += 1;
    found.startedAt = nowIso;
    found.scanError = null;
    return { ...found };
  });
}

async function findById(id: string): Promise<CompetitorReport | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_competitor_reports')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw storageError(error);
    return data ? reportFromRow(data as CompetitorRow) : null;
  }
  return readFileReports().find((item) => item.id === id) ?? null;
}

/* -------------------------------------------------------------------------- */
/* Завершение и ошибка                                                        */
/* -------------------------------------------------------------------------- */

export interface CompleteCompetitorReportInput {
  competitorScore: number | null;
  comparisonData: ComparisonData;
  userScore?: number | null;
}

export async function completeCompetitorReport(
  id: string,
  input: CompleteCompetitorReportInput,
): Promise<CompetitorReport | null> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    competitor_score: input.competitorScore,
    comparison_data: input.comparisonData,
    scan_status: 'completed',
    scan_error: null,
    completed_at: nowIso,
  };
  if (typeof input.userScore === 'number') patch.user_score = input.userScore;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_competitor_reports')
      .update(patch)
      .eq('id', id)
      .select('*');
    if (error) throw storageError(error);
    const first = Array.isArray(data) ? data[0] : data;
    return first ? reportFromRow(first as CompetitorRow) : null;
  }

  return mutate((reports) => {
    const found = reports.find((item) => item.id === id);
    if (!found) return null;
    found.competitorScore = input.competitorScore;
    found.comparisonData = input.comparisonData;
    found.scanStatus = 'completed';
    found.scanError = null;
    found.completedAt = nowIso;
    if (typeof input.userScore === 'number') found.userScore = input.userScore;
    return { ...found };
  });
}

/**
 * Неудачная попытка: вернуть строку в pending (если попытки остались) или
 * пометить failed навсегда.
 *
 * `started_at` НЕ сбрасывается: по нему считается backoff перед следующей
 * попыткой. `scan_error` обрезается — в админку и логи не должно попадать
 * больше, чем нужно для диагноза.
 */
export async function failCompetitorReport(
  id: string,
  input: { error: string; maxAttempts?: number },
): Promise<CompetitorReport | null> {
  const maxAttempts = input.maxAttempts ?? COMPETITOR_SCAN_MAX_ATTEMPTS;
  const message = input.error.slice(0, 500);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CompetitorStorageError('Supabase не настроен');

    const current = await findById(id);
    if (!current) return null;

    const exhausted = current.scanAttempts >= maxAttempts;
    const { data, error } = await client
      .from('aeo_competitor_reports')
      .update({
        scan_status: exhausted ? 'failed' : 'pending',
        scan_error: message,
        completed_at: exhausted ? new Date().toISOString() : null,
      })
      .eq('id', id)
      .select('*');

    if (error) throw storageError(error);
    const first = Array.isArray(data) ? data[0] : data;
    return first ? reportFromRow(first as CompetitorRow) : null;
  }

  return mutate((reports) => {
    const found = reports.find((item) => item.id === id);
    if (!found) return null;

    const exhausted = found.scanAttempts >= maxAttempts;
    found.scanStatus = exhausted ? 'failed' : 'pending';
    found.scanError = message;
    found.completedAt = exhausted ? new Date().toISOString() : null;
    return { ...found };
  });
}
