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
  AuditVisibility,
} from '@/lib/aeo-audit/types';
import type { SiteFacts } from '@/lib/site-facts/types';

import {
  DEFAULT_AEO_ASSUMPTIONS,
  estimateLostRevenue,
  shareOfGap,
  type LostRevenueResult,
} from './lost-revenue';
import {
  profileById,
  rankFailedChecks,
  type AeoReportProfile,
} from './profiles';
import {
  AEO_AXIS_IDS,
  AEO_BENCHMARK_MIN_SAMPLE,
  type AeoActionItem,
  type AeoArtifact,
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
  type AeoReportProfileId,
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

/**
 * Цель для денег: рыночная (p75/конкурент) или абсолютная.
 *
 * Рыночная цель честна только как «разрыв с рынком». Если клиент уже лучше
 * конкурента, она даёт ноль, хотя у него могут быть десятки провалов. Поэтому
 * берём максимум из рыночного разрыва и суммы потерянных баллов: это уже
 * посчитанная рубрикой цена «если закрыть все провалы», без новых коэффициентов
 * конверсии и без двойного счёта.
 */
function pickImpactTarget(
  audit: AuditResponse,
  market: { targetScore: number | null; source: 'benchmark' | 'competitor' | null },
): { targetScore: number | null; source: 'benchmark' | 'competitor' | 'absolute' | null } {
  if (audit.score === null || audit.checks.length === 0) return market;

  const absoluteGap = totalLostPoints(audit);
  const marketGap =
    market.targetScore !== null ? Math.max(0, market.targetScore - audit.score) : 0;

  if (absoluteGap > marketGap) {
    return {
      targetScore: Math.min(100, audit.score + absoluteGap),
      source: 'absolute',
    };
  }

  if (market.targetScore !== null && market.source !== null) return market;

  // Цель уже достигнута и провалов нет: ноль — честный результат, но источника
  // сравнения нет. `target: null` не даёт UI подписать его чужим именем.
  return { targetScore: audit.score, source: null };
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

/**
 * Сколько проблем показываем владельцу и в деньгах: больше трёх не читается.
 * У профиля с акцентом топ-3 строится по его приоритету, у AEO — по рубрике.
 */
const IMPACT_ISSUES_LIMIT = 3;

function buildImpact(
  audit: AuditResponse,
  benchmark: AeoBenchmark | null,
  lost: LostRevenueResult,
  assumptions: AeoImpactAssumptions,
  target: { targetScore: number | null; source: 'benchmark' | 'competitor' | 'absolute' | null },
  profile: AeoReportProfile,
): AeoImpact {
  const totals = { points: totalLostPoints(audit), range: lost.monthlyUsd };

  /*
   * AEO: порядок рубрики (`topIssues`) — прежнее поведение, менять нельзя.
   * Web3 Trust: тот же набор проверок, но топ-3 по приоритету профиля
   * (Organization → sameAs → FAQ → llms.txt). Баллы и сумма не пересчитываются:
   * `headlineUsd` по-прежнему от всех потерянных баллов.
   */
  const issues: Array<{ checkId: AuditCheckId; points: number }> = profile.rerank
    ? rankFailedChecks(audit.checks, profile)
        .slice(0, IMPACT_ISSUES_LIMIT)
        .map((check) => ({
          checkId: check.id,
          points: Math.max(0, check.weight - check.points),
        }))
    : audit.topIssues.map((issue) => ({ checkId: issue.id, points: issue.points }));

  const items: AeoImpactItem[] = issues.map((issue) => ({
    ...issue,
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

function absoluteUrl(value: string | null | undefined, origin: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** `tel:+995...` / `mailto:hi@clinic.ge` → чистое значение без query. */
function contactValue(href: string | undefined, prefix: 'tel:' | 'mailto:'): string | null {
  if (!href) return null;
  const value = href.slice(prefix.length).split('?')[0]?.trim() ?? '';
  return value || null;
}

/**
 * Кандидат в `Organization.name`: короткое имя, не слоган.
 *
 * H1 и title на реальных сайтах часто оказываются предложением
 * («The React Framework for the Web», «Наймите команду AI-агентов…»).
 * Отсекаем длину, число слов, вопросительные/восклицательные знаки и длинные
 * тире. Точку оставляем: `mono.`, `Next.js`, `Vercel Inc.` — нормальные имена.
 */
function organizationNameCandidate(value: string | null | undefined): string | null {
  const text = collapse(value ?? '').replace(/^[\s"'«»“”]+|[\s"'«»“”]+$/g, '');
  if (!text) return null;
  if (text.length > 30) return null;
  if (/[!?;]/.test(text)) return null;
  if (/[—–|·]/.test(text)) return null;
  if (/\.\s/.test(text)) return null;

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 4) return null;

  return text;
}

/** Первый сегмент title до разделителя — обычно бренд, а не слоган. */
function titleNameCandidate(title: string): string | null {
  // ASCII-дефис режем только с пробелами: `e-commerce` — часть бренда,
  // а `Stripe - Financial Infrastructure` — разделитель.
  const first = title.split(/\s*[|—–·]\s*|\s+-\s+/)[0] ?? '';
  return organizationNameCandidate(first);
}

/** Домен — last resort: `clinic.ge` → `Clinic`, `blog.clinic.ge` → `Clinic`. */
function domainNameCandidate(origin: string): string | null {
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/^www\./, '');
    const labels = host.split('.').filter(Boolean);
    if (labels.length < 2) return null;

    const commonSecondLevel = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']);
    let index = labels.length - 2;
    if (commonSecondLevel.has(labels[index]) && index > 0) index -= 1;

    const base = labels[index];
    if (!base) return null;
    return organizationNameCandidate(base.charAt(0).toUpperCase() + base.slice(1));
  } catch {
    return null;
  }
}

function buildOrganization(facts: SiteFacts | null | undefined): AeoFixArtifact | null {
  if (!facts?.ok) return null;

  const org = facts.jsonLd.organization;
  const orgName = organizationNameCandidate(org?.name);
  const siteName = organizationNameCandidate(facts.siteName);
  const h1 = organizationNameCandidate(facts.h1);
  // Однословный H1 — сильный брендовый сигнал (`<h1>Dentland</h1>`). Длинный H1
  // почти всегда слоган, поэтому идёт после title и только как fallback.
  const h1Brand = h1 && h1.split(/\s+/).length === 1 ? h1 : null;
  const titleName = titleNameCandidate(facts.title);
  const domainName = domainNameCandidate(facts.origin);
  const name = orgName || siteName || h1Brand || titleName || h1 || domainName;
  const url = absoluteUrl(org?.url, facts.origin) ?? facts.origin;
  if (!name || !url) return null;

  const sameAs = Array.from(
    new Set(
      [
        ...(org?.sameAs ?? []),
        ...(facts.jsonLd.sameAsUrls ?? []),
        ...(facts.socialUrls ?? []),
      ]
        .map((item) => absoluteUrl(item, facts.origin))
        .filter((item): item is string => item !== null),
    ),
  ).slice(0, 10);

  const telephone =
    contactValue(
      facts.contactHrefs?.find((href) => /^tel:/i.test(href)),
      'tel:',
    ) ?? org?.telephone ?? null;
  const email =
    contactValue(
      facts.contactHrefs?.find((href) => /^mailto:/i.test(href)),
      'mailto:',
    ) ?? org?.email ?? null;
  const logo = absoluteUrl(facts.ogImage, facts.origin);
  const description = collapse(facts.description).slice(0, 300);

  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name,
    url,
  };

  if (sameAs.length > 0) data.sameAs = sameAs;
  if (telephone || email) {
    data.contactPoint = {
      '@type': 'ContactPoint',
      ...(telephone ? { telephone } : {}),
      ...(email ? { email } : {}),
    };
  }
  // Адрес только из разметки: склеивать его из текста страницы — угадывание.
  if (org?.address) data.address = org.address;
  if (logo) data.logo = logo;
  if (description) data.description = description;

  return {
    kind: 'jsonld',
    schemaType: 'Organization',
    content: JSON.stringify(data, null, 2),
  };
}

function buildFaqPage(facts: SiteFacts | null | undefined): AeoFixArtifact | null {
  if (!facts?.ok || facts.jsonLd.hasFaqPage) return null;

  const pairs = (facts.faqPairs ?? [])
    .filter((pair) => pair.question.includes('?') && pair.answer.trim().length >= 20)
    .slice(0, 5);
  // Один вопрос — ещё не FAQPage: шаблон с одной парой выглядит как заглушка.
  if (pairs.length < 2) return null;

  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pairs.map((pair) => ({
      '@type': 'Question',
      name: pair.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: pair.answer.trim(),
      },
    })),
  };

  return {
    kind: 'jsonld',
    schemaType: 'FAQPage',
    content: JSON.stringify(data, null, 2),
  };
}

function buildFix(
  checkId: AuditCheckId,
  facts: SiteFacts | null | undefined,
): AeoFixArtifact | null {
  if (checkId === 'llms_txt') {
    const content = buildLlmsTxt(facts);
    return content ? { kind: 'llms_txt', content } : null;
  }
  if (checkId === 'jsonld_organization') return buildOrganization(facts);
  if (checkId === 'jsonld_faq') return buildFaqPage(facts);
  return buildMetaArtifact(checkId, facts);
}

/**
 * Все применимые файлы, а не только топ-5 action plan. FAQPage часто имеет
 * небольшой вес и не попадает в топ, но без него handoff неполный.
 */
function buildArtifacts(
  audit: AuditResponse,
  facts: SiteFacts | null | undefined,
): AeoArtifact[] {
  const artifacts: AeoArtifact[] = [];
  for (const check of audit.checks) {
    if (check.status === 'pass') continue;
    const artifact = buildFix(check.id, facts);
    if (artifact) artifacts.push({ checkId: check.id, artifact });
  }
  return artifacts;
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
  profile: AeoReportProfile,
): AeoActionItem[] {
  /*
   * AEO: прежняя сортировка по потерянным баллам (её ждут старые отчёты и
   * тесты). Web3 Trust: приоритет профиля, затем потерянные баллы.
   */
  const ordered: AuditCheckResult[] = profile.rerank
    ? rankFailedChecks(audit.checks, profile)
    : audit.checks
        .filter((check: AuditCheckResult) => check.status !== 'pass')
        .map((check) => ({ check, lost: Math.max(0, check.weight - check.points) }))
        .sort((left, right) => right.lost - left.lost)
        .map((entry) => entry.check);

  return ordered.slice(0, ACTION_PLAN_LIMIT).map((check) => ({
    checkId: check.id,
    effort: effortOf(check.id),
    points: Math.max(0, check.weight - check.points),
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
  /**
   * Share of Voice из пробы. `null` — проба не запускалась или не дала ответов;
   * `undefined` — старый вызов без поля. В отчёт попадает как `null`, чтобы UI
   * не пришлось различать две формы пустоты.
   */
  visibility?: AuditVisibility | null;
  /**
   * Лицо отчёта. Не передано/неизвестно — `aeo`: прежний порядок топ-3 и плана.
   * `web3-trust` пересобирает их по приоритету Organization → sameAs → FAQ →
   * llms.txt, не меняя балл и чек-лист.
   */
  profile?: AeoReportProfileId;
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
  // Лицо отчёта: не передано — прежний AEO-порядок. Тексты профиля в JSON не
  // кладём — только код, как и версию рубрики (правило контракта в types.ts).
  const profile = profileById(input.profile);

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

  const marketTarget = pickTarget(competitors, benchmark);
  const target = pickImpactTarget(audit, marketTarget);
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
    impact: buildImpact(audit, benchmark, lost, assumptions, target, profile),
    actionPlan: buildActionPlan(audit, input.facts, profile),
    // Share of Voice — измеренный факт, а не проекция рубрики. Лежит отдельно
    // от `meta.probe`: там только «проба была/не была», а здесь — что спросили
    // и кого назвали. `null` означает «не измеряли», не «0%».
    visibility: input.visibility ?? null,
    artifacts: buildArtifacts(audit, input.facts),
    // Полный чек-лист для клиентского PDF: 24 проверки с evidence. `techReport`
    // содержит сырые ответы LLM и ошибки ресурсов — клиенту он не отдаётся.
    checks: audit.checks,
    profile: profile.id,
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
