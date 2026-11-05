/**
 * Детерминированная рубрика `aeo-readiness-v1`.
 *
 * Скор считает код: одинаковый снимок даёт одинаковый результат, модель не
 * участвует. Веса и cap публикуются на странице в блоке «Методика»; менять их
 * можно только вместе с версией рубрики и тестами.
 *
 * Категории (сумма 100):
 *   discovery 18 · llms 8 · schema 18 · structure 20 · meta 14 · trust 14 ·
 *   technical 8.
 */

import type {
  AuditBand,
  AuditCategoryId,
  AuditCategoryResult,
  AuditCheckDefinition,
  AuditCheckId,
  AuditCheckResult,
  AuditResult,
  AuditStatus,
  AuditTopIssue,
} from './types';
import type { SiteFacts } from '../site-facts/types';

export const AEO_AUDIT_VERSION = 'aeo-readiness-v1';

export const CATEGORY_WEIGHTS: Record<AuditCategoryId, number> = {
  discovery: 18,
  llms: 8,
  schema: 18,
  structure: 20,
  meta: 14,
  trust: 14,
  technical: 8,
};

export const CATEGORY_ORDER: readonly AuditCategoryId[] = [
  'discovery',
  'llms',
  'schema',
  'structure',
  'meta',
  'trust',
  'technical',
];

/** Порог «всё закрыто»: выше него сайт не поднимется, пока доступ закрыт. */
export const BLOCKED_CAP = 49;
export const NOINDEX_CAP = 49;

interface Evaluation {
  status: AuditStatus;
  /** Доля от веса проверки: 1 — pass, 0 — fail. */
  ratio: number;
  evidence: string;
}

const pass = (evidence: string): Evaluation => ({ status: 'pass', ratio: 1, evidence });
const fail = (evidence: string): Evaluation => ({ status: 'fail', ratio: 0, evidence });
const partial = (ratio: number, evidence: string): Evaluation => ({
  status: ratio > 0 ? 'partial' : 'fail',
  ratio: Math.max(0, Math.min(1, ratio)),
  evidence,
});

function count(value: string): number {
  return (value.match(/\S+/g) ?? []).length;
}

function includesType(facts: SiteFacts, types: readonly string[]): boolean {
  return facts.jsonLd.types.some((type) => types.includes(type));
}

function hasSkippedHeading(headings: SiteFacts['headings']): boolean {
  let previous = 0;
  for (const heading of headings) {
    if (previous > 0 && heading.level > previous + 1) return true;
    previous = heading.level;
  }
  return false;
}

function questionHeadings(facts: SiteFacts): number {
  return facts.headings.filter((heading) => heading.level >= 2 && heading.text.includes('?')).length;
}

function check(
  id: AuditCheckId,
  category: AuditCategoryId,
  weight: number,
  effort: 1 | 2 | 3,
  evaluate: (facts: SiteFacts) => Evaluation,
): AuditCheckDefinition & { evaluate: (facts: SiteFacts) => Evaluation } {
  return { id, category, weight, effort, evaluate };
}

/**
 * Все 24 проверки. Порядок фиксирован — он же tie-break в топ-3.
 *
 * Формулировки evidence — машинные и короткие: их показывает UI рядом с
 * локализованным названием проверки из `data/ai-audit.ts`.
 */
export const CHECKS = [
  check('robots_txt', 'discovery', 3, 1, (facts) =>
    facts.robots.ok && facts.robots.text.trim().length > 0
      ? pass(`robots.txt: HTTP ${facts.robots.status}`)
      : fail(facts.robots.ok ? 'robots.txt: empty' : `robots.txt: ${facts.robots.error ?? 'not found'}`),
  ),
  check('robots_ai_access', 'discovery', 9, 1, (facts) => {
    // Нет robots.txt — это не блокировка: по умолчанию краулеры допущены.
    // Но и «всё разрешено» утверждать нельзя, поэтому половина веса.
    if (!facts.robots.ok || !facts.robots.text.trim()) {
      return partial(0.5, 'robots.txt missing: default allow');
    }
    const blocked = facts.robots.blockedBots;
    if (blocked.length === 0) return pass('all 6 AI crawlers allowed');
    const allowed = 6 - blocked.length;
    const ratio = allowed / 6;
    return partial(ratio, `blocked: ${blocked.join(', ')}`);
  }),
  check('sitemap_access', 'discovery', 4, 2, (facts) => {
    if (!facts.sitemap.ok) return fail(`sitemap.xml: ${facts.sitemap.error ?? 'not found'}`);
    if (facts.sitemap.urls === 0) return partial(0.5, 'sitemap.xml: 0 URLs');
    return pass(`sitemap.xml: ${facts.sitemap.urls} URLs`);
  }),
  check('sitemap_declared', 'discovery', 2, 1, (facts) =>
    facts.robots.sitemapLine ? pass('robots.txt: sitemap declared') : fail('robots.txt: no sitemap line'),
  ),
  check('llms_txt', 'llms', 8, 1, (facts) => {
    if (!facts.llmsTxt.ok) return fail(`llms.txt: ${facts.llmsTxt.error ?? 'not found'}`);
    if (facts.llmsTxt.chars >= 50) return pass(`llms.txt: ${facts.llmsTxt.chars} chars`);
    return partial(0.5, `llms.txt: ${facts.llmsTxt.chars} chars`);
  }),
  check('jsonld_valid', 'schema', 3, 2, (facts) => {
    if (facts.jsonLd.blocks === 0) return fail('JSON-LD: no blocks');
    if (facts.jsonLd.invalidBlocks === 0) return pass(`JSON-LD: ${facts.jsonLd.blocks} blocks`);
    return partial(0.34, `JSON-LD: ${facts.jsonLd.blocks} blocks, ${facts.jsonLd.invalidBlocks} invalid`);
  }),
  check('jsonld_organization', 'schema', 5, 2, (facts) =>
    includesType(facts, ['Organization', 'LocalBusiness', 'ProfessionalService', 'Corporation', 'Store'])
      ? pass('schema: Organization')
      : fail('schema: no Organization/LocalBusiness'),
  ),
  check('jsonld_offer', 'schema', 4, 2, (facts) =>
    includesType(facts, ['Service', 'Offer', 'Product', 'AggregateOffer'])
      ? pass('schema: Service/Offer')
      : fail('schema: no Service/Offer'),
  ),
  check('jsonld_faq', 'schema', 4, 2, (facts) =>
    facts.jsonLd.hasFaqPage ? pass('schema: FAQPage') : fail('schema: no FAQPage'),
  ),
  check('jsonld_sameas', 'schema', 2, 2, (facts) =>
    facts.jsonLd.hasSameAs ? pass('schema: sameAs') : fail('schema: no sameAs'),
  ),
  check('heading_structure', 'structure', 5, 2, (facts) => {
    const skipped = hasSkippedHeading(facts.headings);
    if (facts.h1Count === 1 && !skipped) return pass('H1: one, hierarchy ok');
    if (facts.h1Count === 1 || skipped) {
      return partial(0.6, `H1 count: ${facts.h1Count}${skipped ? '; level jump' : ''}`);
    }
    return fail(`H1 count: ${facts.h1Count}`);
  }),
  check('question_headings', 'structure', 5, 2, (facts) => {
    const questions = questionHeadings(facts);
    if (questions >= 3) return pass(`question headings: ${questions}`);
    if (questions > 0) return partial(questions / 3, `question headings: ${questions}`);
    return fail('question headings: 0');
  }),
  check('answer_first', 'structure', 4, 3, (facts) => {
    const words = count(facts.firstParagraph);
    if (words >= 20 && words <= 60) return pass(`first paragraph: ${words} words`);
    if (words > 0 && (words < 20 || words <= 100)) return partial(0.5, `first paragraph: ${words} words`);
    return fail(facts.firstParagraph ? `first paragraph: ${words} words` : 'first paragraph: not found');
  }),
  check('content_length', 'structure', 4, 3, (facts) => {
    if (facts.wordCount >= 300) return pass(`words: ${facts.wordCount}`);
    if (facts.wordCount >= 100) return partial(0.5, `words: ${facts.wordCount}`);
    return fail(`words: ${facts.wordCount}`);
  }),
  check('alt_text', 'structure', 2, 2, (facts) => {
    if (facts.imagesTotal === 0) return pass('images: none');
    const ratio = facts.imagesWithAlt / facts.imagesTotal;
    if (ratio >= 0.8) return pass(`images with alt: ${facts.imagesWithAlt}/${facts.imagesTotal}`);
    if (ratio >= 0.5) return partial(0.5, `images with alt: ${facts.imagesWithAlt}/${facts.imagesTotal}`);
    return fail(`images with alt: ${facts.imagesWithAlt}/${facts.imagesTotal}`);
  }),
  check('title', 'meta', 4, 1, (facts) => {
    const length = facts.title.length;
    if (length >= 20 && length <= 65) return pass(`title: ${length} chars`);
    if (length > 0 && (length < 20 || length <= 90)) return partial(0.5, `title: ${length} chars`);
    return fail(facts.title ? `title: ${length} chars` : 'title: missing');
  }),
  check('description', 'meta', 4, 1, (facts) => {
    const length = facts.description.length;
    if (length >= 60 && length <= 160) return pass(`description: ${length} chars`);
    if (length > 0 && (length < 60 || length <= 220)) return partial(0.5, `description: ${length} chars`);
    return fail(facts.description ? `description: ${length} chars` : 'description: missing');
  }),
  check('canonical', 'meta', 4, 1, (facts) => {
    if (!facts.canonical) return fail('canonical: missing');
    if (/^https?:\/\//i.test(facts.canonical)) return pass('canonical: absolute');
    return partial(0.5, 'canonical: relative');
  }),
  check('lang', 'meta', 2, 1, (facts) =>
    facts.lang ? pass(`lang: ${facts.lang}`) : fail('lang: missing'),
  ),
  check('contact', 'trust', 6, 2, (facts) => {
    if (facts.contactLinks > 0) return pass(`contact links: ${facts.contactLinks}`);
    if (facts.contactPageLink) return partial(0.5, 'contact page link only');
    return fail('contact: not found');
  }),
  check('social_profiles', 'trust', 4, 1, (facts) =>
    facts.socialLinks > 0 ? pass(`social links: ${facts.socialLinks}`) : fail('social: not found'),
  ),
  check('reviews', 'trust', 4, 2, (facts) =>
    facts.reviewsSignal ? pass('reviews: found') : fail('reviews: not found'),
  ),
  check('transport', 'technical', 4, 1, (facts) =>
    facts.ok && facts.status === 200 && facts.origin.startsWith('https://')
      ? pass(`HTTP ${facts.status}, https`)
      : fail(`HTTP ${facts.status}${facts.origin ? `, ${facts.origin.split(':')[0]}` : ''}`),
  ),
  check('not_js_rendered', 'technical', 4, 3, (facts) =>
    facts.jsRendered ? fail('HTML is JS-rendered') : pass('HTML readable without JS'),
  ),
];

export const CHECK_DEFINITIONS: readonly AuditCheckDefinition[] = CHECKS.map(
  ({ id, category, weight, effort }) => ({ id, category, weight, effort }),
);

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function bandOf(score: number): AuditBand {
  if (score < 40) return 'critical';
  if (score < 60) return 'watch';
  if (score < 80) return 'stable';
  return 'strong';
}

function toPoints(weight: number, ratio: number): number {
  return Math.round(weight * Math.max(0, Math.min(1, ratio)));
}

/**
 * Считает результат по фактам. Не бросает и не ходит в сеть.
 *
 * Если главная не прочитана или отдаёт пустой JS-каркас — `readable: false` и
 * `score: null`. Это не ноль: ноль означал бы «сайт проверен и плох», а мы его
 * не прочитали.
 */
export function scoreFacts(facts: SiteFacts): AuditResult {
  const metaBase = {
    httpStatus: facts.status,
    jsRendered: facts.jsRendered,
    truncated: facts.truncated,
  };

  if (!facts.ok || facts.jsRendered) {
    return {
      version: AEO_AUDIT_VERSION,
      readable: false,
      score: null,
      band: null,
      categories: [],
      checks: [],
      topIssues: [],
      meta: metaBase,
      error: facts.jsRendered ? 'js_rendered' : 'unreadable',
    };
  }

  const results: AuditCheckResult[] = CHECKS.map((definition) => {
    const evaluation = definition.evaluate(facts);
    return {
      id: definition.id,
      category: definition.category,
      weight: definition.weight,
      points: toPoints(definition.weight, evaluation.ratio),
      status: evaluation.status,
      evidence: evaluation.evidence,
    };
  });

  const categories: AuditCategoryResult[] = CATEGORY_ORDER.map((id) => ({
    id,
    weight: CATEGORY_WEIGHTS[id],
    points: results
      .filter((result) => result.category === id)
      .reduce((sum, result) => sum + result.points, 0),
  }));

  const rawScore = clamp(results.reduce((sum, result) => sum + result.points, 0));
  const allCrawlersBlocked = facts.robots.ok && facts.robots.blockedBots.length >= 6;
  let score = rawScore;
  let cap: number | undefined;
  if (allCrawlersBlocked) {
    score = Math.min(score, BLOCKED_CAP);
    cap = BLOCKED_CAP;
  }
  if (facts.noindex) {
    score = Math.min(score, NOINDEX_CAP);
    cap = Math.min(cap ?? NOINDEX_CAP, NOINDEX_CAP);
  }

  const effortOf = new Map(CHECKS.map((definition) => [definition.id, definition.effort]));
  const topIssues: AuditTopIssue[] = results
    .filter((result) => result.status !== 'pass' && result.points < result.weight)
    .map((result) => {
      const lost = result.weight - result.points;
      const effort = effortOf.get(result.id) ?? 2;
      return {
        issue: {
          id: result.id,
          points: lost,
          severity: lost >= 6 ? ('high' as const) : lost >= 3 ? ('medium' as const) : ('low' as const),
        },
        rank: lost / effort,
      };
    })
    .sort((left, right) => right.rank - left.rank || 0)
    .slice(0, 3)
    .map((entry) => entry.issue);

  return {
    version: AEO_AUDIT_VERSION,
    readable: true,
    score,
    band: bandOf(score),
    categories,
    checks: results,
    topIssues,
    meta: cap ? { ...metaBase, cap } : metaBase,
  };
}
