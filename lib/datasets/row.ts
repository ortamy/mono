/**
 * Строка датасета из результата скана: три производных «Yes/No» и проекция фактов.
 *
 * Здесь нет сети и таймеров (`durationMs` приходит снаружи), поэтому правила
 * легко проверить фикстурами. Правила — не косметика, а обещание честности:
 *   • `Error` — только транспорт/HTTP: `Timeout`, `DNS`, `HTTP 404`. Сайт, который
 *     ответил, но не читается (JS-каркас), получает `n/a`, а не `Error`: мы не
 *     знаем его балла, и ноль здесь был бы выдумкой;
 *   • `Missing llms.txt` — по фактическому ответу `/llms.txt`: `ok` → No,
 *     любой HTTP-статус → Yes (файла нет/не тот content-type), сеть (`0`) → n/a;
 *   • `Missing JSON-LD` — только для читаемой главной: нечитаемый HTML не даёт
 *     права утверждать, что разметки нет;
 *   • `B2A Ready` — порог 60 из `types.ts`, `n/a` если B2A не измерялся.
 */

import type { AeoScanResult } from '@/lib/aeo-audit/run';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { companyNameFromFacts } from '@/lib/site-facts/company-name';
import type { SiteFacts } from '@/lib/site-facts/types';

import {
  B2A_READY_THRESHOLD,
  type DatasetErrorCode,
  type DatasetFactsProjection,
  type DatasetInputEntry,
  type DatasetSiteResult,
  type DatasetStatus,
} from './types';

/** Проекция фактов: всё, что нужно отчёту, но без сырых `.text`-полей. */
export function projectFacts(facts: SiteFacts): DatasetFactsProjection {
  return {
    origin: facts.origin,
    fetchedAt: facts.fetchedAt,
    status: facts.status,
    ok: facts.ok,
    title: facts.title,
    description: facts.description,
    siteName: facts.siteName ?? '',
    h1: facts.h1,
    h1Count: facts.h1Count,
    headings: facts.headings.slice(0, 20).map(({ level, text }) => ({ level, text })),
    lang: facts.lang,
    canonical: facts.canonical,
    wordCount: facts.wordCount,
    images: { total: facts.imagesTotal, withAlt: facts.imagesWithAlt },
    jsonLd: {
      blocks: facts.jsonLd.blocks,
      types: facts.jsonLd.types.slice(0, 40),
      invalidBlocks: facts.jsonLd.invalidBlocks,
      hasFaqPage: facts.jsonLd.hasFaqPage,
      hasSameAs: facts.jsonLd.hasSameAs,
      organization: facts.jsonLd.organization ?? null,
      faqPairs: (facts.jsonLd.faqPairs ?? []).slice(0, 8),
    },
    llmsTxt: {
      ok: facts.llmsTxt.ok,
      status: facts.llmsTxt.status,
      chars: facts.llmsTxt.chars,
    },
    robots: {
      ok: facts.robots.ok,
      status: facts.robots.status,
      sitemapLine: facts.robots.sitemapLine,
      blockedBots: facts.robots.blockedBots.slice(0, 10),
    },
    sitemap: {
      ok: facts.sitemap.ok,
      status: facts.sitemap.status,
      urls: facts.sitemap.urls,
    },
    noindex: facts.noindex,
    reviewsSignal: facts.reviewsSignal,
    contactLinks: facts.contactLinks,
    socialLinks: facts.socialLinks,
    jsRendered: facts.jsRendered,
    truncated: facts.truncated,
  };
}

/**
 * Статус читаемости → статус строки.
 *
 * HTTP-ошибка (404/403/5xx) и отсутствие ответа — `error`: строку нельзя
 * сравнивать с оценёнными сайтами. Ответ 200 без текста — `unreadable`.
 */
function classifyReadFailure(audit: AuditResponse): {
  status: Extract<DatasetStatus, 'unreadable' | 'js_rendered' | 'error'>;
  code: DatasetErrorCode;
} {
  if (audit.error === 'js_rendered') {
    return { status: 'js_rendered', code: 'js_rendered' };
  }

  const httpStatus = audit.meta.httpStatus;
  if (httpStatus === 0) return { status: 'error', code: 'transport' };
  if (httpStatus >= 400) return { status: 'error', code: 'http_error' };

  return { status: 'unreadable', code: 'unreadable' };
}

function scanErrorMessage(audit: AuditResponse, facts: SiteFacts): string | null {
  if (facts.error) return facts.error;
  if (audit.error === 'js_rendered') return 'HTML is JS-rendered';
  return audit.error ?? null;
}

export function rowFromScan(
  entry: DatasetInputEntry,
  scan: AeoScanResult,
  durationMs: number,
): DatasetSiteResult {
  // B2A живёт внутри `AuditResponse`; вынимаем его в отдельное поле, чтобы
  // JSON не дублировал отчёт и 24 проверки читались как один объект.
  const { b2a, ...audit } = scan.response;

  const failure = audit.readable ? null : classifyReadFailure(audit);
  const status: DatasetStatus = failure ? failure.status : 'ok';
  const readable = status === 'ok';
  const facts = projectFacts(scan.facts);

  return {
    line: entry.line,
    inputUrl: entry.raw,
    requestedUrl: audit.url.requested,
    finalUrl: audit.url.final,
    status,
    errorCode: failure?.code ?? null,
    errorMessage: readable ? null : scanErrorMessage(audit, scan.facts),
    company: scan.facts.ok
      ? companyNameFromFacts(scan.facts, { domainFallback: false })
      : null,
    score: readable ? audit.score : null,
    band: readable ? audit.band : null,
    audit,
    b2a: b2a ?? null,
    facts,
    durationMs,
  };
}

export function rowFromError(
  entry: DatasetInputEntry,
  errorCode: DatasetErrorCode,
  errorMessage: string,
  durationMs: number,
): DatasetSiteResult {
  return {
    line: entry.line,
    inputUrl: entry.raw,
    requestedUrl: null,
    finalUrl: null,
    status: 'error',
    errorCode,
    errorMessage,
    company: null,
    score: null,
    band: null,
    audit: null,
    b2a: null,
    facts: null,
    durationMs,
  };
}

/* -------------------------------------------------------------------------- */
/* Ячейки CSV                                                                 */
/* -------------------------------------------------------------------------- */

/** Total Score: число, `Error` (транспорт/HTTP) или `n/a` (не измерили). */
export function totalScoreCell(row: DatasetSiteResult): string {
  if (row.status === 'error') return 'Error';
  if (row.status !== 'ok' || typeof row.score !== 'number') return 'n/a';
  return String(row.score);
}

export function missingLlmsTxt(row: DatasetSiteResult): 'Yes' | 'No' | 'n/a' {
  if (!row.facts) return 'n/a';
  if (row.facts.llmsTxt.ok) return 'No';
  // `0` — сеть/таймаут: утверждать «файла нет» нельзя.
  return row.facts.llmsTxt.status > 0 ? 'Yes' : 'n/a';
}

export function missingJsonLd(row: DatasetSiteResult): 'Yes' | 'No' | 'n/a' {
  // Только читаемая главная: у JS-каркаса и 404 разметку не проверить.
  if (!row.facts || row.status !== 'ok') return 'n/a';
  const validBlocks = row.facts.jsonLd.blocks - row.facts.jsonLd.invalidBlocks;
  return validBlocks > 0 ? 'No' : 'Yes';
}

export function b2aReady(row: DatasetSiteResult): 'Yes' | 'No' | 'n/a' {
  if (row.status !== 'ok' || !row.b2a || row.b2a.score === null) return 'n/a';
  return row.b2a.score >= B2A_READY_THRESHOLD ? 'Yes' : 'No';
}
