/**
 * Сборка клиентского и технического блоков отчёта из результатов аудита.
 *
 * Здесь нет сети, БД и времени — только преобразование уже посчитанного. Это
 * важно: 24 проверки считает `lib/aeo-audit/rubric.ts`, деньги — `lost-revenue.ts`,
 * а `build.ts` отвечает ровно за форму, которую ждут графики и UI.
 *
 * Три решения, которые стоит помнить при чтении:
 *   1. **Пять осей — проекция, а не второй скор.** Ось собирается из категорий
 *      рубрики (веса берутся из `CATEGORY_WEIGHTS`, не хардкодятся). Общий балл
 *      остаётся `audit.score`: если бы радар считал «свой» балл, клиент увидел
 *      бы два разных числа на одном экране.
 *   2. **Бенчмарк радара — медиана конкурентов.** Перцентиль по нашей базе
 *      считается по общему баллу и живёт в `meta.benchmark`; раскладывать его
 *      по осям было бы выдумкой, поэтому на осях — реально прочитанные сайты.
 *   3. **Fix-артефакты только там, где мы можем их собрать честно.** `llms.txt`
 *      и `<title>/<meta description>` собираются из снимка сайта полностью.
 *      JSON-LD/FAQ требуют разметки страниц — пока `fix: null`, а не шаблон с
 *      дырками, который клиент вставит в прод.
 */

import { CATEGORY_WEIGHTS, CHECK_DEFINITIONS } from '@/lib/aeo-audit/rubric';
import type {
  AuditCategoryId,
  AuditCheckId,
  AuditCheckResult,
  AuditResponse,
} from '@/lib/aeo-audit/types';
import type { SiteFacts } from '@/lib/site-facts/types';

import {
  DEFAULT_AEO_ASSUMPTIONS,
  estimateLostRevenue,
  shareOfGap,
  type LostRevenueResult,
} from './lost-revenue';
import {
  AEO_AXIS_IDS,
  AEO_BENCHMARK_MIN_SAMPLE,
  type AeoActionItem,
  type AeoAxis,
  type AeoAxisId,
  type AeoBenchmark,
  type AeoClientReport,
  type AeoCompetitorBar,
  type AeoFailedCheck,
  type AeoFixArtifact,
  type AeoImpact,
  type AeoImpactAssumptions,
  type AeoImpactItem,
  type AeoProbeMeta,
  type AeoProbeRun,
  type AeoReportMeta,
  type AeoTechnicalReport,
} from './types';

/* -------------------------------------------------------------------------- */
/* Оси                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Из каких категорий рубрики собирается ось. `mentions` вне рубрики: это проба
 * ответов LLM, и без флага она честно `null`.
 */
const AXIS_CATEGORIES: Record<AeoAxisId, readonly AuditCategoryId[]> = {
  readability: ['discovery', 'llms'],
  trust: ['trust'],
  depth: ['structure', 'meta'],
  technical: ['schema', 'technical'],
  mentions: [],
};

function categoryPoints(audit: AuditResponse, id: AuditCategoryId): number | null {
  const found = audit.categories.find((category) => category.id === id);
  return found ? found.points : null;
}

/** Сумма весов категорий оси — единственный источник «максимума» оси. */
function axisWeight(axis: AeoAxisId): number {
  return AXIS_CATEGORIES[axis].reduce((sum, id) => sum + CATEGORY_WEIGHTS[id], 0);
}

/**
 * Во сколько раз рубрика урезала балл потолком (закрытые AI-краулеры или
 * `noindex`). Радар масштабируется тем же множителем: иначе на одном экране
 * «общий балл 49» и «оси по 100», и клиент справедливо не поверит ни одному
 * числу. `1` — потолка нет.
 */
function capFactor(audit: AuditResponse): number {
  const cap = audit.meta.cap;
  if (cap === undefined || cap === null) return 1;

  const rawScore = audit.categories.reduce((sum, category) => sum + category.points, 0);
  if (rawScore <= 0) return 1;

  return Math.min(1, cap / rawScore);
}

/**
 * Ось в шкале 0–100, уже с потолком рубрики. `null`, если сайт не прочитан:
 * ноль означал бы «проверили и всё плохо», а мы не смогли посмотреть.
 */
function axisScore(audit: AuditResponse, axis: AeoAxisId): number | null {
  if (!audit.readable || audit.score === null) return null;

  const categories = AXIS_CATEGORIES[axis];
  if (categories.length === 0) return null;

  const max = axisWeight(axis);
  if (max <= 0) return null;

  let earned = 0;
  for (const id of categories) {
    const points = categoryPoints(audit, id);
    if (points === null) return null;
    earned += points;
  }

  return Math.round((earned / max) * 100 * capFactor(audit));
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

function buildAxes(
  audit: AuditResponse,
  competitors: readonly CompetitorAuditInput[],
  probe: ProbeInput | null | undefined,
): AeoAxis[] {
  const competitorScores = new Map<AeoAxisId, number[]>();
  for (const axis of AEO_AXIS_IDS) {
    if (axis === 'mentions') continue;
    const scores: number[] = [];
    for (const competitor of competitors) {
      if (!competitor.audit) continue;
      const score = axisScore(competitor.audit, axis);
      if (score !== null) scores.push(score);
    }
    competitorScores.set(axis, scores);
  }

  return AEO_AXIS_IDS.map((axis) => {
    if (axis === 'mentions') {
      return {
        id: axis,
        you: probe?.score ?? null,
        benchmark: null,
        weight: null,
      } satisfies AeoAxis;
    }

    return {
      id: axis,
      you: axisScore(audit, axis),
      benchmark: median(competitorScores.get(axis) ?? []),
      weight: axisWeight(axis),
    } satisfies AeoAxis;
  });
}

/* -------------------------------------------------------------------------- */
/* Конкуренты и бенчмарк                                                      */
/* -------------------------------------------------------------------------- */

export interface CompetitorAuditInput {
  url: string;
  /** `null` — скан не удался; в графике это пустая строка, а не ноль. */
  audit: AuditResponse | null;
}

export interface ProbeInput {
  /** Балл оси `mentions` 0–100; `null` — проба была, но упоминаний нет. */
  score: number | null;
  meta: AeoProbeMeta;
}

function buildBars(
  audit: AuditResponse,
  competitors: readonly CompetitorAuditInput[],
): AeoCompetitorBar[] {
  const own: AeoCompetitorBar = {
    url: audit.url.final || audit.url.requested,
    score: audit.score,
    band: audit.band,
    isOwn: true,
  };

  const others = competitors.map((competitor) => ({
    url: competitor.url,
    score: competitor.audit?.score ?? null,
    band: competitor.audit?.band ?? null,
    isOwn: false,
  }));

  return [own, ...others];
}

/**
 * Цель для расчёта денег: p75 по нашей базе, а если выборки мало — лучший
 * прочитанный конкурент. `source` уходит в отчёт: UI обязан подписать, с чем
 * сравнивали, иначе сумма висит без базы.
 *
 * Порог выборки проверяем здесь ещё раз: `getScoreBenchmark` его уже соблюдает,
 * но `build` — публичная функция, и `benchmark` может прийти откуда угодно.
 */
function pickTarget(
  competitors: readonly CompetitorAuditInput[],
  benchmark: AeoBenchmark | null,
): { targetScore: number | null; source: 'benchmark' | 'competitor' | null } {
  if (benchmark && benchmark.sampleSize >= AEO_BENCHMARK_MIN_SAMPLE) {
    return { targetScore: benchmark.p75, source: 'benchmark' };
  }

  const scores = competitors
    .map((competitor) => competitor.audit?.score ?? null)
    .filter((score): score is number => score !== null);

  if (scores.length > 0) {
    const best = scores.reduce((max, score) => (score > max ? score : max), 0);
    return { targetScore: best, source: 'competitor' };
  }

  // Сравнивать не с чем: аудит без конкурентов и без базы — честный «нет денег».
  return { targetScore: null, source: null };
}

/* -------------------------------------------------------------------------- */
/* Impact                                                                     */
/* -------------------------------------------------------------------------- */

function totalLostPoints(audit: AuditResponse): number {
  return audit.checks.reduce(
    (sum, item) => sum + Math.max(0, item.weight - item.points),
    0,
  );
}

function usdFor(
  points: number,
  totals: { points: number; range: LostRevenueResult['monthlyUsd'] },
): { low: number; high: number } | null {
  if (!totals.range || totals.points <= 0) return null;
  const share = shareOfGap(points, totals.points);
  return {
    low: Math.round(totals.range.low * share),
    high: Math.round(totals.range.high * share),
  };
}

function buildImpact(
  audit: AuditResponse,
  benchmark: AeoBenchmark | null,
  lost: LostRevenueResult,
  assumptions: AeoImpactAssumptions,
  target: { targetScore: number | null; source: 'benchmark' | 'competitor' | null },
): AeoImpact {
  const totals = { points: totalLostPoints(audit), range: lost.monthlyUsd };

  const items: AeoImpactItem[] = audit.topIssues.map((issue) => ({
    checkId: issue.id,
    points: issue.points,
    usdMonth: usdFor(issue.points, totals),
  }));

  return {
    benchmarkGap:
      audit.score !== null && benchmark ? audit.score - benchmark.median : null,
    headlineUsd: lost.monthlyUsd,
    items,
    assumptions,
    target:
      target.targetScore !== null && target.source !== null
        ? { score: target.targetScore, source: target.source }
        : null,
    insufficientData: lost.insufficientData,
  };
}

/* -------------------------------------------------------------------------- */
/* Fix-артефакты                                                              */
/* -------------------------------------------------------------------------- */

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Обрезка по границе слова: `Hello world` при 8 → `Hello`, без «…». */
function truncateWords(text: string, max: number): string {
  const value = collapse(text);
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * `llms.txt` из снимка сайта: заголовок, описание, H2 как разделы, контакт.
 * Ссылок на подстраницы нет — их в снимке тоже нет, а выдумывать URL нельзя.
 */
function buildLlmsTxt(facts: SiteFacts | null | undefined): string | null {
  if (!facts || !facts.ok) return null;

  const title = collapse(facts.title) || collapse(facts.h1) || facts.origin;
  const summary = collapse(facts.description) || collapse(facts.firstParagraph);
  const sections = facts.headings
    .filter((heading) => heading.level === 2)
    .map((heading) => collapse(heading.text))
    .filter((heading) => heading.length > 0)
    .slice(0, 6);

  const lines: string[] = [`# ${title}`];
  if (summary) lines.push('', `> ${truncateWords(summary, 300)}`);
  if (sections.length > 0) {
    lines.push('', '## Разделы', ...sections.map((section) => `- ${section}`));
  }
  lines.push('', '## Сайт', `- ${facts.origin}`);

  return `${lines.join('\n')}\n`;
}

/** Готовый тег вместо совета «сократите title». */
function buildMetaArtifact(
  checkId: AuditCheckId,
  facts: SiteFacts | null | undefined,
): AeoFixArtifact | null {
  if (!facts || !facts.ok) return null;

  if (checkId === 'title') {
    const source = collapse(facts.title) || collapse(facts.h1);
    if (!source) return null;
    const candidate = truncateWords(source, 60);
    // «Исправленный» тег совпал с текущим — это не фикс: проверка упала по
    // другой причине (title слишком короткий), и отдавать тот же текст как
    // готовое решение нельзя.
    if (candidate === collapse(facts.title)) return null;
    return { kind: 'meta', content: `<title>${escapeXml(candidate)}</title>` };
  }

  if (checkId === 'description') {
    const source = collapse(facts.description) || collapse(facts.firstParagraph);
    if (!source) return null;
    const candidate = truncateWords(source, 155);
    if (candidate === collapse(facts.description)) return null;
    return {
      kind: 'meta',
      content: `<meta name="description" content="${escapeXml(candidate)}">`,
    };
  }

  return null;
}

function buildFix(
  checkId: AuditCheckId,
  facts: SiteFacts | null | undefined,
): AeoFixArtifact | null {
  if (checkId === 'llms_txt') {
    const content = buildLlmsTxt(facts);
    return content ? { kind: 'llms_txt', content } : null;
  }
  return buildMetaArtifact(checkId, facts);
}

/* -------------------------------------------------------------------------- */
/* Action plan                                                                */
/* -------------------------------------------------------------------------- */

const ACTION_PLAN_LIMIT = 5;

function effortOf(checkId: AuditCheckId): 1 | 2 | 3 {
  return CHECK_DEFINITIONS.find((definition) => definition.id === checkId)?.effort ?? 2;
}

function buildActionPlan(
  audit: AuditResponse,
  facts: SiteFacts | null | undefined,
): AeoActionItem[] {
  return audit.checks
    .filter((check: AuditCheckResult) => check.status !== 'pass')
    .map((check) => ({ check, lost: Math.max(0, check.weight - check.points) }))
    .sort((left, right) => right.lost - left.lost)
    .slice(0, ACTION_PLAN_LIMIT)
    .map(({ check, lost }) => ({
      checkId: check.id,
      effort: effortOf(check.id),
      points: lost,
      fix: buildFix(check.id, facts),
    }));
}

/* -------------------------------------------------------------------------- */
/* Публичная сборка                                                           */
/* -------------------------------------------------------------------------- */

export interface BuildClientReportInput {
  audit: AuditResponse;
  competitors?: readonly CompetitorAuditInput[];
  benchmark?: AeoBenchmark | null;
  /** Снимок сайта — нужен только для fix-артефактов. */
  facts?: SiteFacts | null;
  assumptions?: Partial<AeoImpactAssumptions>;
  probe?: ProbeInput | null;
}

function buildMeta(
  audit: AuditResponse,
  benchmark: AeoBenchmark | null,
  probe: ProbeInput | null | undefined,
): AeoReportMeta {
  return {
    rubricVersion: audit.version,
    checkedAt: audit.checkedAt,
    requestedUrl: audit.url.requested,
    finalUrl: audit.url.final,
    httpStatus: audit.meta.httpStatus,
    benchmark: benchmark ?? null,
    probe: probe?.meta ?? null,
    cap: audit.meta.cap ?? null,
  };
}

/**
 * Клиентский блок отчёта. Не бросает: при нечитаемом сайте возвращает балл
 * `null`, пустые оси и `insufficientData: true` — дашборд должен показать
 * «не прочитали», а не упасть.
 */
export function buildClientReport(input: BuildClientReportInput): AeoClientReport {
  const { audit } = input;
  const competitors = input.competitors ?? [];

  // Бенчмарк без достаточной выборки — не бенчмарк: перцентиль по 5 сайтам
  // выдаёт себя за рынок. Тогда честно уходим на сравнение с конкурентами.
  const requestedBenchmark = input.benchmark ?? null;
  const benchmark =
    requestedBenchmark && requestedBenchmark.sampleSize >= AEO_BENCHMARK_MIN_SAMPLE
      ? requestedBenchmark
      : null;

  const assumptions: AeoImpactAssumptions = {
    ...DEFAULT_AEO_ASSUMPTIONS,
    ...input.assumptions,
  };

  const target = pickTarget(competitors, benchmark);
  const lost = estimateLostRevenue({
    score: audit.score,
    targetScore: target.targetScore,
    assumptions,
  });

  return {
    meta: buildMeta(audit, benchmark, input.probe),
    score: audit.score,
    band: audit.band,
    deltaVsBenchmark:
      audit.score !== null && benchmark ? audit.score - benchmark.median : null,
    axes: buildAxes(audit, competitors, input.probe),
    competitors: buildBars(audit, competitors),
    impact: buildImpact(audit, benchmark, lost, assumptions, target),
    actionPlan: buildActionPlan(audit, input.facts),
    // Полный чек-лист для клиентского PDF: 24 проверки с evidence. `techReport`
    // содержит сырые ответы LLM и ошибки ресурсов — клиенту он не отдаётся.
    checks: audit.checks,
  };
}

export interface BuildTechnicalReportInput {
  audit: AuditResponse;
  facts?: SiteFacts | null;
  probes?: readonly AeoProbeRun[];
}

/**
 * Причина отказа ресурса: текст ошибки, иначе HTTP-код, иначе «недоступен».
 * `HTTP 0` читался бы как настоящий ответ с нулевым кодом.
 */
function resourceError(status: number, error: string | null): string {
  if (error) return error;
  return status > 0 ? `HTTP ${status}` : 'unreachable';
}

/**
 * Технический блок: что не удалось прочитать и что модели ответили.
 *
 * HTTP-коды берём из снимка (`facts.robots.status` и т.д.): `AuditResponse`
 * намеренно их не отдаёт, а Tech Ops без кода ошибки бесполезен.
 */
export function buildTechnicalReport(input: BuildTechnicalReportInput): AeoTechnicalReport {
  const { audit, facts } = input;
  const failedChecks: AeoFailedCheck[] = [];

  if (facts) {
    if (!facts.ok) {
      failedChecks.push({
        checkId: 'site_fetch',
        httpStatus: facts.status > 0 ? facts.status : null,
        error: resourceError(facts.status, facts.error),
        durationMs: null,
      });
    }
    if (!facts.robots.ok) {
      failedChecks.push({
        checkId: 'robots_txt',
        httpStatus: facts.robots.status > 0 ? facts.robots.status : null,
        error: resourceError(facts.robots.status, facts.robots.error),
        durationMs: null,
      });
    }
    if (!facts.sitemap.ok) {
      failedChecks.push({
        checkId: 'sitemap_access',
        httpStatus: facts.sitemap.status > 0 ? facts.sitemap.status : null,
        error: resourceError(facts.sitemap.status, facts.sitemap.error),
        durationMs: null,
      });
    }
    if (!facts.llmsTxt.ok) {
      failedChecks.push({
        checkId: 'llms_txt',
        httpStatus: facts.llmsTxt.status > 0 ? facts.llmsTxt.status : null,
        error: resourceError(facts.llmsTxt.status, facts.llmsTxt.error),
        durationMs: null,
      });
    }
  } else if (!audit.readable) {
    failedChecks.push({
      checkId: 'site_fetch',
      httpStatus: audit.meta.httpStatus > 0 ? audit.meta.httpStatus : null,
      error: audit.error ?? 'unreadable',
      durationMs: null,
    });
  }

  return {
    failedChecks,
    probes: [...(input.probes ?? [])],
  };
}
