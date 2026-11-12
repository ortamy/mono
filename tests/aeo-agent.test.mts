// AEO-Агент: ключ сайта, захват прогона, деньги и сборка отчёта.
//
// Все проверки — на чистых функциях: ни сети, ни БД, ни времени. Механика
// захвата (stale/backoff/exhausted) — самая дорогая ошибка в этом модуле: если
// она неверна, прогон либо зависает навсегда, либо жжёт токены в цикле, поэтому
// кейсы перечислены явно, а не «по одному хорошему примеру».

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
  AuditCategoryResult,
  AuditCheckResult,
  AuditResponse,
  AuditVisibility,
} from '../lib/aeo-audit/types.ts';
import { CATEGORY_WEIGHTS } from '../lib/aeo-audit/rubric.ts';
import type { SiteFacts } from '../lib/site-facts/types.ts';
import { buildClientReport, buildTechnicalReport } from '../lib/admin/aeo/build.ts';
import {
  countCriticalIssues,
  countIssues,
  countSummaryIssues,
  selectBusinessIssues,
} from '../lib/admin/aeo/business.ts';
import { clientChecksAsAudit } from '../lib/admin/aeo/checks.ts';
import { auditTechCsv, auditTechMarkdown } from '../lib/audit-tech.ts';
import {
  buildIntentPrompts,
  fallbackIntentModel,
  fallbackModel,
  mentionsSite,
  probeEnabled,
  probeModel,
  runVisibilityProbe,
  visibilityFromRuns,
} from '../lib/admin/aeo/probe.ts';
import { classifyRunError } from '../lib/admin/aeo/run.ts';
import { assertPublicHttpUrl, IntegrationUrlError } from '../lib/integrations/url-policy.ts';
import {
  DEFAULT_AEO_ASSUMPTIONS,
  estimateLostRevenue,
  shareOfGap,
} from '../lib/admin/aeo/lost-revenue.ts';
import {
  AEO_RUNNING_STALE_MS,
  AEO_RUN_MAX_ATTEMPTS,
  AeoStorageError,
  isAeoReportClaimable,
} from '../lib/admin/aeo/reports.ts';
import {
  AEO_MAX_COMPETITORS,
  AEO_REPORT_VERSION,
  aeoOriginKey,
  type AeoProbeRun,
} from '../lib/admin/aeo/types.ts';
import {
  AEO_AUDITOR_ALIAS,
  preflightSpecFor,
} from '../lib/agents/preflight.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* -------------------------------------------------------------------------- */
/* aeoOriginKey                                                               */
/* -------------------------------------------------------------------------- */

const originCases: Array<[string, string]> = [
  ['clinic.ge', 'clinic.ge'],
  ['https://clinic.ge', 'clinic.ge'],
  ['https://www.clinic.ge/', 'clinic.ge'],
  ['https://WWW.Clinic.GE/ru/services?x=1', 'clinic.ge'],
  ['http://clinic.ge:8080/path', 'clinic.ge'],
  ['  clinic.ge  ', 'clinic.ge'],
  ['clinic.ge/', 'clinic.ge'],
  ['', ''],
  ['   ', ''],
  ['http://', ''],
];

for (const [input, expected] of originCases) {
  check(
    `origin: ${JSON.stringify(input)} → ${JSON.stringify(expected)}`,
    aeoOriginKey(input) === expected,
    aeoOriginKey(input) === expected ? '' : `got ${JSON.stringify(aeoOriginKey(input))}`,
  );
}

// Два способа ввода одного сайта должны давать один ключ — на этом держится
// partial unique index «один активный прогон на сайт».
check(
  'origin: www и без www — один ключ',
  aeoOriginKey('https://www.clinic.ge') === aeoOriginKey('clinic.ge'),
);
check('origin: поддомен не схлопывается в корень', aeoOriginKey('blog.clinic.ge') === 'blog.clinic.ge');
check('лимит конкурентов не больше трёх', AEO_MAX_COMPETITORS === 3);

/* -------------------------------------------------------------------------- */
/* isAeoReportClaimable                                                       */
/* -------------------------------------------------------------------------- */

const NOW = new Date('2026-11-06T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const claimable = (
  status: 'pending' | 'running' | 'completed' | 'failed',
  attempts: number,
  startedAt: string | null,
  maxAttempts = AEO_RUN_MAX_ATTEMPTS,
) => isAeoReportClaimable({ status, attempts, startedAt }, NOW, maxAttempts);

check('claim: completed не берём', claimable('completed', 1, ago(1000)) === false);
check('claim: failed не берём', claimable('failed', 1, ago(1000)) === false);
check('claim: свежий pending берём', claimable('pending', 0, null) === true);
check(
  'claim: pending в backoff не берём',
  claimable('pending', 1, ago(10_000)) === false,
  `started 10s ago, backoff 30s`,
);
check('claim: pending после backoff берём', claimable('pending', 1, ago(31_000)) === true);
check(
  'claim: backoff растёт с попыткой',
  claimable('pending', 2, ago(45_000), 3) === false &&
    claimable('pending', 2, ago(61_000), 3) === true,
);
check(
  'claim: свежий running — чужой воркер',
  claimable('running', 1, ago(60_000)) === false,
);
check(
  'claim: running старше stale берём',
  claimable('running', 1, ago(AEO_RUNNING_STALE_MS + 1000)) === true,
);
check(
  'claim: running без started_at — брошенный',
  claimable('running', 1, null) === true,
);
check(
  'claim: попытки исчерпаны — не берём',
  claimable('pending', AEO_RUN_MAX_ATTEMPTS, null) === false,
);
check(
  'claim: исчерпанный running не берём никогда',
  claimable('running', AEO_RUN_MAX_ATTEMPTS, ago(AEO_RUNNING_STALE_MS * 10)) === false,
);
check(
  'claim: pending без времени старта берём',
  claimable('pending', 1, null) === true,
);
check(
  'claim: одна попытка из одной — исчерпано',
  claimable('pending', 1, null, 1) === false,
);

/* -------------------------------------------------------------------------- */
/* estimateLostRevenue                                                        */
/* -------------------------------------------------------------------------- */

const assumptions = { aiReferredVisits: 1000, conversion: 0.05, avgDealUsd: 200 };

const noScore = estimateLostRevenue({ score: null, targetScore: 80, assumptions });
check(
  'revenue: нет балла → insufficientData, без чисел',
  noScore.insufficientData && noScore.monthlyUsd === null && noScore.reason === 'no_score',
);

const noTarget = estimateLostRevenue({ score: 60, targetScore: null, assumptions });
check(
  'revenue: нет цели → insufficientData, без чисел',
  noTarget.insufficientData && noTarget.monthlyUsd === null,
);
check('revenue: причина — no_target', noTarget.reason === 'no_target');

const badConversion = estimateLostRevenue({
  score: 60,
  targetScore: 80,
  assumptions: { ...assumptions, conversion: 0 },
});
check(
  'revenue: конверсия 0 → insufficient_data, а не нули',
  badConversion.insufficientData && badConversion.reason === 'invalid_assumptions',
);

const badDeal = estimateLostRevenue({
  score: 60,
  targetScore: 80,
  assumptions: { ...assumptions, avgDealUsd: Number.NaN },
});
check('revenue: NaN в чеке → invalid_assumptions', badDeal.reason === 'invalid_assumptions');

const done = estimateLostRevenue({ score: 60, targetScore: 80, assumptions });
check('revenue: разрыв 20 баллов', done.gap === 20);
check('revenue: лиды 6–10/мес', done.leadsMonth?.low === 6 && done.leadsMonth?.high === 10);
check('revenue: деньги 1200–2000 $/мес', done.monthlyUsd?.low === 1200 && done.monthlyUsd?.high === 2000);
check('revenue: не помечено как insufficient', done.insufficientData === false && done.reason === null);

const achieved = estimateLostRevenue({ score: 85, targetScore: 80, assumptions });
check(
  'revenue: цель достигнута → нули, но данных хватает',
  achieved.gap === 0 &&
    achieved.monthlyUsd?.high === 0 &&
    achieved.insufficientData === false,
);

const clamped = estimateLostRevenue({ score: -10, targetScore: 120, assumptions });
check('revenue: входы клампятся в 0..100', clamped.gap === 100);

check('shareOfGap: сумма долей ≤ 1', shareOfGap(10, 10) === 1 && shareOfGap(15, 10) === 1);
check('shareOfGap: ноль при пустом знаменателе', shareOfGap(5, 0) === 0);
check(
  'DEFAULT_AEO_ASSUMPTIONS: конверсия — доля в (0, 1]',
  DEFAULT_AEO_ASSUMPTIONS.conversion > 0 && DEFAULT_AEO_ASSUMPTIONS.conversion <= 1,
);

/* -------------------------------------------------------------------------- */
/* buildClientReport / buildTechnicalReport                                   */
/* -------------------------------------------------------------------------- */

function category(id: keyof typeof CATEGORY_WEIGHTS, ratio: number): AuditCategoryResult {
  const weight = CATEGORY_WEIGHTS[id];
  return { id, weight, points: Math.round(weight * ratio) };
}

function audit(overrides: Partial<AuditResponse> = {}): AuditResponse {
  return {
    ok: true,
    version: 'aeo-readiness-v1',
    readable: true,
    score: 60,
    band: 'watch',
    categories: [
      category('discovery', 0.5),
      category('llms', 0.5),
      category('schema', 0.5),
      category('structure', 0.5),
      category('meta', 0.5),
      category('trust', 0.5),
      category('technical', 0.5),
    ],
    checks: [],
    topIssues: [],
    meta: { httpStatus: 200, jsRendered: false, truncated: false },
    checkedAt: '2026-11-06T10:00:00.000Z',
    url: { requested: 'https://clinic.ge', final: 'https://clinic.ge/' },
    ...overrides,
  };
}

const failLlm: AuditCheckResult = {
  id: 'llms_txt',
  category: 'llms',
  weight: 8,
  points: 0,
  status: 'fail',
  evidence: 'llms.txt: 404',
};

/* --- бизнес-слой: критические ошибки и топ-3 --- */

const businessChecks: AuditCheckResult[] = [
  failLlm,
  {
    id: 'title',
    category: 'meta',
    weight: 4,
    points: 1,
    status: 'fail',
    evidence: 'title: 5 chars',
  },
  {
    id: 'description',
    category: 'meta',
    weight: 4,
    points: 4,
    status: 'pass',
    evidence: 'description: ok',
  },
];

check('business: критической считается потеря ≥ 4 баллов', countCriticalIssues(businessChecks) === 1);
check('business: без чек-листа критических — 0, а не NaN', countCriticalIssues([]) === 0);
check('business: issues считает partial/fail, но не pass', countIssues(businessChecks) === 2);
check('business: без FAIL-ов summary — 0', countSummaryIssues([]) === 0);
check(
  'business: при 1–3 мелких FAIL-ах summary не равен нулю',
  countSummaryIssues([
    { id: 'title', category: 'meta', weight: 4, points: 1, status: 'fail', evidence: '' },
    { id: 'lang', category: 'meta', weight: 2, points: 0, status: 'fail', evidence: '' },
  ]) === 2,
);
check(
  'business: больше трёх FAIL-ов считаются все, даже если каждый лёгкий',
  countSummaryIssues([
    { id: 'title', category: 'meta', weight: 4, points: 1, status: 'fail', evidence: '' },
    { id: 'lang', category: 'meta', weight: 2, points: 0, status: 'fail', evidence: '' },
    { id: 'canonical', category: 'meta', weight: 4, points: 2, status: 'fail', evidence: '' },
    { id: 'alt_text', category: 'structure', weight: 2, points: 1, status: 'fail', evidence: '' },
  ]) === 4,
);
check(
  'business: unavailable не считается ошибкой сайта',
  countIssues([
    { id: 'reviews', category: 'trust', weight: 4, points: 0, status: 'unavailable', evidence: '' },
  ]) === 0,
);

const businessItems = [
  { checkId: 'llms_txt' as const, points: 8, usdMonth: { low: 10, high: 20 } },
  { checkId: 'title' as const, points: 3, usdMonth: null },
  { checkId: 'description' as const, points: 1, usdMonth: null },
  { checkId: 'canonical' as const, points: 2, usdMonth: null },
];
const selected = selectBusinessIssues(businessChecks, businessItems);
check('business: топ-3 берётся из impact.items', selected.length === 3 && selected[0].checkId === 'llms_txt');
check(
  'business: fallback сортирует проверки по потерянным баллам',
  selectBusinessIssues(businessChecks, [])[0]?.checkId === 'llms_txt' &&
    selectBusinessIssues(businessChecks, []).length === 2,
);
check('business: пустой отчёт не выдумывает проблем', selectBusinessIssues([], []).length === 0);

/* --- чек-лист клиента: адаптер и экспорт --- */

const half = buildClientReport({ audit: audit() });
const clientWithChecks = {
  ...half,
  checks: businessChecks,
  meta: {
    ...half.meta,
    requestedUrl: 'https://clinic.ge',
    finalUrl: 'https://clinic.ge/',
    httpStatus: 200,
  },
};
const checksAudit = clientChecksAsAudit(clientWithChecks, 'clinic.ge');
check(
  'checks: адаптер сохраняет проверки и мету',
  checksAudit.checks.length === 3 &&
    checksAudit.url.final === 'https://clinic.ge/' &&
    checksAudit.version === half.meta.rubricVersion,
);
check(
  'checks: CSV строится из clientReport',
  auditTechCsv(checksAudit, 'ru').split('\r\n').length === 4,
);
check(
  'checks: Markdown строится из clientReport',
  auditTechMarkdown(checksAudit, 'ru').includes('llms_txt') &&
    auditTechMarkdown(checksAudit, 'ru').includes('title'),
);
check('axes: четыре оси по 50 при половине категорий', half.axes.slice(0, 4).every((axis) => axis.you === 50));
check('axes: веса осей в сумме 100', half.axes.reduce((sum, axis) => sum + (axis.weight ?? 0), 0) === 100);
check('axes: mentions без пробы — null, а не 0', half.axes[4].you === null && half.axes[4].weight === null);
check('axes: benchmark без конкурентов — null', half.axes.slice(0, 4).every((axis) => axis.benchmark === null));
check('bars: свой сайт первым', half.competitors[0].isOwn === true && half.competitors.length === 1);
check('report: score продублирован из аудита', half.score === 60 && half.band === 'watch');

const withCompetitors = buildClientReport({
  audit: audit({ score: 50, categories: [category('discovery', 0.25), category('llms', 0.25)] }),
  competitors: [
    { url: 'https://a-clinic.ge', audit: audit({ score: 80, url: { requested: 'https://a-clinic.ge', final: 'https://a-clinic.ge/' } }) },
    { url: 'https://b-clinic.ge', audit: null },
  ],
  benchmark: { p75: 75, median: 65, sampleSize: 42 },
  assumptions: { aiReferredVisits: 1000, conversion: 0.05, avgDealUsd: 200 },
});

check('bars: свой сайт + оба конкурента', withCompetitors.competitors.length === 3);
check('bars: нечитаемый конкурент — null, а не 0', withCompetitors.competitors[2].score === null);
check(
  'axes: benchmark = медиана конкурентов (читаемых)',
  withCompetitors.axes[0].benchmark === 50,
  `readability конкурента = 50 (половина категорий)`,
);
check(
  'report: deltaVsBenchmark от медианы базы',
  withCompetitors.deltaVsBenchmark !== null && withCompetitors.meta.benchmark?.median === 65,
);
// score 50, p75 75 → gap 25 → (1000*0.05*0.25)*200 = 2500
check(
  'impact: деньги считаются от p75',
  withCompetitors.impact.headlineUsd?.high === 2500 &&
    withCompetitors.impact.insufficientData === false,
  JSON.stringify(withCompetitors.impact.headlineUsd),
);
check('impact: допущения прокинуты в отчёт', withCompetitors.impact.assumptions.avgDealUsd === 200);
check(
  'impact: без чек-листа и рынка — insufficient, не выдуманный $0',
  half.impact.insufficientData === true && half.impact.headlineUsd === null,
);

const absoluteChecks: AuditCheckResult[] = [
  { id: 'llms_txt', category: 'llms', weight: 8, points: 0, status: 'fail', evidence: '' },
  { id: 'jsonld_offer', category: 'schema', weight: 4, points: 0, status: 'fail', evidence: '' },
  { id: 'jsonld_faq', category: 'schema', weight: 4, points: 0, status: 'fail', evidence: '' },
  { id: 'title', category: 'meta', weight: 4, points: 0, status: 'fail', evidence: '' },
];
const absolute = buildClientReport({
  audit: audit({ score: 80, checks: absoluteChecks }),
  competitors: [
    {
      url: 'https://weaker.ge',
      audit: audit({ score: 75, url: { requested: 'https://weaker.ge', final: 'https://weaker.ge/' } }),
    },
  ],
});
check(
  'impact: клиент лучше конкурента, но провалы дают абсолютный разрыв',
  absolute.impact.target?.source === 'absolute' &&
    absolute.impact.target.score === 100 &&
    (absolute.impact.headlineUsd?.high ?? 0) > 0,
);
check(
  'impact: абсолютный разрыв не теряет верхнюю границу',
  absolute.impact.headlineUsd?.high === 1200 && absolute.impact.headlineUsd.low === 720,
);

const perfect = buildClientReport({
  audit: audit({
    score: 100,
    checks: [{ id: 'llms_txt', category: 'llms', weight: 8, points: 8, status: 'pass', evidence: '' }],
  }),
  competitors: [
    { url: 'https://weaker.ge', audit: audit({ score: 70, url: { requested: 'https://weaker.ge', final: 'https://weaker.ge/' } }) },
  ],
});
check(
  'impact: 100/100 — честный ноль, а не insufficient',
  perfect.impact.headlineUsd?.high === 0 && perfect.impact.insufficientData === false,
);

const unreadable = buildClientReport({
  audit: audit({
    readable: false,
    score: null,
    band: null,
    categories: [],
    checks: [],
    error: 'unreadable',
  }),
});
check(
  'unreadable: оси null, деньги null, insufficientData',
  unreadable.axes.every((axis) => axis.you === null) &&
    unreadable.impact.insufficientData &&
    unreadable.impact.headlineUsd === null,
);
check('unreadable: отчёт не падает и score null', unreadable.score === null);

/* --- fix artifacts --- */

function facts(overrides: Partial<SiteFacts> = {}): SiteFacts {
  return {
    requestedUrl: 'https://clinic.ge',
    origin: 'https://clinic.ge',
    fetchedAt: '2026-11-06T10:00:00.000Z',
    status: 200,
    ok: true,
    error: null,
    title: 'Стоматология в Тбилиси — лечение без боли',
    description: 'Лечим зубы взрослым и детям. Запись онлайн, рассрочка, гарантия.',
    h1: 'Стоматология в Тбилиси',
    h1Count: 1,
    headings: [
      { level: 1, text: 'Стоматология в Тбилиси' },
      { level: 2, text: 'Услуги' },
      { level: 2, text: 'Цены' },
    ],
    lang: 'ru',
    canonical: 'https://clinic.ge/',
    ogImage: 'https://clinic.ge/og.png',
    noindex: false,
    firstParagraph: 'Лечим зубы взрослым и детям. Запись онлайн, рассрочка, гарантия.',
    wordCount: 320,
    imagesTotal: 4,
    imagesWithAlt: 2,
    hreflangCount: 0,
    textLength: 1800,
    jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
    robots: {
      ok: true,
      status: 200,
      text: 'User-agent: *\nAllow: /',
      sitemapLine: true,
      blockedBots: [],
      allowedBots: [],
      error: null,
    },
    llmsTxt: { ok: false, status: 404, text: '', chars: 0, finalUrl: '', error: 'not found', truncated: false },
    sitemap: {
      ok: false,
      status: 403,
      text: '',
      chars: 0,
      finalUrl: '',
      error: 'forbidden',
      truncated: false,
      urls: 0,
    },
    contactLinks: 3,
    socialLinks: 2,
    contactPageLink: true,
    reviewsSignal: true,
    jsRendered: false,
    truncated: false,
    ...overrides,
  };
}

const withFix = buildClientReport({
  audit: audit({ checks: [failLlm], topIssues: [{ id: 'llms_txt', points: 8, severity: 'high' }] }),
  facts: facts(),
  benchmark: { p75: 75, median: 65, sampleSize: 42 },
  assumptions: { aiReferredVisits: 1000, conversion: 0.05, avgDealUsd: 200 },
});

check('plan: задача по llms.txt первая', withFix.actionPlan[0]?.checkId === 'llms_txt');
check('plan: llms.txt собран как артефакт', withFix.actionPlan[0]?.fix?.kind === 'llms_txt');

const llmsArtifact = withFix.actionPlan[0]?.fix;
check(
  'plan: llms.txt содержит заголовок и контакт',
  llmsArtifact?.kind === 'llms_txt' &&
    llmsArtifact.content.includes('# Стоматология в Тбилиси — лечение без боли') &&
    llmsArtifact.content.includes('https://clinic.ge'),
);
check('plan: effort взят из рубрики', withFix.actionPlan[0]?.effort === 1);
check('impact: денежные item раскладываются по проверкам', withFix.impact.items[0]?.usdMonth !== null);

/* --- JSON-LD artifacts: только из фактов, без выдуманных полей --- */

const schemaChecks: AuditCheckResult[] = [
  {
    id: 'jsonld_organization',
    category: 'schema',
    weight: 5,
    points: 0,
    status: 'fail',
    evidence: 'schema: no Organization/LocalBusiness',
  },
  {
    id: 'jsonld_faq',
    category: 'schema',
    weight: 4,
    points: 0,
    status: 'fail',
    evidence: 'schema: no FAQPage',
  },
];

const schemaFacts = facts({
  jsonLd: {
    blocks: 2,
    types: ['Organization'],
    hasFaqPage: false,
    hasSameAs: true,
    invalidBlocks: 0,
    sameAsUrls: ['https://t.me/clinic'],
    organization: {
      name: 'Clinic',
      url: 'https://clinic.ge',
      telephone: null,
      email: null,
      address: 'Тбилиси, ул. Руставели 1',
      sameAs: ['https://t.me/clinic'],
    },
    faqPairs: [],
  },
  contactHrefs: ['tel:+995555000000', 'mailto:hi@clinic.ge'],
  socialUrls: ['https://instagram.com/clinic'],
  faqPairs: [
    {
      question: 'Сколько стоит имплант?',
      answer: 'Имплант стоит от 1500 лари, включая консультацию и снимок.',
    },
    {
      question: 'Есть ли рассрочка?',
      answer: 'Да, рассрочка на шесть месяцев без переплаты и первого взноса.',
    },
  ],
});

const withSchema = buildClientReport({
  audit: audit({ checks: schemaChecks }),
  facts: schemaFacts,
});

const orgArtifact = withSchema.artifacts?.find(
  (item) => item.checkId === 'jsonld_organization',
)?.artifact;
const orgJson =
  orgArtifact?.kind === 'jsonld' && orgArtifact.schemaType === 'Organization'
    ? (JSON.parse(orgArtifact.content) as Record<string, unknown>)
    : null;
check(
  'artifacts: Organization собран как валидный JSON-LD',
  orgArtifact?.kind === 'jsonld' &&
    orgArtifact.schemaType === 'Organization' &&
    orgJson?.['@context'] === 'https://schema.org' &&
    orgJson?.['@type'] === 'Organization',
);
check(
  'artifacts: Organization берёт реальные name/url/address/контакты',
  orgJson?.name === 'Clinic' &&
    orgJson?.url === 'https://clinic.ge/' &&
    orgJson?.address === 'Тбилиси, ул. Руставели 1' &&
    (orgJson?.contactPoint as Record<string, unknown>)?.telephone === '+995555000000' &&
    (orgJson?.contactPoint as Record<string, unknown>)?.email === 'hi@clinic.ge',
);
check(
  'artifacts: sameAs объединяет JSON-LD и соцссылки',
  Array.isArray(orgJson?.sameAs) &&
    orgJson.sameAs.includes('https://t.me/clinic') &&
    orgJson.sameAs.includes('https://instagram.com/clinic'),
);

const faqArtifact = withSchema.artifacts?.find((item) => item.checkId === 'jsonld_faq')?.artifact;
const faqJson =
  faqArtifact?.kind === 'jsonld' && faqArtifact.schemaType === 'FAQPage'
    ? (JSON.parse(faqArtifact.content) as { mainEntity?: unknown[] })
    : null;
check(
  'artifacts: FAQPage собран из двух видимых пар',
  faqArtifact?.kind === 'jsonld' &&
    faqArtifact.schemaType === 'FAQPage' &&
    faqJson?.mainEntity?.length === 2,
);

const noFaqArtifact = buildClientReport({
  audit: audit({
    checks: [
      {
        id: 'jsonld_faq',
        category: 'schema',
        weight: 4,
        points: 0,
        status: 'fail',
        evidence: 'schema: no FAQPage',
      },
    ],
  }),
  facts: facts({
    faqPairs: [
      {
        question: 'Сколько стоит имплант?',
        answer: 'Имплант стоит от 1500 лари, включая консультацию и снимок.',
      },
    ],
  }),
});
check(
  'artifacts: одной пары мало для FAQPage',
  noFaqArtifact.artifacts?.some((item) => item.checkId === 'jsonld_faq') !== true,
);

const noAddressFacts = facts({
  jsonLd: {
    blocks: 1,
    types: ['Organization'],
    hasFaqPage: false,
    hasSameAs: false,
    invalidBlocks: 0,
    organization: {
      name: 'Clinic',
      url: 'https://clinic.ge',
      telephone: null,
      email: null,
      address: null,
      sameAs: [],
    },
    faqPairs: [],
  },
});
const noAddress = buildClientReport({
  audit: audit({
    checks: [
      {
        id: 'jsonld_organization',
        category: 'schema',
        weight: 5,
        points: 0,
        status: 'fail',
        evidence: 'schema: no Organization',
      },
    ],
  }),
  facts: noAddressFacts,
});
const noAddressArtifact = noAddress.artifacts?.find(
  (item) => item.checkId === 'jsonld_organization',
)?.artifact;
const noAddressJson =
  noAddressArtifact?.kind === 'jsonld'
    ? (JSON.parse(noAddressArtifact.content) as Record<string, unknown>)
    : null;
check(
  'artifacts: без адреса поле address не выдумывается',
  noAddressJson !== null && !('address' in noAddressJson),
);

const titleOnly = buildClientReport({
  audit: audit({
    checks: [
      {
        id: 'jsonld_organization',
        category: 'schema',
        weight: 5,
        points: 0,
        status: 'fail',
        evidence: 'schema: no Organization',
      },
    ],
  }),
  facts: facts({ h1: '', title: 'Clinic Title' }),
});
const titleOnlyArtifact = titleOnly.artifacts?.find(
  (item) => item.checkId === 'jsonld_organization',
)?.artifact;
check(
  'artifacts: пустой H1 не мешает fallback на title',
  titleOnlyArtifact?.kind === 'jsonld' &&
    (JSON.parse(titleOnlyArtifact.content) as Record<string, unknown>).name === 'Clinic Title',
);

const orgNameCheck: AuditCheckResult = {
  id: 'jsonld_organization',
  category: 'schema',
  weight: 5,
  points: 0,
  status: 'fail',
  evidence: 'schema: no Organization',
};

function organizationName(overrides: Partial<SiteFacts>): string | null {
  const report = buildClientReport({
    audit: audit({ checks: [orgNameCheck] }),
    facts: facts(overrides),
  });
  const artifact = report.artifacts?.find(
    (item) => item.checkId === 'jsonld_organization',
  )?.artifact;
  if (!artifact || artifact.kind !== 'jsonld') return null;
  return (JSON.parse(artifact.content) as { name?: string }).name ?? null;
}

check(
  'name: og:site_name выигрывает у слоганов в H1/title',
  organizationName({
    siteName: 'mono.',
    h1: 'Наймите команду AI-агентов для вашего бизнеса',
    title: 'Маркетплейс AI-агентов — наймите команду для бизнеса',
  }) === 'mono.',
);
check(
  'name: существующий Organization.name важнее og:site_name',
  organizationName({
    siteName: 'Vercel',
    jsonLd: {
      blocks: 1,
      types: ['Organization'],
      hasFaqPage: false,
      hasSameAs: false,
      invalidBlocks: 0,
      organization: {
        name: 'Vercel Inc.',
        url: 'https://vercel.com',
        telephone: null,
        email: null,
        address: null,
        sameAs: [],
      },
    },
  }) === 'Vercel Inc.',
);
check(
  'name: длинный H1/слоган отбрасывается',
  organizationName({
    siteName: '',
    h1: 'The React Framework for the Web',
    title: 'Next.js by Vercel - The React Framework',
  }) === 'Next.js by Vercel',
);
check(
  'name: однословный H1 — бренд, даже если title про услугу',
  organizationName({
    siteName: '',
    h1: 'Dentland',
    title: 'Стоматология в Тбилиси — лечение без боли',
  }) === 'Dentland',
);
check(
  'name: если нет короткого кандидата — домен без TLD',
  organizationName({
    siteName: '',
    h1: 'Лечим зубы без боли и страха каждый день',
    title: 'Очень длинное описание клиники с имплантацией и лечением',
  }) === 'Clinic',
);

const titleFix = buildClientReport({
  audit: audit({
    checks: [
      { id: 'title', category: 'meta', weight: 6, points: 3, status: 'partial', evidence: 'title 82 chars' },
    ],
  }),
  facts: facts({ title: `${'Очень длинный заголовок '.repeat(5)}про стоматологию` }),
});
const titleArtifact = titleFix.actionPlan[0]?.fix;
check('plan: title → готовый тег', titleArtifact?.kind === 'meta' && titleArtifact.content.startsWith('<title>'));
check(
  'plan: title обрезан до 60 символов',
  titleArtifact?.kind === 'meta' && titleArtifact.content.length <= '<title>'.length + 60 + '</title>'.length,
);

const technical = buildTechnicalReport({ audit: audit(), facts: facts() });
check('tech: llms.txt в failed checks с 404', technical.failedChecks.some((item) => item.checkId === 'llms_txt' && item.httpStatus === 404));
check('tech: sitemap 403 в failed checks', technical.failedChecks.some((item) => item.checkId === 'sitemap_access' && item.httpStatus === 403));
check('tech: успешный robots не попадает в ошибки', !technical.failedChecks.some((item) => item.checkId === 'robots_txt'));

const unreadableTech = buildTechnicalReport({ audit: audit({ readable: false, score: null, error: 'unreadable' }) });
check('tech: нечитаемый сайт → site_fetch', unreadableTech.failedChecks[0]?.checkId === 'site_fetch');

/* --- cap: радар не должен противоречить общему баллу --- */

const capped = buildClientReport({
  audit: audit({
    score: 49,
    categories: [
      category('discovery', 1),
      category('llms', 1),
      category('schema', 1),
      category('structure', 1),
      category('meta', 1),
      category('trust', 1),
      category('technical', 1),
    ],
    meta: { httpStatus: 200, jsRendered: false, truncated: false, cap: 49 },
  }),
});
check('cap: оси урезаны тем же потолком', capped.axes.slice(0, 4).every((axis) => axis.you === 49));
check('cap: потолок виден в meta', capped.meta.cap === 49);
check('cap: общий балл не выше потолка', capped.score !== null && capped.score <= 49);

/* --- цель расчёта денег: бенчмарк vs конкурент --- */

const competitorTarget = buildClientReport({
  audit: audit({ score: 50 }),
  competitors: [
    {
      url: 'https://a-clinic.ge',
      audit: audit({ score: 80, url: { requested: 'https://a-clinic.ge', final: 'https://a-clinic.ge/' } }),
    },
  ],
});
check(
  'impact: без базы цель — лучший конкурент',
  competitorTarget.impact.target?.source === 'competitor' && competitorTarget.impact.target?.score === 80,
);
check('impact: деньги считаются от конкурента', competitorTarget.impact.headlineUsd?.high === 1800);

const tinySample = buildClientReport({
  audit: audit({ score: 50 }),
  benchmark: { p75: 90, median: 85, sampleSize: 5 },
  competitors: [
    {
      url: 'https://a-clinic.ge',
      audit: audit({ score: 70, url: { requested: 'https://a-clinic.ge', final: 'https://a-clinic.ge/' } }),
    },
  ],
});
check(
  'benchmark: выборка меньше порога игнорируется',
  tinySample.meta.benchmark === null && tinySample.deltaVsBenchmark === null,
);
check(
  'benchmark: малая выборка → сравнение с конкурентом',
  tinySample.impact.target?.source === 'competitor' && tinySample.impact.target?.score === 70,
);

/* --- артефакты: не выдавать не-фикс и экранировать текст --- */

const shortTitle = buildClientReport({
  audit: audit({
    checks: [{ id: 'title', category: 'meta', weight: 4, points: 0, status: 'fail', evidence: 'title 12 chars' }],
  }),
  facts: facts({ title: 'Стоматология' }),
});
check('plan: короткий title не выдаётся как «готовый фикс»', shortTitle.actionPlan[0]?.fix === null);

const escaped = buildClientReport({
  audit: audit({
    checks: [{ id: 'description', category: 'meta', weight: 4, points: 0, status: 'fail', evidence: 'description too long' }],
  }),
  facts: facts({ description: `Лечим "зубы" & дёсны <без боли> ${'очень длинный текст '.repeat(20)}` }),
});
const escapedFix = escaped.actionPlan[0]?.fix;
check(
  'plan: описание экранируется в атрибуте',
  escapedFix?.kind === 'meta' &&
    escapedFix.content.includes('&quot;') &&
    escapedFix.content.includes('&amp;') &&
    escapedFix.content.includes('&lt;'),
);

const deadSite = buildTechnicalReport({
  audit: audit({ readable: false, score: null, error: 'unreadable' }),
  facts: facts({ ok: false, status: 0, error: 'timeout' }),
});
check(
  'tech: недоступный сайт — без HTTP-кода, но с причиной',
  deadSite.failedChecks[0]?.checkId === 'site_fetch' &&
    deadSite.failedChecks[0]?.httpStatus === null &&
    deadSite.failedChecks[0]?.error === 'timeout',
);
check('tech: длительность не выдумывается', deadSite.failedChecks.every((item) => item.durationMs === null));

const allocated = withFix.impact.items.reduce((sum, item) => sum + (item.usdMonth?.high ?? 0), 0);
check(
  'impact: атрибуция топ-3 не больше общего диапазона',
  withFix.impact.headlineUsd !== null && allocated <= withFix.impact.headlineUsd.high,
);

/* --- проба: интенты, сводка, флаг --- */

const intentPrompts = buildIntentPrompts([
  'лучшая стоматология в тбилиси',
  'сколько стоит имплант в тбилиси',
  'лечение зубов без боли тбилиси',
  'стоматология рядом со мной',
  'рассрочка на имплантацию',
]);
check('probe: ровно пять интентов', intentPrompts.length === 5);
check(
  'probe: у каждого промпта стабильный id',
  intentPrompts.every((prompt, index) => prompt.id === `intent_${index + 1}`),
);
check(
  'probe: пустые и повторные интенты не проходят',
  buildIntentPrompts(['', '  ', 'запрос', 'ЗАПРОС', 'другой']).length === 2,
);

const sampleVisibility: AuditVisibility = {
  model: 'perplexity/sonar',
  queryModel: 'openai/gpt-4o-mini',
  measuredAt: '2026-11-06T10:00:00.000Z',
  cached: false,
  asked: 5,
  answered: 4,
  mentioned: 2,
  percent: 40,
  queries: [
    { query: 'лучшая стоматология в тбилиси', mentioned: true },
    { query: 'сколько стоит имплант в тбилиси', mentioned: false },
    { query: 'лечение зубов без боли тбилиси', mentioned: true },
    { query: 'стоматология рядом со мной', mentioned: false },
    { query: 'рассрочка на имплантацию', mentioned: null },
  ],
};

const withVisibility = buildClientReport({ audit: audit(), visibility: sampleVisibility });
check(
  'report: visibility сохраняется в clientReport',
  withVisibility.visibility?.asked === 5 && withVisibility.visibility?.mentioned === 2,
);
check(
  'report: без пробы visibility — null, а не 0',
  half.visibility === null,
);
check('report: версия контракта v3', AEO_REPORT_VERSION === 'aeo-report-v3');

function probeRun(overrides: Partial<AeoProbeRun> = {}): AeoProbeRun {
  return {
    promptId: 'intent_1',
    prompt: 'запрос',
    model: 'perplexity/sonar',
    found: null,
    rank: null,
    citations: [],
    answer: '',
    httpStatus: null,
    durationMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    tokens: 0,
    costUsd: 0,
    error: null,
    ...overrides,
  };
}

const mixedRuns = [
  probeRun({ promptId: 'intent_1', prompt: 'a', found: true, rank: 1 }),
  probeRun({ promptId: 'intent_2', prompt: 'b', found: false }),
  probeRun({ promptId: 'intent_3', prompt: 'c', found: null, error: '500' }),
];
const mixedVisibility = visibilityFromRuns(mixedRuns, {
  model: 'perplexity/sonar',
  queryModel: 'openai/gpt-4o-mini',
  measuredAt: '2026-11-06T10:00:00.000Z',
});
check(
  'visibility: знаменатель — заданные запросы',
  mixedVisibility?.asked === 3 &&
    mixedVisibility.answered === 2 &&
    mixedVisibility.mentioned === 1 &&
    mixedVisibility.percent === 33,
);
check(
  'visibility: ошибка провайдера — null в строке, не false',
  mixedVisibility?.queries[2].mentioned === null,
);
check(
  'visibility: ноль ответов — null, а не 0%',
  visibilityFromRuns([probeRun({ found: null })], {
    model: 'perplexity/sonar',
    queryModel: null,
    measuredAt: '2026-11-06T10:00:00.000Z',
  }) === null,
);
check(
  'visibility: измеренный ноль — это 0%, а не null',
  visibilityFromRuns([probeRun({ found: false })], {
    model: 'perplexity/sonar',
    queryModel: null,
    measuredAt: '2026-11-06T10:00:00.000Z',
  })?.percent === 0,
);

const fallbackVisibility = visibilityFromRuns([probeRun({ found: false })], {
  model: 'nvidia/nemotron-3.5-lightning:free',
  queryModel: 'cohere/north-mini-code:free',
  measuredAt: '2026-11-06T10:00:00.000Z',
  fallback: true,
  webSearch: false,
});
check(
  'visibility: резервная модель помечена fallback и без веб-поиска',
  fallbackVisibility?.fallback === true && fallbackVisibility.webSearch === false,
);

/* --- флаг и модель пробы --- */

const probeEnv = (values: Record<string, string>): NodeJS.ProcessEnv =>
  values as NodeJS.ProcessEnv;

check('probe: без флага выключена', probeEnabled(probeEnv({ OPENROUTER_API_KEY: 'k' })) === false);
check(
  'probe: флаг включён, но нет ключа — выключена',
  probeEnabled(probeEnv({ AEO_PROBE_ENABLED: '1' })) === false,
);
check(
  'probe: флаг и ключ — включена',
  probeEnabled(probeEnv({ AEO_PROBE_ENABLED: '1', OPENROUTER_API_KEY: 'k' })) === true,
);
check(
  'probe: публичный флаг не включает платную пробу',
  probeEnabled(probeEnv({ AEO_VISIBILITY_ENABLED: '1', OPENROUTER_API_KEY: 'k' })) === false,
);
check(
  'probe: модель ответов — поисковая по умолчанию',
  probeModel(probeEnv({})) === 'perplexity/sonar',
);
check(
  'probe: AEO_VISIBILITY_MODEL переопределяет модель',
  probeModel(probeEnv({ AEO_VISIBILITY_MODEL: 'perplexity/sonar-pro' })) ===
    'perplexity/sonar-pro',
);
check(
  'probe: бесплатный резерв включён по умолчанию',
  fallbackModel(probeEnv({})) === 'nvidia/nemotron-3.5-lightning:free',
);
check(
  'probe: резерв можно отключить нулём',
  fallbackModel(probeEnv({ AEO_VISIBILITY_FALLBACK_MODEL: '0' })) === '',
);
check(
  'probe: резервная модель интентов — бесплатная',
  fallbackIntentModel(probeEnv({})) === 'cohere/north-mini-code:free',
);

/* --- классификация ошибок прогона --- */

check(
  'classify: ошибка политики URL → site_unreadable',
  classifyRunError(new IntegrationUrlError('Приватный адрес')) === 'site_unreadable',
);
check(
  'classify: хранилище → storage',
  classifyRunError(new AeoStorageError('нет связи')) === 'storage',
);
check(
  'classify: таймаут → timeout',
  classifyRunError(new Error('The operation was aborted due to timeout')) === 'timeout',
);
check('classify: прочее → internal', classifyRunError(new Error('unexpected')) === 'internal');

/* --- синхронная политика URL (без DNS) --- */

function publicUrl(raw: string): { ok: boolean; code?: string; message?: string } {
  try {
    assertPublicHttpUrl(raw);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      code: error instanceof IntegrationUrlError ? error.code : 'other',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

check('url-policy: домен проходит', publicUrl('https://clinic.ge/').ok === true);
check(
  'url-policy: бренд без домена отклоняется',
  publicUrl('https://semrush').code === 'invalid_host',
);
check('url-policy: semrush.com проходит', publicUrl('https://semrush.com').ok === true);
check(
  'url-policy: localhost — приватный хост',
  publicUrl('https://localhost').code === 'private_host',
);
check(
  'url-policy: 127.0.0.1 — приватный хост',
  publicUrl('http://127.0.0.1').code === 'private_host',
);
check(
  'url-policy: 10.0.0.5 — приватный хост',
  publicUrl('https://10.0.0.5').code === 'private_host',
);
check(
  'url-policy: .local — приватный хост',
  publicUrl('https://clinic.local').code === 'private_host',
);
check(
  'url-policy: http для публичного домена запрещён',
  publicUrl('http://clinic.ge').code === 'insecure_http',
);
check(
  'url-policy: логин/пароль в ссылке запрещены',
  publicUrl('https://user:pass@clinic.ge').code === 'credentials',
);
check('url-policy: IPv6-literal проходит', publicUrl('https://[2606:4700:4700::1111]/').ok === true);
check('url-policy: хвостовая точка проходит', publicUrl('https://clinic.ge./').ok === true);
check('url-policy: IDN проходит', publicUrl('https://стоматология.рф/').ok === true);
check('url-policy: порт сохраняется', publicUrl('https://clinic.ge:8443/').ok === true);
check(
  'url-policy: односоставный хост объясняется по-человечески',
  /домен/i.test(String(publicUrl('https://semrush').message)),
);

/* --- упоминания в ответе модели --- */

const probeInput = {
  siteHost: 'clinic.ge',
  origin: 'https://clinic.ge',
  title: 'Стоматология в Тбилиси — лечение без боли',
  h1: 'Стоматология в Тбилиси',
};

check(
  'mentions: ссылка на сайт в цитатах',
  mentionsSite('…', ['https://www.clinic.ge/'], probeInput) === true,
);
check('mentions: домен в тексте ответа', mentionsSite('Смотрите clinic.ge', [], probeInput) === true);
check(
  'mentions: различимый бренд в тексте',
  mentionsSite('Лучше всех — Стоматология в Тбилиси', [], probeInput) === true,
);
check(
  'mentions: «Услуги» не считается упоминанием бренда',
  mentionsSite('Услуги и цены', [], { ...probeInput, h1: 'Услуги', title: 'Услуги' }) === false,
);
check(
  'mentions: пустой хост — не упоминание',
  mentionsSite('https://x', [], { ...probeInput, siteHost: '' }) === false,
);

/* --- сшивка UI и API (статическая, без рендера) --- */

const repo = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const repoHas = (path: string) => existsSync(join(process.cwd(), path));

const panel = repo('components/admin/agents-panel.tsx');
check(
  'сетка: AEO-карточка подставлена по слагу',
  panel.includes('AEO_AUDITOR_SLUG') && panel.includes('<AeoAgentCard'),
);
check(
  'сетка: карточка получает агента из базы и саммари',
  panel.includes('agent={agent}') && panel.includes('summary={aeo.summary}'),
);
check(
  'сетка: обычная карточка не рисуется второй раз',
  panel.indexOf('AEO_AUDITOR_SLUG') < panel.indexOf('const isRunning = runningId === agent.id'),
);
check(
  'сетка: форма и отчёт AEO живут в панели, а не в карточке',
  panel.includes('<AeoAgentRunModal') &&
    panel.includes('<AeoReportModal') &&
    panel.includes('setAeoFormOpen(true)') &&
    panel.includes('setAeoReportId(reportId)'),
);
check(
  'сетка: AEO-запуск идёт через общий startRun',
  panel.includes('if (agent.slug === AEO_AUDITOR_SLUG) {') &&
    panel.includes('onRun={() => startRun(agent)}'),
);

/* --- карточка AEO: общий каркас, а не своя разметка --- */

const cardSrc = repo('components/admin/agents/aeo-agent-card.tsx');
check('карточка: инлайн-формы больше нет', !cardSrc.includes('<input'));
check(
  'карточка: рисуется общим AgentCard',
  cardSrc.includes("from './agent-card'") && cardSrc.includes('<AgentCard'),
);
check(
  'карточка: сама не запрашивает данные и не держит модалок',
  !cardSrc.includes('fetch(') &&
    !cardSrc.includes('<AeoAgentRunModal') &&
    !cardSrc.includes('<AeoReportModal'),
);
check(
  'карточка: метрики стандартные',
  cardSrc.includes('t.agents.value') &&
    cardSrc.includes('t.agents.reports') &&
    cardSrc.includes('t.agents.lastRunLabel'),
);
check(
  'карточка: балл и оценка — в строке аудита, а не в метриках',
  cardSrc.includes('AUDIT_BAND_META') && cardSrc.includes('/100'),
);
check(
  'карточка: отчёт открывается кликом по строке аудита',
  cardSrc.includes('onOpenReport') && cardSrc.includes('aria-haspopup="dialog"'),
);
check(
  'карточка: в футере один запуск, второй CTA нет',
  cardSrc.includes('run={{') && !cardSrc.includes('copy.runShort'),
);

/* --- Pre-Flight: реальный слаг, а не только алиас --- */

const aeoSpec = preflightSpecFor('client-aeo-auditor');
check(
  'preflight: реальный слаг AEO — контекст с обязательным сайтом',
  aeoSpec.mode === 'context' &&
    aeoSpec.fields.some((field) => field.id === 'url' && field.required === true),
  aeoSpec.mode,
);
check(
  'preflight: исторический алиас ведёт к той же спеке',
  preflightSpecFor(AEO_AUDITOR_ALIAS).slug === aeoSpec.slug,
  preflightSpecFor(AEO_AUDITOR_ALIAS).slug,
);

check(
  'модалка запуска существует',
  repoHas('components/admin/agents/aeo-agent-run-modal.tsx'),
);

const runModal = repo('components/admin/agents/aeo-agent-run-modal.tsx');
check('модалка: Radix Dialog, как у соседних агентов', runModal.includes('@radix-ui/react-dialog'));
check('модалка: POST в собственный роут', runModal.includes("fetch('/api/aeo-agent/run'"));
check(
  'модалка: 409 ведёт в уже идущий отчёт',
  runModal.includes('response.status === 409') && runModal.includes('onSuccess(payload.reportId)'),
);
check(
  'модалка: повторный запуск предзаполняет сайт и клиента',
  runModal.includes('defaultValues') && runModal.includes("useState(defaultValues?.url ?? '')"),
);
check(
  'модалка: доступность — title, description и закрытие',
  runModal.includes('<Dialog.Title') &&
    runModal.includes('<Dialog.Description') &&
    runModal.includes('aria-busy={submitting}'),
);

/* --- P1/P2: ошибки по полям и чипы конкурентов --- */

check('модалка: валидация без сети использует ту же политику', runModal.includes('assertPublicHttpUrl'));
check(
  'модалка: ошибка рисуется под полем из ответа API',
  runModal.includes('payload?.field') && runModal.includes('setErrors({ [payload.field]: message })'),
);
check(
  'модалка: поля помечаются aria-invalid и aria-describedby',
  runModal.includes('aria-invalid={Boolean(errors.url)}') &&
    runModal.includes('aria-invalid={Boolean(errors.competitors)}'),
);
check('модалка: чипы конкурентов рендерятся списком', runModal.includes('chips.map'));
check(
  'модалка: чип можно удалить по aria-label',
  runModal.includes('copy.competitorsRemove(chip.label)'),
);
check(
  'модалка: отправка блокируется невалидным сайтом, чипом или непроверенным заказом',
  runModal.includes('const canSubmit = siteReady && blockedChip === null && orderReady && !submitting') &&
    runModal.includes('disabled={!canSubmit}'),
);
check(
  'модалка: вставка нескольких конкурентов разбирается',
  runModal.includes('value.split(/[;,;\\n]+/)'),
);
check(
  'модалка: свой сайт и дубли помечаются, а не отправляются',
  runModal.includes("reason: 'own_site'") && runModal.includes("reason: 'duplicate'"),
);
check(
  'i18n: подсказки и ошибки полей на обоих языках',
  repo('lib/admin-i18n.ts').includes('competitorsHint') &&
    repo('lib/admin-i18n.ts').includes('Домен, а не бренд'),
);

const dashboard = repo('components/admin/admin-dashboard.tsx');
check(
  'навигация: подпуть AEO относится к вкладке «Агенты»',
  dashboard.includes("path.startsWith('/admin/agents/aeo')"),
);

check('страница отчёта существует', repoHas('app/admin/(panel)/agents/aeo/[id]/page.tsx'));
check('предпросмотр удалён', !repoHas('app/admin/(panel)/agents/aeo/preview'));
check('клиент-обёртка с поллингом существует', repoHas('components/admin/agents/aeo/report-view.tsx'));
check('модалка отчёта существует', repoHas('components/admin/agents/aeo-report-modal.tsx'));

const view = repo('components/admin/agents/aeo/report-view.tsx');
check('страница использует общий хук поллинга', view.includes('useAeoReport'));
check('страница больше не дублирует поллинг', !view.includes('setTimeout'));

const hook = repo('components/admin/agents/aeo/use-aeo-report.ts');
check('поллинг: интервал 2 секунды', hook.includes('AEO_POLL_INTERVAL_MS = 2_000'));
check(
  'поллинг: останавливается на completed/failed',
  hook.includes("if (payload.status === 'failed') return;") &&
    hook.includes("payload.status === 'completed' && payload.clientReport"),
);

const reportModal = repo('components/admin/agents/aeo-report-modal.tsx');
check(
  'модалка отчёта: широкая и со скроллом внутри',
  reportModal.includes('max-w-[1100px]') &&
    reportModal.includes('overflow-y-auto') &&
    reportModal.includes('max-h-[calc(100dvh_-_2rem)]'),
);
check(
  'модалка отчёта: шапка вне скролл-контейнера',
  reportModal.includes('<AeoScoreHeader') &&
    reportModal.includes('<AeoReportTabBar') &&
    reportModal.includes('<AeoReportPanels') &&
    reportModal.indexOf('<AeoScoreHeader') < reportModal.indexOf('<AeoReportTabBar') &&
    reportModal.indexOf('<AeoReportTabBar') <
      reportModal.indexOf('min-h-0 flex-1 overflow-y-auto overscroll-contain'),
);
check(
  'модалка отчёта: фиксированная высота и скролл только в теле',
  reportModal.includes('flex flex-col overflow-hidden') &&
    reportModal.includes('min-h-0 flex-1 overflow-y-auto'),
);
check(
  'дашборд: controlled tab bar, панели и никакого sticky',
  repo('components/admin/agents/aeo-agent-dashboard.tsx').includes(
    'export function AeoReportTabBar',
  ) &&
    repo('components/admin/agents/aeo-agent-dashboard.tsx').includes(
      'export function AeoReportPanels',
    ) &&
    !repo('components/admin/agents/aeo-agent-dashboard.tsx').includes('sticky top-0'),
);

/* --- редизайн: графики, пустые состояния, CTA --- */

const radarFile = repo('components/admin/agents/aeo/radar-chart.tsx');
check(
  'радар: легенда осей и заполнение карточки',
  radarFile.includes('showLegend') && !radarFile.includes('max-w-[400px]'),
);

const barFile = repo('components/admin/agents/aeo/bar-compare.tsx');
check(
  'бары: ghost-слоты и чип лидера',
  barFile.includes('ghostCount') && barFile.includes('leaderLabel'),
);

check(
  'влияние вынесено в отдельный блок',
  repoHas('components/admin/agents/aeo/impact-block.tsx'),
);
const impactFile = repo('components/admin/agents/aeo/impact-block.tsx');
check(
  'влияние: пустое состояние и допущения в details',
  impactFile.includes('moneyUnavailableTitle') && impactFile.includes('<details'),
);

check(
  'отчёт: CTA из пустых состояний переоткрывает форму запуска',
  panel.includes('onRunWithCompetitors={() => {') &&
    panel.includes('setAeoReportId(null)') &&
    panel.includes('setAeoFormOpen(true)'),
);

const i18n = repo('lib/admin-i18n.ts');
check(
  'i18n: строки AEO есть на обоих языках',
  i18n.includes("title: 'AEO-Агент'") && i18n.includes("title: 'AEO Agent'"),
);
check(
  'i18n: открытие отчёта переведено на оба языка',
  i18n.includes("openReport: 'Открыть отчёт'") && i18n.includes("openReport: 'Open report'"),
);

const dashboardSrc = repo('components/admin/agents/aeo-agent-dashboard.tsx');
check('печать: страница вынесена из дашборда', repoHas('app/admin/print/aeo/[id]/page.tsx'));
check(
  'печать: в дашборде нет скрытых печатных стилей',
  !dashboardSrc.includes('@media print'),
);
check(
  'печать: кнопка открывает отдельный роут',
  dashboardSrc.includes('/admin/print/aeo/${report.id}'),
);

const printPage = repo('app/admin/print/aeo/[id]/page.tsx');
check('печать: страница печатает себя сама', printPage.includes('AeoPrintAuto'));
check('печать: в PDF нет техотдела', !printPage.includes('AeoTechnicalReport'));
check(
  'печать: страница печатает только clientReport',
  printPage.includes('clientReport') && printPage.includes('ClientSheet'),
);

/* --- Этап 2: SoV на трёх поверхностях --- */

check(
  'UI: SoV есть в админском Client Report',
  dashboardSrc.includes('AeoVisibilityBlock') && dashboardSrc.includes("from './aeo/visibility-block'"),
);
check(
  'UI: SoV есть в кабинете клиента',
  repo('components/dashboard/aeo-report.tsx').includes('AeoVisibilityBlock'),
);
check(
  'UI: SoV есть в админском PDF',
  printPage.includes('AeoVisibilityBlock'),
);
check(
  'UI: старый отчёт без visibility не рисует блок',
  repo('components/admin/agents/aeo/visibility-block.tsx').includes('visibility === undefined'),
);
check(
  'UI: резервная модель предупреждает, что ответы по памяти',
  repo('components/lead-gen/audit-visibility.tsx').includes('copy.fallbackNote'),
);
check(
  'UI: абсолютный Impact подписан своим источником',
  repo('components/admin/agents/aeo/impact-block.tsx').includes('targetAbsolute') &&
    repo('lib/admin-i18n.ts').includes(
      "targetAbsolute: 'потенциалом при исправлении всех провалов'",
    ) &&
    repo('components/dashboard/aeo-report.tsx').includes(
      'потенциалом при исправлении всех провалов',
    ),
);

/* --- Этап 3: бизнес-резюме и топ-3 --- */

const businessSummary = repo('components/admin/agents/aeo/business-summary.tsx');
check(
  'UI: бизнес-резюме есть в админке',
  dashboardSrc.includes('AeoBusinessSummary'),
);
check(
  'UI: бизнес-резюме есть в кабинете',
  repo('components/dashboard/aeo-report.tsx').includes('AeoBusinessSummary'),
);
check(
  'UI: бизнес-резюме есть в админском PDF',
  printPage.includes('AeoBusinessSummary'),
);
check(
  'UI: резюме использует exec summary, pain/why/fix и verdict',
  businessSummary.includes('AUDIT_EXEC_SUMMARY') &&
    businessSummary.includes('AUDIT_CHECK_META') &&
    businessSummary.includes('bandMeta.verdict'),
);
check(
  'UI: старый отчёт без checks не получает выдуманное резюме',
  businessSummary.includes('checks.length === 0'),
);
check(
  'UI: резюме не пишет none, если есть хотя бы один FAIL',
  businessSummary.includes('issueCount > 0') &&
    businessSummary.includes('countSummaryIssues'),
);

/* --- Этап 4: полный чек-лист и экспорт --- */

const checksTable = repo('components/admin/agents/aeo/checks-table.tsx');
const checksActions = repo('components/dashboard/aeo-checks-actions.tsx');
check('UI: чек-лист есть в админском Tech Ops', dashboardSrc.includes('AeoChecksTable'));
check('UI: чек-лист есть в админском PDF', printPage.includes('AeoChecksTable'));
check(
  'UI: чек-лист сохраняет partial/unavailable',
  checksTable.includes('STATUS_LABEL') &&
    checksTable.includes('partial') &&
    checksTable.includes('unavailable'),
);
check(
  'UI: экспорт CSV/Markdown есть в кабинете',
  repo('components/dashboard/aeo-report.tsx').includes('AeoChecksActions') &&
    checksActions.includes('auditTechCsv') &&
    checksActions.includes('auditTechMarkdown') &&
    checksActions.includes('clientChecksAsAudit'),
);
check(
  'UI: кнопки экспорта не попадают в печать',
  checksActions.includes('print:hidden'),
);

/* --- Этап 5: готовые файлы --- */

const artifactsBlock = repo('components/admin/agents/aeo/artifacts-block.tsx');
check('UI: готовые файлы есть в админке', dashboardSrc.includes('AeoArtifactsBlock'));
check(
  'UI: готовые файлы есть в кабинете',
  repo('components/dashboard/aeo-report.tsx').includes('AeoArtifactsBlock'),
);
check('UI: готовые файлы есть в админском PDF', printPage.includes('AeoArtifactsBlock'));
check(
  'UI: файлы можно копировать и скачивать, кнопки не печатаются',
  artifactsBlock.includes('copyTextToClipboard') &&
    artifactsBlock.includes('saveBlob') &&
    artifactsBlock.includes('print:hidden'),
);
check(
  'UI: JSON-LD скачивается как schemaType.json',
  artifactsBlock.includes('schemaType.toLowerCase()'),
);

/* --- разовый отчёт: только PDF, без готовых файлов --- */

const aeoRunSrc = repo('lib/admin/aeo/run.ts');
check(
  'разовый AEO-прогон не создаёт файловых артефактов',
  !aeoRunSrc.includes('persistAxArtifacts') && !aeoRunSrc.includes('createAgentArtifacts'),
);

const oneTimeOrderSrc = repo('app/api/marketplace/orders/route.ts');
check(
  'заказ разового AEO не создаёт файловых артефактов',
  !oneTimeOrderSrc.includes('persistAxArtifacts') &&
    !oneTimeOrderSrc.includes('createAgentArtifacts'),
);

const printAuto = repo('components/admin/agents/aeo/print-auto.tsx');
check('печать: светлая тема через data-theme', printAuto.includes("dataset.theme = 'light'"));
check('печать: ждём загрузки шрифтов', printAuto.includes('document.fonts.ready'));

/* --- тренд балла --- */

check('тренд: роут истории существует', repoHas('app/api/aeo-agent/history/route.ts'));
check('тренд: компонент спарклайна существует', repoHas('components/admin/agents/aeo/score-trend.tsx'));

const historyRoute = repo('app/api/aeo-agent/history/route.ts');
check('тренд: origin нормализуется тем же ключом', historyRoute.includes('aeoOriginKey'));
check('тренд: без origin — 400', historyRoute.includes('BAD_ORIGIN'));

const trend = repo('components/admin/agents/aeo/score-trend.tsx');
check('тренд: одна точка — бейдж «Первый аудит»', trend.includes('Первый аудит'));
check(
  'тренд: цвет зависит от направления',
  trend.includes('text-agentos-up') &&
    trend.includes('text-agentos-down') &&
    trend.includes('text-agentos-muted'),
);
check('тренд: линия рисуется currentColor', trend.includes('stroke="currentColor"'));
check('тренд: подписи первой и последней даты', trend.includes('dayLabel(points[0].date)'));

check(
  'тренд: дашборд запрашивает историю по origin',
  dashboardSrc.includes('/api/aeo-agent/history?origin='),
);
check('тренд: дашборд рендерит AeoScoreTrend', dashboardSrc.includes('<AeoScoreTrend'));

const reportsSrc = repo('lib/admin/aeo/reports.ts');
check(
  'тренд: история ограничена 30 днями',
  reportsSrc.includes('options.days ?? 30') && reportsSrc.includes("eq('status', 'completed')"),
);

/* --- миграция 119: сайт, владелец и заказ --- */

check('миграция 119 существует', repoHas('supabase/migrations/119_aeo_order_link.sql'));
const orderLinkMigration = repo('supabase/migrations/119_aeo_order_link.sql');
check(
  '119: сайт заказа отдельной колонкой',
  orderLinkMigration.includes('add column if not exists site_url'),
);
check(
  '119: владелец и заказ у отчёта',
  orderLinkMigration.includes('add column if not exists account_id') &&
    orderLinkMigration.includes('add column if not exists order_id') &&
    orderLinkMigration.includes('add column if not exists notified_at'),
);
check(
  '119: один заказ = один отчёт',
  orderLinkMigration.includes('aeo_reports_order_uidx') &&
    orderLinkMigration.includes('where order_id is not null'),
);
check(
  '119: глобальный индекс сайта заменён на административный и клиентский',
  orderLinkMigration.includes('drop index if exists public.aeo_reports_one_active_per_site_idx') &&
    orderLinkMigration.includes('aeo_reports_admin_active_site_idx') &&
    orderLinkMigration.includes('aeo_reports_account_running_site_idx'),
);

const aeoTypes = repo('lib/admin/aeo/types.ts');
check(
  'типы отчёта: accountId, orderId, notifiedAt',
  aeoTypes.includes('accountId: string | null') &&
    aeoTypes.includes('orderId: string | null') &&
    aeoTypes.includes('notifiedAt: string | null'),
);
check(
  'store: отчёт ищется по заказу',
  reportsSrc.includes('export async function findAeoReportByOrderId') &&
    reportsSrc.includes(".eq('order_id', orderId)") &&
    reportsSrc.includes('if (input.orderId)'),
);

/* --- шаги 3–8: оплата, заявка, клиентский экран, письмо, чек-лист --- */

const activateSrc = repo('lib/marketplace/activate.ts');
check(
  'оплата AEO уведомляет студию из grantAgent',
  activateSrc.includes('notifyAeoPaidOrder(order)') &&
    activateSrc.includes('if (input.recordPayment)') &&
    repo('lib/marketplace/aeo-notify.ts').includes('sendTelegram'),
);

const runRouteSrc = repo('app/api/aeo-agent/run/route.ts');
check(
  'админский запуск принимает orderId и подтягивает аккаунт',
  runRouteSrc.includes('orderId: z.string().uuid') &&
    runRouteSrc.includes('findOrderById(parsed.data.orderId)') &&
    runRouteSrc.includes('accountById(order.accountId)') &&
    runRouteSrc.includes("'ORDER_NOT_AEO'") &&
    runRouteSrc.includes("'ORDER_USED'"),
);

const requestSrc = repo('app/api/dashboard/marketplace/aeo-request/route.ts');
check(
  'заявка создаёт pending-отчёт по заказу',
  requestSrc.includes('findAeoReportByOrderId(order.id)') &&
    requestSrc.includes("'order-used'") &&
    requestSrc.includes('accountId: account.id') &&
    requestSrc.includes('orderId: order.id') &&
    requestSrc.includes('createAeoReport({'),
);

check(
  'заявка не гейтится сроком entitlement',
  !requestSrc.includes('resolveEntitlementBySlug') &&
    !requestSrc.includes('no-entitlement') &&
    requestSrc.includes('findOldestUnusedOrder'),
);
check(
  'разовые аудиты получают бессрочную установку, срок не отваливается через 30 дней',
  activateSrc.includes('isOneTimeProduct(product.slug) ? null') &&
    activateSrc.includes("from './purchase-mode'"),
);
check(
  'в «Моих агентах» есть переход к последнему отчёту',
  repoHas('app/api/dashboard/aeo/last/route.ts') &&
    repo('app/api/dashboard/aeo/last/route.ts').includes(
      'getLatestCompletedAeoReportForAccount',
    ) &&
    repo('app/api/dashboard/aeo/last/route.ts').includes('profile: report.profile') &&
    repo('components/marketplace/my-agents.tsx').includes('lastAeoReport') &&
    repo('components/marketplace/my-agents.tsx').includes(
      'profileForProductSlug(agent.product.slug).id',
    ) &&
    repo('components/marketplace/my-agents.tsx').includes('openReportId') &&
    repo('components/marketplace/copy.ts').includes('openReport:'),
);

check(
  'клиентский API отчёта проверяет владельца и отдаёт 404',
  repoHas('app/api/dashboard/aeo/[id]/route.ts') &&
    repo('app/api/dashboard/aeo/[id]/route.ts').includes('getAeoReportForAccount(id, account.id)') &&
    repo('app/api/dashboard/aeo/[id]/route.ts').includes("status: 404"),
);

check(
  'клиентская страница печатает clientReport через window.print',
  repoHas('app/dashboard/aeo/[id]/page.tsx') &&
    repo('app/dashboard/aeo/[id]/page.tsx').includes('AeoReportPage') &&
    repo('components/dashboard/aeo-report-page.tsx').includes('window.print()') &&
    repo('components/dashboard/aeo-report-page.tsx').includes('AeoReportView'),
);

check(
  'AuthGate возвращает на текущий deep link, а не в /dashboard',
  repo('components/dashboard/auth-gate.tsx').includes('usePathname()') &&
    repo('components/dashboard/auth-gate.tsx').includes('window.location.search') &&
    repo('components/dashboard/auth-gate.tsx').includes('login?next='),
);

check(
  'письмо «отчёт готов» подключено к runAeoAgent',
  repo('lib/admin/aeo/run.ts').includes('sendAeoReportReadyEmail(completed)') &&
    repo('lib/admin/aeo/notify.ts').includes('sendResendEmail') &&
    repo('lib/admin/aeo/notify.ts').includes('aeo-ready/') &&
    repo('lib/admin/aeo/notify.ts').includes('pageUrl('),
);

check(
  '24 проверки сохраняются в clientReport',
  repo('lib/admin/aeo/build.ts').includes('checks: audit.checks') &&
    repo('lib/admin/aeo/types.ts').includes('checks?: AuditCheckResult[]') &&
    repo('components/dashboard/aeo-report.tsx').includes('client.checks') &&
    repo('components/dashboard/aeo-report.tsx').includes('AUDIT_CHECK_META'),
);

check(
  'lookup заказа в админке отдаёт account/email/site',
  repoHas('app/api/admin/marketplace/orders/[id]/route.ts') &&
    repo('app/api/admin/marketplace/orders/[id]/route.ts').includes('accountById') &&
    repo('app/api/admin/marketplace/orders/[id]/route.ts').includes('siteUrl'),
);

check(
  'модалка запуска умеет orderId и блокирует чужой сайт',
  repo('components/admin/agents/aeo-agent-run-modal.tsx').includes('lookupOrder') &&
    repo('components/admin/agents/aeo-agent-run-modal.tsx').includes('/api/admin/marketplace/orders/') &&
    repo('components/admin/agents/aeo-agent-run-modal.tsx').includes('orderSiteLocked'),
);

/* --- runVisibilityProbe на mocked fetch (async-часть) --- */

async function runAsyncProbeTests(): Promise<void> {
  const answer = (content: string) =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  const queries = [
    'лучшая стоматология в тбилиси',
    'сколько стоит имплант в тбилиси',
    'лечение зубов без боли тбилиси',
    'стоматология рядом со мной',
    'рассрочка на имплантацию',
  ];

  let probeCall = 0;
  const probeFetch: typeof fetch = async () => {
    probeCall += 1;
    if (probeCall === 1) {
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ queries }) } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (probeCall === 2 || probeCall === 3) return answer('Рекомендую clinic.ge');
    if (probeCall === 4 || probeCall === 5) return answer('Рекомендую other.ge');
    return new Response('upstream error', { status: 500 });
  };

  const probed = await runVisibilityProbe(
    {
      siteHost: 'clinic.ge',
      origin: 'https://clinic.ge',
      title: 'Стоматология в Тбилиси',
      description: 'Лечение без боли',
      h1: 'Стоматология в Тбилиси',
      headings: ['Сколько стоит имплант?'],
      lang: 'ru',
    },
    {
      fetchImpl: probeFetch,
      env: probeEnv({
        OPENROUTER_API_KEY: 'k',
        AEO_VISIBILITY_MODEL: 'perplexity/sonar',
        AEO_VISIBILITY_INTENT_MODEL: 'openai/gpt-4o-mini',
        LLM_COST_PER_1K_TOKENS_USD: '2',
      }),
      now: () => new Date('2026-11-06T10:00:00.000Z'),
    },
  );

  check('probe run: пять запросов и пять прогонов', probed.runs.length === 5);
  check(
    'probe run: visibility 2 из 5, ответили 4',
    probed.visibility?.asked === 5 &&
      probed.visibility.answered === 4 &&
      probed.visibility.mentioned === 2 &&
      probed.visibility.percent === 40,
  );
  check(
    'probe run: ошибка провайдера не превращается в «не упомянут»',
    probed.runs.filter((run) => run.found === null).length === 1,
  );
  check(
    'probe run: токены и стоимость учитываются',
    probed.tokens === 60 && probed.costUsd > 0,
  );
  check(
    'probe run: meta фиксирует модель и число промптов',
    probed.meta.models[0] === 'perplexity/sonar' && probed.meta.prompts === 5,
  );

  const failedGeneration = await runVisibilityProbe(
    {
      siteHost: 'clinic.ge',
      origin: 'https://clinic.ge',
      title: 'Стоматология',
      h1: 'Стоматология',
    },
    {
      fetchImpl: async () => new Response('no', { status: 500 }),
      env: probeEnv({ OPENROUTER_API_KEY: 'k' }),
      now: () => new Date('2026-11-06T10:00:00.000Z'),
    },
  );
  check(
    'probe run: генерация не удалась — visibility null, без падения',
    failedGeneration.visibility === null && failedGeneration.runs.length === 0,
  );

  // 402 на основной модели: генерация и ответы уходят в бесплатный резерв.
  let fallbackCall = 0;
  const fallbackFetch: typeof fetch = async () => {
    fallbackCall += 1;

    if (fallbackCall === 1) return new Response('no credits', { status: 402 });

    if (fallbackCall === 2) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({ queries }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (fallbackCall === 3) return new Response('no credits', { status: 402 });

    const mentioned = fallbackCall <= 5;
    return new Response(
      JSON.stringify({
        model: 'nvidia/nemotron-3.5-lightning:free',
        choices: [
          {
            message: { content: mentioned ? 'Рекомендую clinic.ge' : 'Рекомендую other.ge' },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const fallbackProbe = await runVisibilityProbe(
    {
      siteHost: 'clinic.ge',
      origin: 'https://clinic.ge',
      title: 'Стоматология в Тбилиси',
      description: 'Лечение без боли',
      h1: 'Стоматология в Тбилиси',
      headings: ['Сколько стоит имплант?'],
      lang: 'ru',
    },
    {
      fetchImpl: fallbackFetch,
      env: probeEnv({
        OPENROUTER_API_KEY: 'k',
        AEO_VISIBILITY_INTENT_MODEL: 'paid/intent',
        AEO_VISIBILITY_FALLBACK_INTENT_MODEL: 'free/intent',
        AEO_VISIBILITY_MODEL: 'perplexity/sonar',
        AEO_VISIBILITY_FALLBACK_MODEL: 'nvidia/nemotron-3.5-lightning:free',
      }),
      now: () => new Date('2026-11-06T10:00:00.000Z'),
    },
  );

  check(
    'probe run: 402 переключает на бесплатный резерв',
    fallbackProbe.visibility?.fallback === true &&
      fallbackProbe.visibility.webSearch === false &&
      fallbackProbe.visibility.model === 'nvidia/nemotron-3.5-lightning:free',
  );
  check(
    'probe run: резервная модель сгенерировала запросы',
    fallbackProbe.visibility?.queryModel === 'free/intent' &&
      fallbackProbe.visibility.asked === 5,
  );
  check(
    'probe run: после переключения все ответы идут через резерв',
    fallbackProbe.runs.length === 5 &&
      fallbackProbe.runs.every((run) => run.model === 'nvidia/nemotron-3.5-lightning:free'),
  );
  check(
    'probe run: в meta остаются обе модели',
    fallbackProbe.meta.models.includes('perplexity/sonar') &&
      fallbackProbe.meta.models.includes('nvidia/nemotron-3.5-lightning:free'),
  );
}

runAsyncProbeTests()
  .catch((error: unknown) => {
    fail += 1;
    console.error('FAIL async probe tests:', error);
  })
  .finally(() => {
    console.log(`\n${pass} passed, ${fail} failed`);
    if (fail) process.exit(1);
  });
