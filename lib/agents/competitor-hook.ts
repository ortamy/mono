/**
 * Competitor Hook: сравнение AEO-баллов проспекта и его конкурента.
 *
 * Зачем отдельный модуль, а не строки в `executive.ts`:
 *   • сценарий выбирается детерминированно по двум числам, и это единственное
 *     место, где живут пороги 50/85 — промпт и тест читают одно правило;
 *   • блок `COMPETITOR_COMPARISON` собирает код, а не модель: баллы, домен и
 *     выбранный сценарий попадают в письмо как данные;
 *   • модуль изоморфный (ни сети, ни базы), поэтому тест триггера не ходит в
 *     интернет и не зависит от ключей.
 *
 * Методика и тексты сценариев — `docs/04-marketing/COMPETITOR_HOOK_STRATEGY.md`.
 * Меняя пороги или формулировки, обновите документ: промпт ссылается на него.
 */

import { oneLine } from '@/lib/ai-guard';

/** Балл ниже этого порога — сайт не отдаёт answer engine даже базовый слой. */
export const COMPETITOR_WEAK_CEILING = 50;
/** Порог «strong»: до него сайту не хватает пунктов для идеала 100/100. */
export const COMPETITOR_IDEAL_FLOOR = 85;

/** Лимит письма с конкурентом: короче обычного, чтобы крючок не утонул. */
export const COMPETITOR_EMAIL_MAX_WORDS = 120;

/**
 * CTA на бесплатный PDF-отчёт. Это тот же адрес, что в белом списке аутрича
 * (`OUTREACH_LINK_LEAD_GEN`): вторая ссылка разошлась бы с оффером на сайте.
 */
export const COMPETITOR_CTA_URL = 'https://getmono.site/ai-search';

/** Путь к методике — для людей; модель получает правила текстом ниже. */
export const COMPETITOR_HOOK_DOC_PATH = 'docs/04-marketing/COMPETITOR_HOOK_STRATEGY.md';

export type CompetitorScenarioId =
  | 'TARGET_BEHIND_COMPETITOR'
  | 'TARGET_AHEAD_BUT_IMPERFECT'
  | 'BOTH_WEAK'
  | 'TARGET_LEADING_STRONG';

/**
 * Одна строка угла на сценарий. Английский, потому что системный промпт роли
 * английский, а язык самого письма задаёт поле `LANGUAGE` брифа.
 */
export const COMPETITOR_SCENARIO_ANGLE: Record<CompetitorScenarioId, string> = {
  TARGET_BEHIND_COMPETITOR:
    'The competitor is ahead on AI-readiness: answer engines are more likely to surface their site, so the prospect loses AI traffic to a named rival.',
  TARGET_AHEAD_BUT_IMPERFECT:
    'The prospect is ahead of the competitor but below the 85/100 threshold: it still loses up to 15% of AI traffic until it reaches the 100/100 ideal.',
  BOTH_WEAK:
    'Both sites score below 50: they lose to businesses that already implemented AEO, and whoever moves first takes the market.',
  TARGET_LEADING_STRONG:
    'The prospect leads the competitor and is above the threshold: the remaining gap to 100/100 is the moat to defend.',
};

/**
 * Правило для системного промпта. Стоит отдельно от блока данных: сценарии —
 * инструкция, а баллы — недоверенные данные из сети.
 */
export const COMPETITOR_HOOK_RULE = [
  'COMPETITOR HOOK: use it only when the input contains a COMPETITOR_COMPARISON block.',
  'Pick exactly one documented scenario; the block already names it in SCENARIO and gives its one-line ANGLE:',
  `- TARGET_BEHIND_COMPETITOR (target score < competitor score): the competitor is ahead on AI-readiness and more likely to be surfaced by answer engines.`,
  `- TARGET_AHEAD_BUT_IMPERFECT (target score >= competitor score and target < ${COMPETITOR_IDEAL_FLOOR}): the prospect is ahead, yet still loses up to 15% of AI traffic until it reaches the 100/100 ideal.`,
  `- BOTH_WEAK (both scores < ${COMPETITOR_WEAK_CEILING}): both lose to businesses that already implemented AEO; whoever moves first takes the market.`,
  '- TARGET_LEADING_STRONG (target >= 85 and not behind): keep the lead and close the remaining gap to 100/100 as a moat.',
  'Use ONLY the scores and the competitor host from COMPETITOR_COMPARISON: never invent a score, ranking, competitor name or AI citation.',
  'We measured AI-readiness, not live citations: never claim that ChatGPT, Perplexity or Gemini already cites or recommends the competitor.',
  `With a competitor, keep the email under ${COMPETITOR_EMAIL_MAX_WORDS} words and end with a CTA for the free PDF report (${COMPETITOR_CTA_URL}).`,
  'If COMPETITOR_COMPARISON is absent, do not mention any competitor or comparison at all.',
].join('\n');

export interface CompetitorScores {
  targetScore: number;
  competitorScore: number;
}

export interface CompetitorComparisonInput extends CompetitorScores {
  targetUrl: string;
  competitorUrl: string;
}

/** Балл рубрики всегда 0–100 (или `null`, если сайт не прочитан). */
export function isValidAeoScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

/**
 * Хост для блока. Локальный, а не `siteLabel` из апселла: тот на невалидном URL
 * возвращает исходную строку, а в промпт такое значение попадать не должно.
 * Здесь любой сюрприз — «unknown», и блок остаётся одной строкой на поле.
 */
function hostLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return /^[a-z0-9.-]+$/.test(host) ? host : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Выбор сценария. `BOTH_WEAK` проверяется первым: когда на рынке нет лидера,
 * «конкурент впереди» — слабее аргумента «ниша ещё свободна».
 *
 * Равенство баллов уходит в `TARGET_AHEAD_BUT_IMPERFECT`: «не хуже конкурента»
 * правдиво и всё ещё не идеал. Отдельная ветка `TARGET_LEADING_STRONG` делает
 * правило полным: при 85+ фраза «теряете 15%» была бы ложью.
 */
export function classifyCompetitorScenario(
  targetScore: number,
  competitorScore: number,
): CompetitorScenarioId {
  if (targetScore < COMPETITOR_WEAK_CEILING && competitorScore < COMPETITOR_WEAK_CEILING) {
    return 'BOTH_WEAK';
  }
  if (targetScore < competitorScore) return 'TARGET_BEHIND_COMPETITOR';
  if (targetScore < COMPETITOR_IDEAL_FLOOR) return 'TARGET_AHEAD_BUT_IMPERFECT';
  return 'TARGET_LEADING_STRONG';
}

/**
 * Блок `COMPETITOR_COMPARISON` для промпта. `null` — сравнивать нельзя:
 * балл вне диапазона (не прочитан или битый), и тогда письмо пишется без
 * сравнения, а не с выдуманным числом.
 *
 * URL проходят `oneLine`: перевод строки или служебный маркер в адресе не
 * должен ломать структуру блока — он попадает в промпт как данные.
 */
export function renderCompetitorComparison(
  input: CompetitorComparisonInput,
): string | null {
  const { targetUrl, competitorUrl, targetScore, competitorScore } = input;
  if (!isValidAeoScore(targetScore) || !isValidAeoScore(competitorScore)) return null;

  const target = Math.round(targetScore);
  const competitor = Math.round(competitorScore);
  const scenario = classifyCompetitorScenario(target, competitor);
  const gap = target - competitor;
  const safeTargetUrl = oneLine(targetUrl, 500);
  const safeCompetitorUrl = oneLine(competitorUrl, 500);

  return [
    'COMPETITOR_COMPARISON',
    `TARGET_URL: ${safeTargetUrl}`,
    `COMPETITOR_URL: ${safeCompetitorUrl}`,
    `COMPETITOR_SITE: ${hostLabel(safeCompetitorUrl)}`,
    `TARGET_SCORE: ${target}/100`,
    `COMPETITOR_SCORE: ${competitor}/100`,
    `GAP: ${gap > 0 ? `+${gap}` : gap}`,
    `SCENARIO: ${scenario}`,
    `ANGLE: ${COMPETITOR_SCENARIO_ANGLE[scenario]}`,
    `EMAIL_MAX_WORDS: ${COMPETITOR_EMAIL_MAX_WORDS}`,
    `CTA: free PDF report — ${COMPETITOR_CTA_URL}`,
  ].join('\n');
}
