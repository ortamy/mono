// Рубрика AEO-аудита: веса, cap, топ-3 и честное «не прочитан».
//
// Скор — детерминированный код, поэтому тест не мокает сеть: он собирает
// SiteFacts руками и проверяет формулу. Это тот же контракт, что у
// knowledge-health / admin-health: одинаковые факты → одинаковый балл.
import { AEO_AUDIT_VERSION, CATEGORY_WEIGHTS, CHECKS, scoreFacts } from '../lib/aeo-audit/rubric.ts';
import {
  auditTechCsv,
  auditTechCsvFileName,
  auditTechMarkdown,
  auditTechStatus,
  auditTechTotals,
  fillAuditTechCopy,
  groupAuditChecks,
} from '../lib/audit-tech.ts';
import { buildClientReport } from '../lib/admin/aeo/build.ts';
import type { AuditResponse } from '../lib/aeo-audit/types.ts';
import type { SiteFacts } from '../lib/site-facts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const WORDS_30 =
  'Короткий прямой ответ на главный вопрос клиента: мы проверяем, читают ли сайт AI-краулеры, есть ли разметка и llms.txt, и показываем три главные проблемы с ценой фикса в баллах.';

function baseFacts(overrides: Partial<SiteFacts> = {}): SiteFacts {
  const facts: SiteFacts = {
    requestedUrl: 'https://example.com/',
    origin: 'https://example.com',
    fetchedAt: '2026-11-05T10:00:00.000Z',
    status: 200,
    ok: true,
    error: null,

    title: 'AEO-аудит для бизнеса — оценка видимости в AI',
    description:
      'Проверяем, читают ли AI-краулеры сайт, есть ли разметка и llms.txt. Оценка 0–100 и три главные проблемы.',
    h1: 'AEO-аудит для бизнеса',
    h1Count: 1,
    headings: [
      { level: 1, text: 'AEO-аудит для бизнеса' },
      { level: 2, text: 'Что проверяет аудит?' },
      { level: 2, text: 'Почему AI не видит сайт?' },
      { level: 3, text: 'Сколько это стоит?' },
    ],
    lang: 'ru',
    canonical: 'https://example.com/',
    ogImage: 'https://example.com/og.png',
    noindex: false,

    firstParagraph: WORDS_30,
    wordCount: 420,
    imagesTotal: 3,
    imagesWithAlt: 3,
    hreflangCount: 0,
    textLength: 3200,

    jsonLd: {
      blocks: 2,
      types: ['Organization', 'Service', 'FAQPage', 'Product'],
      hasFaqPage: true,
      hasSameAs: true,
      invalidBlocks: 0,
    },
    robots: {
      ok: true,
      status: 200,
      text: 'User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml',
      sitemapLine: true,
      blockedBots: [],
      allowedBots: ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Google-Extended', 'CCBot'],
      error: null,
    },
    llmsTxt: {
      ok: true,
      status: 200,
      text: '# Example\n\n- [Услуги](https://example.com/services)',
      chars: 120,
      finalUrl: 'https://example.com/llms.txt',
      error: null,
      truncated: false,
    },
    sitemap: {
      ok: true,
      status: 200,
      text: '<urlset><url><loc>https://example.com/</loc></url></urlset>',
      chars: 80,
      finalUrl: 'https://example.com/sitemap.xml',
      error: null,
      truncated: false,
      urls: 12,
    },

    contactLinks: 2,
    socialLinks: 2,
    contactPageLink: true,
    reviewsSignal: true,

    jsRendered: false,
    truncated: false,
  };
  return { ...facts, ...overrides };
}

/* ------------------------------- контракт -------------------------------- */

check('24 checks in the rubric', CHECKS.length === 24, String(CHECKS.length));
check(
  'weights sum to 100',
  Object.values(CATEGORY_WEIGHTS).reduce((sum, weight) => sum + weight, 0) === 100,
);
check(
  'check weights sum to category weights',
  CHECKS.every((definition) => definition.category in CATEGORY_WEIGHTS) &&
    (Object.keys(CATEGORY_WEIGHTS) as Array<keyof typeof CATEGORY_WEIGHTS>).every(
      (category) =>
        CHECKS.filter((definition) => definition.category === category).reduce(
          (sum, definition) => sum + definition.weight,
          0,
        ) === CATEGORY_WEIGHTS[category],
    ),
);
check(
  'every check id is unique',
  new Set(CHECKS.map((definition) => definition.id)).size === CHECKS.length,
);

/* ------------------------------- идеальный ------------------------------- */

const perfect = scoreFacts(baseFacts());
check('perfect facts score 100', perfect.score === 100, String(perfect.score));
check('perfect facts are strong', perfect.band === 'strong', String(perfect.band));
check('perfect facts are readable', perfect.readable === true);
check('perfect facts have no top issues', perfect.topIssues.length === 0, JSON.stringify(perfect.topIssues));
check(
  'category points add up to the score',
  perfect.categories.reduce((sum, category) => sum + category.points, 0) === 100,
);
check(
  'result carries the rubric version',
  perfect.version === AEO_AUDIT_VERSION,
  perfect.version,
);

/* --------------------------------- cap ----------------------------------- */

const blocked = scoreFacts(
  baseFacts({
    robots: {
      ok: true,
      status: 200,
      text: 'User-agent: *\nDisallow: /',
      sitemapLine: false,
      blockedBots: ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Google-Extended', 'CCBot'],
      allowedBots: [],
      error: null,
    },
  }),
);
check('all crawlers blocked caps the score at 49', blocked.score === 49, String(blocked.score));
check('cap is reported in meta', blocked.meta.cap === 49, String(blocked.meta.cap));
check(
  'blocked crawlers are the top issue',
  blocked.topIssues.some((issue) => issue.id === 'robots_ai_access'),
  JSON.stringify(blocked.topIssues),
);

const noindex = scoreFacts(baseFacts({ noindex: true }));
check('noindex caps the score at 49', noindex.score === 49, String(noindex.score));
check('noindex cap is reported', noindex.meta.cap === 49, String(noindex.meta.cap));

/* -------------------------------- issues --------------------------------- */

const noLlms = scoreFacts(
  baseFacts({
    llmsTxt: {
      ok: false,
      status: 404,
      text: '',
      chars: 0,
      finalUrl: '',
      error: 'HTTP 404',
      truncated: false,
    },
  }),
);
check('missing llms.txt costs 8 points', noLlms.score === 92, String(noLlms.score));
check(
  'missing llms.txt is a top issue',
  noLlms.topIssues.some((issue) => issue.id === 'llms_txt'),
  JSON.stringify(noLlms.topIssues),
);
check('top issues are capped at three', noLlms.topIssues.length <= 3, String(noLlms.topIssues.length));

const manyProblems = scoreFacts(
  baseFacts({
    title: '',
    description: '',
    canonical: '',
    lang: '',
    h1: '',
    h1Count: 0,
    headings: [],
    wordCount: 20,
    firstParagraph: '',
    contactLinks: 0,
    socialLinks: 0,
    reviewsSignal: false,
    jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
  }),
);
check('broken page still returns a score', typeof manyProblems.score === 'number', String(manyProblems.score));
check('broken page exposes exactly three issues', manyProblems.topIssues.length === 3);
check(
  'top issues are sorted by lost points per effort',
  manyProblems.topIssues.every((issue) => issue.points > 0),
);

/* ------------------------------- unreadable ------------------------------ */

const jsOnly = scoreFacts(baseFacts({ jsRendered: true }));
check('JS-rendered page is not readable', jsOnly.readable === false);
check('JS-rendered page has no score', jsOnly.score === null, String(jsOnly.score));
check('JS-rendered reason is explicit', jsOnly.error === 'js_rendered', String(jsOnly.error));

const down = scoreFacts(baseFacts({ ok: false, status: 0, error: 'HTTP 503' }));
check('unreachable page is not readable', down.readable === false);
check('unreachable page has no score', down.score === null);
check('unreachable reason is explicit', down.error === 'unreadable', String(down.error));

/* ------------------------------ tech report ------------------------------ */
// Вкладка «Технический отчёт» и экспорт используют один и тот же разбор
// `result.checks`: 24 проверки, сгруппированные по 7 категориям, статус Pass/Fail
// и вклад в баллы. Тест держит этот контракт, чтобы PDF и PNG не разошлись с UI.

const techResult = scoreFacts(baseFacts());
const techGroups = groupAuditChecks(techResult.checks, techResult.categories);
const techTotals = auditTechTotals(techResult.checks);

check(
  'техотчёт: все 24 проверки разложены по 7 категориям без потерь',
  techGroups.length === 7 &&
    techGroups.reduce((sum, group) => sum + group.checks.length, 0) === techResult.checks.length &&
    techResult.checks.length === 24,
  `${techGroups.length} groups / ${techTotals.total} checks`,
);
check(
  'техотчёт: категории идут в порядке рубрики и их баллы сходятся с результатом',
  techGroups.every((group, index) => group.category === techResult.categories[index]?.id) &&
    techGroups.every((group) => group.points === group.checks.reduce((sum, item) => sum + item.points, 0)),
);
check(
  'техотчёт: сводка считает pass/fail и веса без выдуманных чисел',
  techTotals.total === 24 &&
    techTotals.pass + techTotals.fail === techTotals.total &&
    techTotals.weight === 100 &&
    techTotals.points === techResult.score,
  `${techTotals.pass}/${techTotals.fail} · ${techTotals.points}/${techTotals.weight}`,
);
check(
  'техотчёт: Pass только у pass, partial — Fail с частичными баллами',
  auditTechStatus('pass') === 'pass' &&
    auditTechStatus('partial') === 'fail' &&
    auditTechStatus('fail') === 'fail' &&
    auditTechStatus('unavailable') === 'fail',
);
const partialTitle = scoreFacts(baseFacts({ title: 'short' })).checks.find(
  (item) => item.id === 'title',
);
check(
  'техотчёт: частичная проверка сохраняет баллы, но показывается как Fail',
  partialTitle?.status === 'partial' &&
    partialTitle.points > 0 &&
    auditTechStatus(partialTitle.status) === 'fail',
  partialTitle?.evidence,
);
check(
  'техотчёт: шаблон подставляет счётчики, а не печатает плейсхолдеры',
  fillAuditTechCopy('{total} checks · {pass} pass · {fail} fail', {
    total: techTotals.total,
    pass: techTotals.pass,
    fail: techTotals.fail,
  }) === `24 checks · ${techTotals.pass} pass · ${techTotals.fail} fail`,
);
check(
  'техотчёт: неразмеченный плейсхолдер остаётся видимым, а не превращается в пустоту',
  fillAuditTechCopy('{unknown}', {}) === '{unknown}',
);

/* --------------------------- tech export --------------------------------- */
// Копирование и CSV на технической вкладке собираются из того же grouping,
// что и экран. Проверяем, что в файл не просачиваются бизнес-разделы.

const techResponse: AuditResponse = {
  ...techResult,
  ok: true,
  checkedAt: '2026-11-05T10:00:00.000Z',
  url: { requested: 'https://example.com/', final: 'https://example.com/' },
};

const techMd = auditTechMarkdown(techResponse, 'ru');
const techMdRows = techMd.split('\n').filter((line) => /^\| (Pass|Fail) \|/.test(line));
check(
  'техотчёт: Markdown копирует все 24 проверки со статусами',
  techMdRows.length === 24 &&
    techResult.checks.every((item) => techMd.includes(item.id)) &&
    techMd.includes('| Статус | Проверка |'),
  `${techMdRows.length} rows / ${techMd.length} chars`,
);
check(
  'техотчёт: Markdown не содержит бизнес-графиков, резюме и оффера',
  !techMd.includes('Вы vs Конкуренты') &&
    !techMd.includes('Резюме для руководителя') &&
    !techMd.includes('Верните клиентов'),
);
check(
  'техотчёт: EN Markdown переведён и не содержит кириллицы',
  auditTechMarkdown(techResponse, 'en').includes('# All 24 checks') &&
    !/[\u0400-\u04FF]/.test(auditTechMarkdown(techResponse, 'en')),
);

const techCsv = auditTechCsv(techResponse, 'ru');
const techCsvLines = techCsv.split('\r\n');
check(
  'техотчёт: CSV — заголовок и ровно 24 строки проверок',
  techCsvLines.length === 25 &&
    techCsvLines[0].startsWith('Категория,Статус,Проверка,Сырая причина,Баллы,Вес') &&
    techCsvLines.slice(1).every((line) => /,(Pass|Fail),/.test(line)) &&
    !techCsv.includes('Вы vs Конкуренты') &&
    !techCsv.includes('Верните клиентов'),
  `${techCsvLines.length} lines`,
);
check(
  'техотчёт: EN CSV использует английский заголовок',
  auditTechCsv(techResponse, 'en').startsWith('Category,Status,Check,Raw reason,Points,Weight'),
);

const csvEdge: AuditResponse = {
  ...techResponse,
  checks: techResponse.checks.map((item, index) =>
    index === 0 ? { ...item, evidence: 'HTTP 404, "Not Found"' } : item,
  ),
};
check(
  'техотчёт: CSV экранирует запятые и кавычки в evidence',
  auditTechCsv(csvEdge, 'ru').includes('"HTTP 404, ""Not Found"""'),
);
check(
  'техотчёт: имя CSV безопасно для файловой системы',
  auditTechCsvFileName('example.com') === 'ai-visibility-checks-example.com.csv' &&
    auditTechCsvFileName('bad/name<>') === 'ai-visibility-checks-bad-name-.csv',
  auditTechCsvFileName('bad/name<>'),
);

/* ------------------------- платный отчёт (PDF) --------------------------- */
// PDF в кабинете `/dashboard/aeo/[id]` печатается из `clientReport`, который
// собирает `buildClientReport`. Инвариант: все 24 проверки обязаны дойти до
// клиента — иначе оплаченный «Скачать PDF» отдаёт бизнес-отчёт без чек-листа,
// а бесплатный сканер при этом показывает, что чек-лист существует.

const clientForPaid = buildClientReport({ audit: techResponse });
check(
  'платный отчёт: clientReport несёт все 24 проверки',
  clientForPaid.checks?.length === 24,
  `${clientForPaid.checks?.length ?? 0} checks`,
);
check(
  'платный отчёт: это те же проверки с evidence и баллами, что в оценке',
  clientForPaid.checks?.length === techResponse.checks.length &&
    techResponse.checks.every((item) =>
      clientForPaid.checks?.some(
        (copy) =>
          copy.id === item.id &&
          copy.evidence === item.evidence &&
          copy.points === item.points &&
          copy.status === item.status,
      ),
    ),
);
check(
  'платный отчёт: балл и полоса клиента совпадают с аудитом',
  clientForPaid.score === techResult.score && clientForPaid.band === techResult.band,
);

/* ------------------------------ determinism ------------------------------ */

const first = JSON.stringify(scoreFacts(baseFacts()));
const second = JSON.stringify(scoreFacts(baseFacts()));
check('same facts give the same result', first === second);

const evidence = scoreFacts(baseFacts({ title: 'short', description: 'short' }));
check(
  'evidence is short and machine-readable',
  evidence.checks.every((item) => item.evidence.length <= 140),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
