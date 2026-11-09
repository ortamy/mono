/**
 * Валидация и нормализация JSON-отчёта конкурентной разведки.
 *
 * Это второй эшелон после промпта и главная защита от галлюцинаций:
 *   • каждое поле режется по длине, неизвестные значения отбрасываются;
 *   • цитата обязана быть найдена в тексте реально прочитанной страницы
 *     (нормализация: регистр и пробелы), иначе ход удаляется;
 *   • URL цитаты обязан совпадать с одной из прочитанных страниц;
 *   • дубликаты схлопываются, сортировка — по impact/effort;
 *   • если подтверждённых ходов не осталось, прогон честно падает
 *     `invalid_report`, а не показывает выдумку.
 *
 * Модуль изоморфный: только zod и чистые функции, без сети и БД.
 */

import { z } from 'zod';

import {
  COMPETITOR_CATEGORIES,
  COMPETITOR_MAX_QUOTE,
  COMPETITOR_MAX_TAKEAWAYS,
  COMPETITOR_MIN_QUOTE,
  COMPETITOR_REPORT_VERSION,
  CompetitorRunError,
  type CompetitorCategory,
  type CompetitorConfidence,
  type CompetitorDoNotCopy,
  type CompetitorPositioning,
  type CompetitorReport,
  type CompetitorTakeaway,
} from './types';

export interface ReportPage {
  url: string;
  text: string;
}

export interface NormalizeReportInput {
  origin: string;
  lang: 'ru' | 'en';
  pages: ReportPage[];
  /** Ограничения, которые знает сервер: страницы, ошибки чтения. */
  extraLimitations?: string[];
}

export interface NormalizeReportResult {
  report: CompetitorReport;
  /** Сколько предложенных моделью ходов не прошло проверку. */
  dropped: number;
  proposed: number;
}

const takeawaySchema = z.object({
  category: z.enum(COMPETITOR_CATEGORIES),
  title: z.string().trim().min(3).max(90),
  what: z.string().trim().min(5).max(400),
  why: z.string().trim().min(5).max(400),
  how: z.string().trim().min(5).max(500),
  evidence: z.object({
    quote: z
      .string()
      .trim()
      .min(COMPETITOR_MIN_QUOTE)
      .max(COMPETITOR_MAX_QUOTE),
    url: z.string().trim().min(5).max(500),
  }),
  effort: z.coerce.number().int().min(1).max(3),
  impact: z.coerce.number().int().min(1).max(3),
  confidence: z.enum(['high', 'medium', 'low']),
});

const rawSchema = z.object({
  summary: z.string().trim().max(4_000).optional(),
  positioning: z
    .object({
      audience: z.string().trim().max(600).optional(),
      theirEdge: z.string().trim().max(600).optional(),
      ourAngle: z.string().trim().max(600).optional(),
    })
    .partial()
    .optional(),
  takeaways: z.array(z.unknown()).max(30).default([]),
  doNotCopy: z
    .array(
      z.object({
        what: z.string().trim().min(1).max(200),
        why: z.string().trim().min(1).max(300),
      }),
    )
    .max(5)
    .default([]),
  limitations: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
});

const CONFIDENCE_RANK: Record<CompetitorConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

/** Схлопнуть пробелы и регистр: модель может переписать переносы строк. */
function normalizeForMatch(value: string): string {
  return value
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** URL страницы в виде `origin/path` без query, hash и хвостового слэша. */
function canonicalPageUrl(raw: string, origin: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== origin) return null;
    const path = url.pathname.replace(/\/+$/, '');
    return path ? `https://${origin}${path}` : `https://${origin}/`;
  } catch {
    return null;
  }
}

function clamp(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function asConfidence(value: unknown): CompetitorConfidence {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'medium';
}

function asCategory(value: unknown): CompetitorCategory | null {
  return typeof value === 'string' && (COMPETITOR_CATEGORIES as readonly string[]).includes(value)
    ? (value as CompetitorCategory)
    : null;
}

function asEffortOrImpact(value: unknown): 1 | 2 | 3 {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return 2;
  return parsed <= 1 ? 1 : parsed >= 3 ? 3 : (parsed as 1 | 2 | 3);
}

function buildCounts(takeaways: readonly CompetitorTakeaway[]): Record<CompetitorCategory, number> {
  const counts = {
    feature: 0,
    content: 0,
    seo: 0,
    pricing: 0,
    ux: 0,
    gtm: 0,
  } satisfies Record<CompetitorCategory, number>;

  for (const takeaway of takeaways) counts[takeaway.category] += 1;
  return counts;
}

/**
 * Проверить и нормализовать ответ модели.
 *
 * Бросает `CompetitorRunError('invalid_report')`, если структура не объект или
 * после проверки цитат не осталось ни одного хода: пустой отчёт лучше не
 * сохранять как успешный.
 */
export function normalizeCompetitorReport(
  raw: unknown,
  input: NormalizeReportInput,
): NormalizeReportResult {
  const parsed = rawSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CompetitorRunError(
      'invalid_report',
      'Модель вернула JSON не по схеме: ' + parsed.error.issues[0]?.message,
    );
  }

  const origin = input.origin.toLowerCase().replace(/^www\./, '');
  const pages = input.pages
    .map((page) => ({
      url: canonicalPageUrl(page.url, origin),
      text: normalizeForMatch(page.text),
    }))
    .filter((page): page is { url: string; text: string } => Boolean(page.url));

  const proposed = parsed.data.takeaways.length;
  const seenTitles = new Set<string>();
  const kept: CompetitorTakeaway[] = [];

  for (const item of parsed.data.takeaways) {
    const candidate = takeawaySchema.safeParse(item);
    if (!candidate.success) continue;

    const value = candidate.data;
    const category = asCategory(value.category);
    if (!category) continue;

    const evidenceUrl = canonicalPageUrl(value.evidence.url, origin);

    const quote = clamp(value.evidence.quote, COMPETITOR_MAX_QUOTE);
    if (quote.length < COMPETITOR_MIN_QUOTE) continue;

    const needle = normalizeForMatch(quote);
    // Ищем цитату сначала по указанному URL, затем по всем страницам: модель
    // иногда путает адрес, но сам факт всё равно проверяем. Если не нашли —
    // ход удаляется, а не «исправляется» догадкой.
    const matchedPage =
      (evidenceUrl
        ? pages.find((page) => page.url === evidenceUrl && page.text.includes(needle))
        : undefined) ?? pages.find((page) => page.text.includes(needle));
    if (!matchedPage) continue;

    const title = clamp(value.title, 90);
    if (title.length < 3) continue;
    const titleKey = title.toLowerCase();
    if (seenTitles.has(titleKey)) continue;
    seenTitles.add(titleKey);

    kept.push({
      id: '',
      category,
      title,
      what: clamp(value.what, 400),
      why: clamp(value.why, 400),
      how: clamp(value.how, 500),
      evidence: {
        quote,
        url: matchedPage.url,
      },
      effort: asEffortOrImpact(value.effort),
      impact: asEffortOrImpact(value.impact),
      confidence: asConfidence(value.confidence),
      verified: true,
    });
  }

  if (kept.length === 0) {
    throw new CompetitorRunError(
      'invalid_report',
      'Ни один ход не прошёл проверку цитат: отчёт не сохранён',
    );
  }

  kept.sort((left, right) => {
    const leftScore = left.impact * 2 - left.effort;
    const rightScore = right.impact * 2 - right.effort;
    if (leftScore !== rightScore) return rightScore - leftScore;
    const confidence = CONFIDENCE_RANK[right.confidence] - CONFIDENCE_RANK[left.confidence];
    if (confidence !== 0) return confidence;
    return left.title.localeCompare(right.title);
  });

  const takeaways = kept.slice(0, COMPETITOR_MAX_TAKEAWAYS).map((takeaway, index) => ({
    ...takeaway,
    id: `t${index + 1}`,
  }));

  const positioning: CompetitorPositioning = {
    audience: clamp(parsed.data.positioning?.audience, 600),
    theirEdge: clamp(parsed.data.positioning?.theirEdge, 600),
    ourAngle: clamp(parsed.data.positioning?.ourAngle, 600),
  };

  const summary =
    clamp(parsed.data.summary, 1_500) ||
    [positioning.theirEdge, positioning.ourAngle].filter(Boolean).join(' ').slice(0, 1_500) ||
    'Модель не дала сводку.';

  const doNotCopy: CompetitorDoNotCopy[] = parsed.data.doNotCopy
    .map((item) => ({ what: clamp(item.what, 200), why: clamp(item.why, 300) }))
    .filter((item) => item.what.length > 0 && item.why.length > 0)
    .slice(0, 3);

  const limitations: string[] = [];
  const pushLimit = (value: string) => {
    const clean = clamp(value, 300);
    if (clean && !limitations.includes(clean)) limitations.push(clean);
  };

  for (const item of parsed.data.limitations) pushLimit(item);
  for (const item of input.extraLimitations ?? []) pushLimit(item);
  pushLimit(`Прочитано страниц: ${input.pages.length}.`);
  pushLimit(`Подтверждено цитатами: ${takeaways.length} из ${proposed}.`);

  return {
    report: {
      version: COMPETITOR_REPORT_VERSION,
      lang: input.lang,
      generatedAt: new Date().toISOString(),
      summary,
      positioning,
      takeaways,
      doNotCopy,
      limitations: limitations.slice(0, 6),
      counts: buildCounts(takeaways),
    },
    dropped: proposed - takeaways.length,
    proposed,
  };
}
