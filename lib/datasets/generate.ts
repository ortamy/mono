/**
 * Оркестрация микро-датасета: входной файл → строки → сводка.
 *
 * Сеть сюда не входит: сканер подаётся параметром `scan`. Поэтому генератор
 * проверяется тестами с фейковым сканером (без DNS и без чужих сайтов), а CLI
 * подставляет `(url, opts) => runAeoScan(url, opts)`.
 *
 * Ретраи ограничены одним классом ошибок — транспортом:
 *   • исключение библиотеки только про DNS (`Не удалось разрешить домен`) —
 *     транзиентное, повторяем;
 *   • битый/приватный URL — нет: повтор не изменит результат;
 *   • `js_rendered` и HTTP 4xx — нет: результат детерминирован.
 */

import { B2A_VERSION } from '@/lib/aeo-audit/b2a';
import { AEO_AUDIT_VERSION } from '@/lib/aeo-audit/rubric';
import type { AeoScanResult } from '@/lib/aeo-audit/run';
import { IntegrationUrlError } from '@/lib/integrations/url';

import { parseUrlFile } from './parse-input';
import { mapWithConcurrency } from './pool';
import { rowFromError, rowFromScan } from './row';
import { nicheSlug } from './slug';
import { summarizeDataset } from './summary';
import {
  B2A_READY_THRESHOLD,
  DATASET_SCHEMA_VERSION,
  MIN_READABLE_FOR_INDEX,
  type DatasetErrorCode,
  type DatasetInputEntry,
  type DatasetMeta,
  type DatasetResult,
  type DatasetSiteResult,
} from './types';

/** Сканер сайта: единственная сетевая точка, подменяется в тестах. */
export type ScanSite = (
  url: string,
  options: { b2a: boolean },
) => Promise<AeoScanResult>;

export interface GenerateDatasetOptions {
  niche: string;
  rawInput: string;
  inputFile: string;
  /** Переопределение слага файла; по умолчанию — транслит ниши. */
  slug?: string;
  /** Фиксируем время в тестах; по умолчанию — текущее. */
  generatedAt?: string;
  inputHash?: string | null;
  concurrency?: number;
  b2a?: boolean;
  retries?: number;
  retryDelayMs?: number;
  /** Проверить только первые N URL: быстрый смоук на реальной сети. */
  limit?: number;
  scan: ScanSite;
  /**
   * Колбэк после каждого сайта. `async` разрешён: админский воркер сохраняет
   * строку в БД до того, как возьмёт следующую, и прогресс не теряется при
   * падении процесса.
   */
  onSiteDone?: (row: DatasetSiteResult, done: number, total: number) => void | Promise<void>;
}

interface RetrySettings {
  b2a: boolean;
  retries: number;
  retryDelayMs: number;
}

const DEFAULT_CONCURRENCY = 5;
const MAX_CONCURRENCY = 10;
const DEFAULT_RETRIES = 1;
const MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 1_500;
const MAX_ERROR_MESSAGE = 300;

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(
    0,
    MAX_ERROR_MESSAGE,
  );
}

/**
 * Классификация исключения сканера. Библиотека бросает только URL-ошибки
 * (`IntegrationUrlError`); всё остальное — наша внутренняя проблема.
 */
function classifyThrownError(error: unknown): DatasetErrorCode {
  if (error instanceof IntegrationUrlError) return 'input_error';

  const message = errorMessageOf(error);
  if (/timeout|aborted|ETIMEDOUT|ECONNRESET|ENOTFOUND|fetch failed/i.test(message)) {
    return 'transport';
  }
  return 'internal';
}

/** Повторяем только транзиентный DNS: остальные ошибки URL детерминированы. */
function isRetryableThrown(error: unknown): boolean {
  return error instanceof IntegrationUrlError && /домен/i.test(error.message);
}

/**
 * Скан с ретраями. Транспортный провал — это `readable: false` при
 * `httpStatus = 0` (сайт не ответил вообще). HTTP 4xx сюда не попадает, поэтому
 * заблокировавший бота сайт не сканируется повторно.
 */
async function scanWithRetry(
  scan: ScanSite,
  entry: DatasetInputEntry,
  settings: RetrySettings,
): Promise<AeoScanResult> {
  let attempt = 0;

  for (;;) {
    try {
      const result = await scan(entry.raw, { b2a: settings.b2a });
      const transportFailure =
        !result.response.readable && result.response.meta.httpStatus === 0;

      if (transportFailure && attempt < settings.retries) {
        attempt += 1;
        await delay(settings.retryDelayMs);
        continue;
      }

      return result;
    } catch (error) {
      if (attempt < settings.retries && isRetryableThrown(error)) {
        attempt += 1;
        await delay(settings.retryDelayMs);
        continue;
      }
      throw error;
    }
  }
}

export async function generateDataset(
  options: GenerateDatasetOptions,
): Promise<DatasetResult> {
  const parsed = parseUrlFile(options.rawInput);
  const concurrency = clampInteger(
    options.concurrency ?? DEFAULT_CONCURRENCY,
    1,
    MAX_CONCURRENCY,
  );
  const b2a = options.b2a ?? true;
  const retries = clampInteger(options.retries ?? DEFAULT_RETRIES, 0, MAX_RETRIES);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const settings: RetrySettings = { b2a, retries, retryDelayMs };

  // `--limit` — инструмент разработчика: проверяем первые N строк, не меняя
  // остальные части отчёта (skipped/warnings считаются по всему файлу).
  const limit =
    options.limit && options.limit > 0
      ? Math.min(Math.floor(options.limit), parsed.entries.length)
      : 0;
  const entries = limit > 0 ? parsed.entries.slice(0, limit) : parsed.entries;

  const total = entries.length;
  let done = 0;

  const sites = await mapWithConcurrency(
    entries,
    concurrency,
    async (entry) => {
      const startedAt = Date.now();
      let row: DatasetSiteResult;

      try {
        const scan = await scanWithRetry(options.scan, entry, settings);
        row = rowFromScan(entry, scan, Date.now() - startedAt);
      } catch (error) {
        row = rowFromError(
          entry,
          classifyThrownError(error),
          errorMessageOf(error),
          Date.now() - startedAt,
        );
      }

      done += 1;
      await options.onSiteDone?.(row, done, total);
      return row;
    },
  );

  const summary = summarizeDataset(sites);

  const meta: DatasetMeta = {
    schemaVersion: DATASET_SCHEMA_VERSION,
    niche: options.niche,
    slug: nicheSlug(options.slug ?? options.niche),
    title: `AEO Readiness Index for ${options.niche}`,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    inputFile: options.inputFile,
    inputHash: options.inputHash ?? null,
    versions: {
      aeo: AEO_AUDIT_VERSION,
      b2a: B2A_VERSION,
      dataset: DATASET_SCHEMA_VERSION,
    },
    options: { concurrency, b2a, retries },
    thresholds: {
      b2aReady: B2A_READY_THRESHOLD,
      minReadableForIndex: MIN_READABLE_FOR_INDEX,
    },
    sample: {
      urls: sites.length,
      readable: summary.ok,
      unreadable: summary.unreadable,
      jsRendered: summary.jsRendered,
      errored: summary.errors,
      skipped: parsed.skipped.length,
    },
  };

  return {
    meta,
    summary,
    sites,
    skipped: parsed.skipped,
    warnings: parsed.warnings,
  };
}
