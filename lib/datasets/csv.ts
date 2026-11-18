/**
 * CSV микро-датасета — витрина для B2B-клиента.
 *
 * Семь колонок: шесть из брифа плюс `Status`, без которого `Error` в числовой
 * колонке нельзя ни отсортировать, ни отфильтровать в Excel. `Error` и `n/a`
 * различаются осознанно: `Error` — сайт не ответил или ответил ошибкой, `n/a` —
 * ответил, но балла нет (JS-каркас, пустая главная, не измеряли B2A).
 *
 * BOM обязателен: без него Excel на Windows показывает кириллицу в Company Name
 * кракозябрами. Разделитель строк — CRLF внутри `csvTable`.
 */

import { csvTable } from '@/lib/csv';

import {
  b2aReady,
  missingJsonLd,
  missingLlmsTxt,
  totalScoreCell,
} from './row';
import type { DatasetSiteResult } from './types';

export const DATASET_CSV_BOM = '\uFEFF';

export const DATASET_CSV_HEADER = [
  'URL',
  'Company Name',
  'Total Score',
  'Missing llms.txt',
  'Missing JSON-LD',
  'B2A Ready',
  'Status',
] as const;

export function datasetCsv(rows: readonly DatasetSiteResult[]): string {
  const body = rows.map((row) => [
    row.finalUrl ?? row.requestedUrl ?? row.inputUrl,
    row.company?.name ?? '',
    totalScoreCell(row),
    missingLlmsTxt(row),
    missingJsonLd(row),
    b2aReady(row),
    row.status,
  ]);

  return `${DATASET_CSV_BOM}${csvTable([DATASET_CSV_HEADER, ...body])}`;
}
