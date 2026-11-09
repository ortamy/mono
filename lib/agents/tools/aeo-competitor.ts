/**
 * Два AEO-аудита для Competitor Hook: сайт проспекта и сайт конкурента.
 *
 * Почему `runAeoAudit`, а не `fetchAeoAudit`-снимок: снимок даёт факты для
 * текста, но не балл. Сравнивать «мой 64» и «его 72» можно только одной
 * рубрикой, поэтому оба числа считает `lib/aeo-audit/rubric.ts` — тот же код,
 * что в публичном аудите и в платном конкурентном отчёте.
 *
 * Сеть изолирована здесь и никогда не бросает: непрочитанный сайт — это
 * отсутствие сравнения, а не 502 из-за необязательного усиления письма.
 */

import { runAeoAudit } from '@/lib/aeo-audit/run';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { isSameSite, normalizeCompetitorUrl } from '@/lib/competitor/url';

import {
  classifyCompetitorScenario,
  renderCompetitorComparison,
  type CompetitorScenarioId,
} from '../competitor-hook';

export interface CompetitorComparison {
  /** Готовый блок `COMPETITOR_COMPARISON` для промпта. */
  block: string;
  targetScore: number;
  competitorScore: number;
  scenario: CompetitorScenarioId;
  /** Хост конкурента для лога: баллы без содержимого страниц. */
  competitorHost: string;
}

/** Хост без `www.` — только для строки лога. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'invalid-url';
  }
}

function logSkipped(reason: string): void {
  console.warn('[agents/aeo-competitor] comparison skipped:', reason);
}

/**
 * Сравнение баллов или `null`.
 *
 * `null` — штатный исход: админ не заполнил поле, адрес не похож на публичный
 * сайт, конкурент совпадает с проспектом или один из аудитов не смог поставить
 * балл. Во всех случаях письмо пишется без сравнения, без выдуманных чисел.
 */
export async function runCompetitorComparison(
  targetUrl: string,
  rawCompetitorUrl: string,
): Promise<CompetitorComparison | null> {
  const competitorUrl = normalizeCompetitorUrl(rawCompetitorUrl);
  if (!competitorUrl) {
    logSkipped('competitor url is not a public http(s) site');
    return null;
  }
  if (isSameSite(competitorUrl, targetUrl)) {
    logSkipped('competitor url points to the prospect site');
    return null;
  }

  let target: AuditResponse;
  let competitor: AuditResponse;
  try {
    [target, competitor] = await Promise.all([
      runAeoAudit(targetUrl),
      runAeoAudit(competitorUrl),
    ]);
  } catch (error) {
    logSkipped(
      `audit failed: ${error instanceof Error ? error.message.slice(0, 200) : 'unknown error'}`,
    );
    return null;
  }

  const targetScore = target.score;
  const competitorScore = competitor.score;
  if (targetScore === null || competitorScore === null) {
    logSkipped(
      `score unavailable (target=${targetScore ?? 'null'}, competitor=${competitorScore ?? 'null'})`,
    );
    return null;
  }

  const block = renderCompetitorComparison({
    targetUrl: target.url.final || targetUrl,
    competitorUrl: competitor.url.final || competitorUrl,
    targetScore,
    competitorScore,
  });
  if (!block) {
    logSkipped('scores are outside the 0..100 rubric range');
    return null;
  }

  return {
    block,
    targetScore,
    competitorScore,
    scenario: classifyCompetitorScenario(targetScore, competitorScore),
    competitorHost: hostOf(competitorUrl),
  };
}
