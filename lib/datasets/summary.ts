/**
 * Сводка по датасету — то, из чего потом собирается «AEO Readiness Index».
 *
 * Главное правило: знаменатель — только измеренные сайты. `Error` и `n/a` не
 * входят ни в средний балл, ни в доли «missing». Иначе пять недоступных сайтов
 * выглядели бы как «пять сайтов без llms.txt» и занижали всю нишу.
 *
 * Модуль чистый: считает по уже собранным строкам, без сети и времени.
 */

import type { AuditBand, AuditCheckId } from '@/lib/aeo-audit/types';

import { b2aReady, missingJsonLd, missingLlmsTxt } from './row';
import type { DatasetSiteResult, DatasetSummary } from './types';

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  const left = sorted[middle - 1] ?? 0;
  const right = sorted[middle] ?? 0;
  return (left + right) / 2;
}

export function summarizeDataset(rows: readonly DatasetSiteResult[]): DatasetSummary {
  const okRows = rows.filter((row) => row.status === 'ok');
  const scores = okRows
    .map((row) => row.score)
    .filter((score): score is number => typeof score === 'number');

  const bands: Record<AuditBand, number> = {
    critical: 0,
    watch: 0,
    stable: 0,
    strong: 0,
  };
  for (const row of okRows) {
    if (row.band) bands[row.band] += 1;
  }

  let missingLlms = 0;
  let measuredLlms = 0;
  let missingJson = 0;
  let measuredJson = 0;
  let b2aYes = 0;
  let measuredB2a = 0;

  for (const row of rows) {
    const llms = missingLlmsTxt(row);
    if (llms !== 'n/a') {
      measuredLlms += 1;
      if (llms === 'Yes') missingLlms += 1;
    }

    const jsonLd = missingJsonLd(row);
    if (jsonLd !== 'n/a') {
      measuredJson += 1;
      if (jsonLd === 'Yes') missingJson += 1;
    }

    const ready = b2aReady(row);
    if (ready !== 'n/a') {
      measuredB2a += 1;
      if (ready === 'Yes') b2aYes += 1;
    }
  }

  const lost = new Map<AuditCheckId, { sites: number; points: number }>();
  for (const row of okRows) {
    for (const check of row.audit?.checks ?? []) {
      const points = check.weight - check.points;
      if (points <= 0) continue;
      const entry = lost.get(check.id) ?? { sites: 0, points: 0 };
      entry.sites += 1;
      entry.points += points;
      lost.set(check.id, entry);
    }
  }

  const topLostChecks = Array.from(lost.entries())
    .map(([id, value]) => ({ id, sites: value.sites, points: value.points }))
    .sort(
      (left, right) =>
        right.points - left.points ||
        right.sites - left.sites ||
        left.id.localeCompare(right.id),
    )
    .slice(0, 5);

  return {
    sites: rows.length,
    ok: okRows.length,
    unreadable: rows.filter((row) => row.status === 'unreadable').length,
    jsRendered: rows.filter((row) => row.status === 'js_rendered').length,
    errors: rows.filter((row) => row.status === 'error').length,
    score: {
      average:
        scores.length > 0
          ? round1(scores.reduce((sum, score) => sum + score, 0) / scores.length)
          : null,
      median: scores.length > 0 ? round1(median(scores)) : null,
      min: scores.length > 0 ? Math.min(...scores) : null,
      max: scores.length > 0 ? Math.max(...scores) : null,
    },
    bands,
    missingLlmsTxt: missingLlms,
    missingJsonLd: missingJson,
    b2aReady: b2aYes,
    measured: {
      llmsTxt: measuredLlms,
      jsonLd: measuredJson,
      b2a: measuredB2a,
    },
    topLostChecks,
    cappedSites: okRows.filter((row) => row.audit?.meta.cap !== undefined).length,
  };
}
