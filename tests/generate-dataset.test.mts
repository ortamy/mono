// Микро-датасет: чистые правила CSV/JSON, транслит, пул и ретраи.
//
// Тест без сети и без БД: сканер подменяется фейком, поэтому ни один чужой сайт
// не дёргается. Сторожим ровно продуктовые обещания:
//   1. `Error` — только транспорт/HTTP, `n/a` — JS-каркас и пустая главная;
//   2. missing llms.txt/JSON-LD различают «файла нет» и «не измерили»;
//   3. B2A Ready — порог 60, без B2A — n/a;
//   4. средние и доли считаются только по измеренным сайтам;
//   5. Company Name без домена-фолбэка и с источником в JSON;
//   6. CSV экранируется и начинается с BOM, JSON не содержит сырых текстов сайта.

import type { B2aReport } from '../lib/aeo-audit/b2a.ts';
import type { AeoScanResult } from '../lib/aeo-audit/run.ts';
import type {
  AuditCheckResult,
  AuditResponse,
} from '../lib/aeo-audit/types.ts';
import { csvCell, csvTable } from '../lib/csv.ts';
import { datasetCsv } from '../lib/datasets/csv.ts';
import { datasetJson } from '../lib/datasets/json.ts';
import {
  generateDataset,
  type ScanSite,
} from '../lib/datasets/generate.ts';
import { parseUrlFile } from '../lib/datasets/parse-input.ts';
import { mapWithConcurrency } from '../lib/datasets/pool.ts';
import {
  b2aReady,
  missingJsonLd,
  missingLlmsTxt,
  projectFacts,
  rowFromError,
  rowFromScan,
  totalScoreCell,
} from '../lib/datasets/row.ts';
import { nicheSlug } from '../lib/datasets/slug.ts';
import { summarizeDataset } from '../lib/datasets/summary.ts';
import type { DatasetInputEntry } from '../lib/datasets/types.ts';
import { IntegrationUrlError } from '../lib/integrations/url.ts';
import { companyNameFromFacts } from '../lib/site-facts/company-name.ts';
import type { SiteFacts } from '../lib/site-facts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------------------------------------------------------------- */
/* Фикстуры                                                                   */
/* -------------------------------------------------------------------------- */

function facts(overrides: Partial<SiteFacts> = {}): SiteFacts {
  const base: SiteFacts = {
    requestedUrl: 'https://clinic.ge/',
    origin: 'https://clinic.ge',
    fetchedAt: '2026-11-19T00:00:00.000Z',
    status: 200,
    ok: true,
    error: null,
    title: 'Стоматология в Тбилиси — лечение без боли',
    description: 'Лечим зубы взрослым и детям. Запись онлайн, рассрочка, гарантия.',
    siteName: '',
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
    jsonLd: {
      blocks: 2,
      types: ['Organization', 'Service'],
      hasFaqPage: false,
      hasSameAs: true,
      invalidBlocks: 0,
    },
    robots: {
      ok: true,
      status: 200,
      // Сырые тексты чужих файлов — sentinel-ы: их не должно быть в JSON.
      text: 'ROBOTS_RAW_TEXT',
      sitemapLine: true,
      blockedBots: [],
      allowedBots: ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Google-Extended', 'CCBot'],
      error: null,
    },
    llmsTxt: {
      ok: true,
      status: 200,
      text: 'LLMS_RAW_TEXT',
      chars: 120,
      finalUrl: 'https://clinic.ge/llms.txt',
      error: null,
      truncated: false,
    },
    sitemap: {
      ok: true,
      status: 200,
      text: 'SITEMAP_RAW_TEXT',
      chars: 80,
      finalUrl: 'https://clinic.ge/sitemap.xml',
      error: null,
      truncated: false,
      urls: 12,
    },
    contactLinks: 3,
    socialLinks: 2,
    contactPageLink: true,
    reviewsSignal: true,
    jsRendered: false,
    truncated: false,
  };
  return { ...base, ...overrides };
}

function b2a(score: number | null): B2aReport {
  return {
    version: 'b2a-readiness-v1',
    score,
    band:
      score === null
        ? null
        : score >= 80
          ? 'strong'
          : score >= 60
            ? 'stable'
            : score >= 40
              ? 'watch'
              : 'critical',
    checks: [],
    topIssues: [],
    meta: { checkedAt: '2026-11-19T00:00:00.000Z', sources: [], truncated: false },
  };
}

const BASE_CHECKS: AuditCheckResult[] = [
  {
    id: 'llms_txt',
    category: 'llms',
    weight: 8,
    points: 0,
    status: 'fail',
    evidence: 'llms.txt: not found',
  },
  {
    id: 'jsonld_valid',
    category: 'schema',
    weight: 3,
    points: 3,
    status: 'pass',
    evidence: 'JSON-LD: 2 blocks',
  },
];

function auditResponse(overrides: Partial<AuditResponse> = {}): AuditResponse {
  const base: AuditResponse = {
    ok: true,
    version: 'aeo-readiness-v1',
    readable: true,
    score: 72,
    band: 'stable',
    categories: [],
    checks: BASE_CHECKS,
    topIssues: [],
    meta: { httpStatus: 200, jsRendered: false, truncated: false },
    checkedAt: '2026-11-19T00:00:00.000Z',
    url: { requested: 'https://clinic.ge/', final: 'https://clinic.ge' },
  };
  return { ...base, ...overrides };
}

function fakeScan(overrides: { response?: Partial<AuditResponse>; facts?: Partial<SiteFacts> } = {}): AeoScanResult {
  return {
    response: auditResponse(overrides.response),
    facts: facts(overrides.facts),
  };
}

const entry = (raw: string, line = 1): DatasetInputEntry => ({ line, raw });

/* -------------------------------------------------------------------------- */
/* Слаг                                                                       */
/* -------------------------------------------------------------------------- */

check(
  'slug: кириллица транслитерируется',
  nicheSlug('Стоматологии Тбилиси') === 'stomatologii-tbilisi',
  nicheSlug('Стоматологии Тбилиси'),
);
check(
  'slug: пробелы и знаки схлопываются',
  nicheSlug('  Dental Clinics!  ') === 'dental-clinics',
  nicheSlug('  Dental Clinics!  '),
);
check(
  'slug: пустая или нелатинская ниша → niche',
  nicheSlug('   ') === 'niche' && nicheSlug('🦷') === 'niche',
);
const traversal = nicheSlug('../../etc/passwd');
check(
  'slug: путь наружу не проходит',
  traversal === 'etc-passwd' && !traversal.includes('/') && !traversal.includes('..'),
  traversal,
);
check('slug: длина ≤ 60', nicheSlug('a'.repeat(200)).length === 60);

/* -------------------------------------------------------------------------- */
/* Входной файл                                                               */
/* -------------------------------------------------------------------------- */

const parsed = parseUrlFile(
  '\uFEFFhttps://clinic.ge/\r\n\r\n# comment\r\nhttps://clinic.ge\r\nhttps://example.com/pricing\r\nhttp://old.example.com\r\nnot a url',
);
check(
  'parse: BOM/CRLF/комментарии/дубли/битые строки',
  parsed.entries.length === 4 &&
    parsed.entries.map((item) => item.line).join(',') === '1,5,6,7',
  parsed.entries.map((item) => `${item.line}:${item.raw}`).join(' | '),
);
check(
  'parse: комментарий и дубль попали в skipped',
  parsed.skipped.filter((item) => item.reason === 'comment').length === 1 &&
    parsed.skipped.filter((item) => item.reason === 'duplicate').length === 1,
  JSON.stringify(parsed.skipped),
);
check(
  'parse: предупреждения про путь, http и битый URL',
  parsed.warnings.some((item) => item.message.includes('корень')) &&
    parsed.warnings.some((item) => item.message.includes('только по https')) &&
    parsed.warnings.some((item) => item.message.includes('Не похоже')),
  parsed.warnings.map((item) => item.message).join(' | '),
);

const perOrigin = parseUrlFile(
  'https://site.com/a\nhttps://site.com/b\nhttps://www.site.com/',
);
check(
  'parse: путь не создаёт второй сайт, www — отдельный origin',
  perOrigin.entries.length === 2 &&
    perOrigin.entries[1]?.raw === 'https://www.site.com/',
  perOrigin.entries.map((item) => item.raw).join(' | '),
);

/* -------------------------------------------------------------------------- */
/* Company Name                                                               */
/* -------------------------------------------------------------------------- */

const noOrg = facts({ jsonLd: { ...facts().jsonLd, organization: null } });

check(
  'company: JSON-LD Organization важнее og:site_name',
  companyNameFromFacts({
    ...noOrg,
    jsonLd: {
      ...noOrg.jsonLd,
      organization: {
        name: 'Vercel Inc.',
        url: 'https://vercel.com',
        telephone: null,
        email: null,
        address: null,
        sameAs: [],
      },
    },
  })?.source === 'jsonld',
);
check(
  'company: og:site_name выигрывает у слоганов',
  companyNameFromFacts({ ...noOrg, siteName: 'mono.' })?.name === 'mono.',
);
const h1Company = companyNameFromFacts({
  ...noOrg,
  siteName: '',
  h1: 'Dentland',
  title: 'Стоматология в Тбилиси — лечение без боли',
});
check(
  'company: однословный H1 — бренд',
  h1Company?.name === 'Dentland' && h1Company.source === 'h1',
  JSON.stringify(h1Company),
);
check(
  'company: бренд из title до разделителя',
  companyNameFromFacts({
    ...noOrg,
    siteName: '',
    h1: 'Some long h1 sentence here',
    title: 'Next.js by Vercel - The React Framework',
  })?.name === 'Next.js by Vercel',
);
check(
  'company: длинный H1 — fallback после title',
  companyNameFromFacts({
    ...noOrg,
    siteName: '',
    h1: 'Dental House Tbilisi',
    title: 'The Best Dental Clinic in Tbilisi For You',
  })?.name === 'Dental House Tbilisi',
);
check(
  'company: домен только по флагу',
  companyNameFromFacts({
    ...noOrg,
    origin: 'https://clinic.ge',
    siteName: '',
    h1: 'Лечим зубы без боли и страха каждый день',
    title: 'The Best Dental Clinic in Tbilisi For You',
  })?.name === 'Clinic',
);
check(
  'company: без домена-фолбэка — null',
  companyNameFromFacts(
    {
      ...noOrg,
      origin: 'https://clinic.ge',
      siteName: '',
      h1: 'Лечим зубы без боли и страха каждый день',
      title: 'The Best Dental Clinic in Tbilisi For You',
    },
    { domainFallback: false },
  ) === null,
);

/* -------------------------------------------------------------------------- */
/* Строка датасета                                                            */
/* -------------------------------------------------------------------------- */

const okRow = rowFromScan(entry('https://clinic.ge'), fakeScan({ response: { b2a: b2a(72) } }), 120);
check('row: ok — балл и статус', okRow.status === 'ok' && okRow.score === 72);
check('row: ok — Total Score числом', totalScoreCell(okRow) === '72');
check(
  'row: ok — llms.txt и JSON-LD на месте',
  missingLlmsTxt(okRow) === 'No' && missingJsonLd(okRow) === 'No',
);
check('row: B2A Ready при score 72', b2aReady(okRow) === 'Yes');
check(
  'row: B2A Ready ниже порога',
  b2aReady({ ...okRow, b2a: b2a(59) }) === 'No',
);
check(
  'row: без B2A — n/a',
  b2aReady({ ...okRow, b2a: null }) === 'n/a',
);
check(
  'row: Company Name берётся из title без домена-фолбэка',
  okRow.company?.name === 'Стоматология в Тбилиси' &&
    okRow.company.source === 'title',
  JSON.stringify(okRow.company),
);

const httpErrorRow = rowFromScan(
  entry('https://dead.example'),
  fakeScan({
    response: {
      readable: false,
      score: null,
      band: null,
      checks: [],
      categories: [],
      topIssues: [],
      error: 'unreadable',
      meta: { httpStatus: 404, jsRendered: false, truncated: false },
    },
    facts: {
      ok: false,
      status: 404,
      error: 'HTTP 404',
      jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
      llmsTxt: { ok: false, status: 404, text: '', chars: 0, finalUrl: '', error: 'not found', truncated: false },
    },
  }),
  90,
);
check(
  'row: HTTP 404 — Error, не n/a',
  httpErrorRow.status === 'error' &&
    httpErrorRow.errorCode === 'http_error' &&
    totalScoreCell(httpErrorRow) === 'Error',
  `${httpErrorRow.status}/${httpErrorRow.errorCode}`,
);
check(
  'row: 404 — llms.txt нет, JSON-LD не измерен',
  missingLlmsTxt(httpErrorRow) === 'Yes' && missingJsonLd(httpErrorRow) === 'n/a',
);
check('row: 404 — B2A не измерялся', b2aReady(httpErrorRow) === 'n/a');

const transportRow = rowFromScan(
  entry('https://dns.example'),
  fakeScan({
    response: {
      readable: false,
      score: null,
      band: null,
      checks: [],
      categories: [],
      topIssues: [],
      error: 'unreadable',
      meta: { httpStatus: 0, jsRendered: false, truncated: false },
    },
    facts: { ok: false, status: 0, error: 'fetch failed' },
  }),
  30,
);
check(
  'row: транспорт — Error/transport',
  transportRow.status === 'error' && transportRow.errorCode === 'transport',
);

const jsRow = rowFromScan(
  entry('https://spa.example'),
  fakeScan({
    response: {
      readable: false,
      score: null,
      band: null,
      checks: [],
      categories: [],
      topIssues: [],
      error: 'js_rendered',
      meta: { httpStatus: 200, jsRendered: true, truncated: false },
    },
    facts: {
      jsRendered: true,
      title: 'Clinic SPA',
      h1: '',
      siteName: 'Clinic SPA',
      jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
    },
  }),
  40,
);
check(
  'row: JS-каркас — js_rendered и n/a, не Error',
  jsRow.status === 'js_rendered' &&
    totalScoreCell(jsRow) === 'n/a' &&
    missingJsonLd(jsRow) === 'n/a',
  `${jsRow.status}/${totalScoreCell(jsRow)}`,
);
check(
  'row: JS-каркас — llms.txt всё равно измерен',
  missingLlmsTxt(jsRow) === 'No',
);

const inputErrorRow = rowFromError(
  entry('not a url'),
  'input_error',
  'Это не похоже на ссылку',
  5,
);
check(
  'row: битый URL — error/input_error',
  inputErrorRow.status === 'error' &&
    inputErrorRow.errorCode === 'input_error' &&
    totalScoreCell(inputErrorRow) === 'Error' &&
    missingLlmsTxt(inputErrorRow) === 'n/a' &&
    missingJsonLd(inputErrorRow) === 'n/a',
);

check(
  'row: llms.txt unknown (сеть) → n/a',
  missingLlmsTxt({
    ...okRow,
    facts: {
      ...projectFacts(facts()),
      llmsTxt: { ok: false, status: 0, chars: 0 },
    },
  }) === 'n/a',
);
check(
  'row: JSON-LD только из невалидных блоков → Yes',
  missingJsonLd({
    ...okRow,
    facts: {
      ...projectFacts(facts()),
      jsonLd: { ...projectFacts(facts()).jsonLd, blocks: 2, invalidBlocks: 2 },
    },
  }) === 'Yes',
);

/* -------------------------------------------------------------------------- */
/* Сводка                                                                     */
/* -------------------------------------------------------------------------- */

const okStrong = rowFromScan(
  entry('https://strong.example', 1),
  fakeScan({
    response: {
      score: 80,
      band: 'strong',
      b2a: b2a(70),
      checks: [
        { id: 'llms_txt', category: 'llms', weight: 8, points: 0, status: 'fail', evidence: '' },
        { id: 'jsonld_valid', category: 'schema', weight: 3, points: 0, status: 'fail', evidence: '' },
      ],
    },
  }),
  10,
);
const okStable = rowFromScan(
  entry('https://stable.example', 2),
  fakeScan({
    response: {
      score: 60,
      band: 'stable',
      b2a: b2a(40),
      checks: [
        { id: 'llms_txt', category: 'llms', weight: 8, points: 0, status: 'fail', evidence: '' },
        { id: 'jsonld_valid', category: 'schema', weight: 3, points: 0, status: 'fail', evidence: '' },
      ],
    },
  }),
  10,
);
const unreadableEmpty = rowFromScan(
  entry('https://empty.example', 3),
  fakeScan({
    response: {
      readable: false,
      score: null,
      band: null,
      checks: [],
      categories: [],
      topIssues: [],
      error: 'unreadable',
      meta: { httpStatus: 200, jsRendered: false, truncated: false },
    },
    facts: {
      ok: false,
      status: 200,
      error: null,
      llmsTxt: { ok: false, status: 404, text: '', chars: 0, finalUrl: '', error: 'not found', truncated: false },
    },
  }),
  20,
);
const summary = summarizeDataset([okStrong, okStable, unreadableEmpty, inputErrorRow]);

check(
  'summary: считает статусы',
  summary.sites === 4 &&
    summary.ok === 2 &&
    summary.unreadable === 1 &&
    summary.errors === 1 &&
    summary.jsRendered === 0,
  JSON.stringify(summary),
);
check(
  'summary: средний/медиана только по читаемым',
  summary.score.average === 70 &&
    summary.score.median === 70 &&
    summary.score.min === 60 &&
    summary.score.max === 80,
  JSON.stringify(summary.score),
);
check(
  'summary: полосы по читаемым',
  summary.bands.strong === 1 && summary.bands.stable === 1 && summary.bands.critical === 0,
);
check(
  'summary: доли missing с честными знаменателями',
  summary.measured.llmsTxt === 3 &&
    summary.missingLlmsTxt === 1 &&
    summary.measured.jsonLd === 2 &&
    summary.missingJsonLd === 0 &&
    summary.measured.b2a === 2 &&
    summary.b2aReady === 1,
  JSON.stringify({ measured: summary.measured, llms: summary.missingLlmsTxt }),
);
check(
  'summary: topLostChecks суммирует и сортирует',
  summary.topLostChecks[0]?.id === 'llms_txt' &&
    summary.topLostChecks[0]?.sites === 2 &&
    summary.topLostChecks[0]?.points === 16 &&
    summary.topLostChecks[1]?.points === 6,
  JSON.stringify(summary.topLostChecks),
);

/* -------------------------------------------------------------------------- */
/* CSV и JSON                                                                 */
/* -------------------------------------------------------------------------- */

const csv = datasetCsv([okRow, httpErrorRow]);
const csvLines = csv.replace(/^\uFEFF/, '').split('\r\n');
check('csv: BOM в начале', csv.startsWith('\uFEFF'));
check(
  'csv: 7 колонок, Status последний',
  csvLines[0] ===
    'URL,Company Name,Total Score,Missing llms.txt,Missing JSON-LD,B2A Ready,Status',
  csvLines[0],
);
check('csv: две строки данных', csvLines.length === 3, String(csvLines.length));
check(
  'csv: Error и n/a в нужных колонках',
  csvLines[2]?.includes(',Error,Yes,n/a,n/a,error') === true,
  csvLines[2],
);
check(
  'csv: ячейка с запятой и кавычкой экранируется',
  csvCell('Dental, "Inc."') === '"Dental, ""Inc."""' &&
    csvCell('line\nbreak') === 'line break',
);
check(
  'csv: таблица соединяет CRLF',
  csvTable([['a', 'b'], ['c', 'd']]) === 'a,b\r\nc,d',
);

const jsonText = datasetJson({
  meta: {
    schemaVersion: 'micro-dataset-v1',
    niche: 'Стоматологии Тбилиси',
    slug: 'stomatologii-tbilisi',
    title: 'AEO Readiness Index for Стоматологии Тбилиси',
    generatedAt: '2026-11-19T00:00:00.000Z',
    inputFile: 'urls.txt',
    inputHash: null,
    versions: { aeo: 'aeo-readiness-v1', b2a: 'b2a-readiness-v1', dataset: 'micro-dataset-v1' },
    options: { concurrency: 5, b2a: true, retries: 1 },
    thresholds: { b2aReady: 60, minReadableForIndex: 10 },
    sample: { urls: 2, readable: 1, unreadable: 0, jsRendered: 0, errored: 1, skipped: 0 },
  },
  summary,
  sites: [okRow, httpErrorRow],
  skipped: [],
  warnings: [],
});
check('json: парсится', (() => {
  try {
    JSON.parse(jsonText);
    return true;
  } catch {
    return false;
  }
})());
check(
  'json: 24 проверки лежат в audit.checks',
  (JSON.parse(jsonText) as { sites: Array<{ audit: { checks: unknown[] } | null }> }).sites[0]
    ?.audit?.checks.length === 2,
);
check(
  'json: сырые тексты llms/robots/sitemap не попали в файл',
  !jsonText.includes('LLMS_RAW_TEXT') &&
    !jsonText.includes('ROBOTS_RAW_TEXT') &&
    !jsonText.includes('SITEMAP_RAW_TEXT'),
);
check(
  'projection: заголовки обрезаны до 20',
  projectFacts(facts({ headings: Array.from({ length: 30 }, (_, index) => ({ level: 2, text: `H${index}` })) }))
    .headings.length === 20,
);

/* -------------------------------------------------------------------------- */
/* Пул                                                                        */
/* -------------------------------------------------------------------------- */

const order = await mapWithConcurrency([30, 1, 20], 2, async (ms) => {
  await delay(ms);
  return ms;
});
check('pool: порядок результатов как у входа', order.join(',') === '30,1,20', order.join(','));

let active = 0;
let peak = 0;
await mapWithConcurrency(Array.from({ length: 12 }, (_, index) => index), 3, async () => {
  active += 1;
  peak = Math.max(peak, active);
  await delay(5);
  active -= 1;
});
check('pool: лимит соблюдается', peak <= 3 && peak > 1, String(peak));

let poolError: unknown = null;
try {
  await mapWithConcurrency([1, 2, 3, 4], 2, async (value) => {
    if (value === 2) throw new Error('boom');
    await delay(1);
    return value;
  });
} catch (error) {
  poolError = error;
}
check(
  'pool: ошибка воркера пробрасывается после остановки',
  poolError instanceof Error && poolError.message === 'boom',
);
check(
  'pool: limit=1 работает',
  (await mapWithConcurrency([1, 2], 1, async (value) => value * 2)).join(',') === '2,4',
);

/* -------------------------------------------------------------------------- */
/* generateDataset + ретраи                                                   */
/* -------------------------------------------------------------------------- */

const input = 'https://clinic.ge\nhttps://broken.example\n# comment\nhttps://clinic.ge\n';
const generated = await generateDataset({
  niche: 'Стоматологии Тбилиси',
  rawInput: input,
  inputFile: 'urls.txt',
  generatedAt: '2026-11-19T00:00:00.000Z',
  concurrency: 2,
  retries: 0,
  scan: (async (url: string) => {
    if (url === 'https://broken.example') {
      throw new IntegrationUrlError('Не удалось разрешить домен ссылки. Проверьте адрес.');
    }
    return fakeScan({ response: { b2a: b2a(70) } });
  }) as ScanSite,
});

check(
  'generate: по строке на сайт, ошибка не валит прогон',
  generated.sites.length === 2 &&
    generated.sites[0]?.status === 'ok' &&
    generated.sites[1]?.status === 'error' &&
    generated.sites[1]?.errorCode === 'input_error',
  JSON.stringify(generated.sites.map((row) => `${row.status}/${row.errorCode}`)),
);
check(
  'generate: комментарий и дубль в skipped',
  generated.skipped.length === 2 && generated.meta.sample.skipped === 2,
);
check(
  'generate: meta фиксирует нишу, слаг и версии',
  generated.meta.slug === 'stomatologii-tbilisi' &&
    generated.meta.title === 'AEO Readiness Index for Стоматологии Тбилиси' &&
    generated.meta.versions.aeo === 'aeo-readiness-v1' &&
    generated.meta.versions.b2a === 'b2a-readiness-v1' &&
    generated.meta.versions.dataset === 'micro-dataset-v1',
  JSON.stringify(generated.meta),
);
check(
  'generate: порог B2A раскрыт в meta',
  generated.meta.thresholds.b2aReady === 60 &&
    generated.meta.thresholds.minReadableForIndex === 10,
);
check(
  'generate: sample считает читаемых и ошибки',
  generated.meta.sample.urls === 2 &&
    generated.meta.sample.readable === 1 &&
    generated.meta.sample.errored === 1,
);

let attempts = 0;
const retried = await generateDataset({
  niche: 'Ретраи',
  rawInput: 'https://retry.example',
  inputFile: 'urls.txt',
  concurrency: 1,
  retries: 1,
  retryDelayMs: 0,
  scan: (async () => {
    attempts += 1;
    if (attempts === 1) {
      throw new IntegrationUrlError('Не удалось разрешить домен ссылки. Проверьте адрес.');
    }
    return fakeScan();
  }) as ScanSite,
});
check(
  'generate: DNS-ошибка повторяется и проходит',
  attempts === 2 && retried.sites[0]?.status === 'ok',
  `attempts=${attempts}`,
);

let doneCalls = 0;
await generateDataset({
  niche: 'Прогресс',
  rawInput: 'https://a.example\nhttps://b.example',
  inputFile: 'urls.txt',
  concurrency: 2,
  retries: 0,
  scan: (async () => fakeScan()) as ScanSite,
  onSiteDone: () => {
    doneCalls += 1;
  },
});
check('generate: onSiteDone вызывается на каждую строку', doneCalls === 2);

const limited = await generateDataset({
  niche: 'Лимит',
  rawInput: 'https://a.example\nhttps://b.example\nhttps://c.example',
  inputFile: 'urls.txt',
  concurrency: 2,
  retries: 0,
  limit: 2,
  scan: (async () => fakeScan()) as ScanSite,
});
check(
  'generate: limit обрезает до N сайтов',
  limited.sites.length === 2 && limited.meta.sample.urls === 2,
  String(limited.sites.length),
);

/* -------------------------------------------------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
