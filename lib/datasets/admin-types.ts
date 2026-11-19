/**
 * Изоморфный контракт админского микро-датасета.
 *
 * Клиентская панель импортирует только эти типы, поэтому здесь нет ни Supabase,
 * ни `node:` — иначе они попали бы в бандл. Серверные функции лежат в
 * `lib/datasets/reports.ts` и `lib/datasets/admin-run.ts`.
 */

import type { AuditBand } from '@/lib/aeo-audit/types';

import type { DatasetMeta, DatasetSiteResult, DatasetSummary } from './types';

export type AdminDatasetStatus = 'pending' | 'running' | 'completed' | 'failed';

export type AdminDatasetErrorCode =
  | 'input_invalid'
  | 'storage'
  | 'timeout'
  | 'internal'
  /** Прогон отменён человеком: статус `failed`, но это не ошибка сканера. */
  | 'canceled';

/** Сколько сайтов уже обработано и с каким исходом. */
export interface AdminDatasetProgress {
  done: number;
  total: number;
  readable: number;
  jsRendered: number;
  errored: number;
}

/** Строка списка `/admin/datasets`: без тяжёлых `meta`/`summary`/сайтов. */
export interface AdminDatasetSummary {
  id: string;
  niche: string;
  slug: string;
  status: AdminDatasetStatus;
  b2a: boolean;
  concurrency: number;
  totalUrls: number;
  processed: number;
  readable: number;
  jsRendered: number;
  errored: number;
  averageScore: number | null;
  medianScore: number | null;
  bands: Record<AuditBand, number>;
  progress: AdminDatasetProgress;
  errorCode: AdminDatasetErrorCode | null;
  errorMessage: string | null;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

/** Полный датасет: заголовок + итоговый индекс + строки сайтов. */
export interface AdminDatasetDetail extends AdminDatasetSummary {
  meta: DatasetMeta | null;
  summary: DatasetSummary | null;
  sites: DatasetSiteResult[];
}

export interface CreateAdminDatasetInput {
  niche: string;
  /** Список URL текстом, по одному в строке; формат — как у CLI. */
  urls: string;
  b2a?: boolean;
  concurrency?: number;
}

export interface AdminDatasetInputWarning {
  line: number;
  raw: string;
  message: string;
}

export interface AdminDatasetInputSkip {
  line: number;
  raw: string;
  reason: 'comment' | 'duplicate';
}

export type CreateAdminDatasetResult =
  | {
      ok: true;
      dataset: AdminDatasetSummary;
      warnings: AdminDatasetInputWarning[];
      skipped: AdminDatasetInputSkip[];
    }
  | { ok: false; error: string; code?: string; status?: number; unavailable?: boolean };

export type AdminDatasetListResult =
  | { ok: true; datasets: AdminDatasetSummary[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export type AdminDatasetDetailResult =
  | { ok: true; dataset: AdminDatasetDetail }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Отменённый прогон живёт в статусе `failed` с кодом `canceled`: отдельное
 * значение статуса потребовало бы миграции ради одного UI-состояния, а
 * семантика «не completed и не удалось само» уже покрыта кодом ошибки.
 */
export function isCanceledDataset(
  dataset: Pick<AdminDatasetSummary, 'status' | 'errorCode'>,
): boolean {
  return dataset.status === 'failed' && dataset.errorCode === 'canceled';
}
