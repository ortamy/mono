// B2A-слой: OpenAPI/Swagger, реальная цена и x402 без сети.
//
// Тест сторожит границы продукта:
//   1. базовая 24-рубрика не участвует: B2A — отдельный score 0–100;
//   2. API discovery: 200 + JSON + openapi/swagger + paths → pass, 401/403 →
//      partial, HTML/404 → fail;
//   3. цена: JSON-LD Offer/priceSpecification → pass, meta → partial,
//      видимый $99 — отдельный сигнал, а не machine-readable price;
//   4. x402: заголовок сильнее упоминания;
//   5. веса новых проверок дают ровно 100.
//
// Сеть не нужна: `parseB2aFacts` — чистая функция по снимку/пробам.
import { readFileSync } from 'node:fs';
import { parseSiteFacts } from '../lib/site-facts/parse.ts';
import { parseB2aFacts } from '../lib/site-facts/b2a.ts';
import { b2aAuditJsonLd } from '../lib/b2a-offer.ts';
import {
  B2A_CHECKS,
  B2A_CHECK_META,
  B2A_UI,
  scoreB2aFacts,
} from '../lib/aeo-audit/b2a.ts';
import type { B2aResourceProbe } from '../lib/aeo-audit/b2a.ts';
import type { SiteResource, SiteSnapshot } from '../lib/site-facts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function resource(text: string, headers: Record<string, string> = {}): SiteResource {
  return {
    ok: true,
    status: 200,
    text,
    chars: text.length,
    finalUrl: 'https://example.com/',
    error: null,
    truncated: false,
    headers,
  };
}

function snapshot(html: string, headers: Record<string, string> = {}): SiteSnapshot {
  const home = resource(html, headers);
  const empty = resource('');
  return {
    requestedUrl: 'https://example.com/',
    origin: 'https://example.com',
    fetchedAt: '2026-11-12T10:00:00.000Z',
    home,
    robots: empty,
    llms: empty,
    sitemap: empty,
    ok: true,
    error: null,
  };
}

function probe(
  url: string,
  text: string,
  contentType = 'application/json',
  status = 200,
): B2aResourceProbe {
  return {
    url,
    status,
    ok: status >= 200 && status < 300,
    contentType,
    text,
    error: status >= 400 ? `HTTP ${status}` : null,
    headers: { 'content-type': contentType },
  };
}

/* ------------------------------ веса и словари ---------------------------- */

check(
  'B2A weights sum to 100',
  B2A_CHECKS.reduce((sum, item) => sum + item.weight, 0) === 100,
  B2A_CHECKS.map((item) => `${item.id}:${item.weight}`).join(','),
);
check(
  'B2A meta covers every check in both languages',
  B2A_CHECKS.every((item) => {
    const meta = B2A_CHECK_META[item.id];
    return Boolean(meta.label.ru && meta.label.en && meta.pain.ru && meta.pain.en);
  }),
);
check(
  'B2A UI has score, issues, foundation and band headlines',
  B2A_UI.ru.scoreLabel.length > 0 &&
    B2A_UI.en.issuesTitle.length > 0 &&
    B2A_UI.ru.foundationLabel.length > 0 &&
    B2A_UI.en.bandHeadlines.critical.length > 0,
);

/* ------------------------------ полный pass ------------------------------- */

const richHtml = `
<!doctype html><html><head>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"Audit",
 "offers":{"@type":"Offer","price":"99","priceCurrency":"USD"}}
</script>
<meta property="product:price:amount" content="99">
<meta property="product:price:currency" content="USD">
</head><body><h1>Audit</h1><p>Price: $99 per month</p>
<a href="/openapi.json">API</a></body></html>`;

const richSnapshot = snapshot(richHtml, {
  'content-type': 'text/html',
  'x-payment': 'base64-payment-proof',
});
const richFacts = parseSiteFacts(richSnapshot);
const rich = parseB2aFacts(richSnapshot, richFacts, {
  probes: [
    probe(
      'https://example.com/openapi.json',
      JSON.stringify({
        openapi: '3.1.0',
        paths: {
          '/audit': { post: { requestBody: { content: { 'application/json': {} } } } },
        },
      }),
    ),
  ],
});
const richReport = scoreB2aFacts(rich);

check(
  'API spec: 200 + openapi + paths → pass',
  rich.api.spec?.kind === 'openapi' &&
    rich.api.spec.paths === 1 &&
    richReport.checks.find((item) => item.id === 'b2a_api_spec')?.status === 'pass',
);
check(
  'API JSON: application/json in the spec → pass',
  rich.api.spec?.hasJson === true &&
    richReport.checks.find((item) => item.id === 'b2a_api_json')?.status === 'pass',
);
check(
  'price: JSON-LD Offer 99 USD → structured pass',
  rich.prices.structured[0]?.amount === 99 &&
    rich.prices.structured[0]?.currency === 'USD' &&
    richReport.checks.find((item) => item.id === 'b2a_price_structured')?.status === 'pass',
);
check(
  'price: visible $99 is a separate signal',
  rich.prices.visible[0]?.amount === 99 &&
    richReport.checks.find((item) => item.id === 'b2a_price_visible')?.status === 'pass',
);
check(
  'x402: X-PAYMENT header → pass',
  rich.x402.signal === 'header' &&
    richReport.checks.find((item) => item.id === 'b2a_x402')?.status === 'pass',
);
check('B2A score is 100 and band is strong', richReport.score === 100 && richReport.band === 'strong');
check('B2A report has no top issues when everything passes', richReport.topIssues.length === 0);

/* ------------------------------ полный fail ------------------------------- */

const emptySnapshot = snapshot('<html><body><h1>Nothing</h1></body></html>');
const emptyFacts = parseSiteFacts(emptySnapshot);
const empty = parseB2aFacts(emptySnapshot, emptyFacts, {
  probes: [probe('https://example.com/openapi.json', '', 'text/html', 404)],
});
const emptyReport = scoreB2aFacts(empty);

check(
  'API spec: 404/no spec → fail, JSON check unavailable',
  emptyReport.checks.find((item) => item.id === 'b2a_api_spec')?.status === 'fail' &&
    emptyReport.checks.find((item) => item.id === 'b2a_api_json')?.status === 'unavailable',
);
check(
  'price: no structured/meta/visible → fail',
  empty.prices.structured.length === 0 &&
    empty.prices.meta.length === 0 &&
    empty.prices.visible.length === 0 &&
    emptyReport.checks.find((item) => item.id === 'b2a_price_structured')?.status === 'fail' &&
    emptyReport.checks.find((item) => item.id === 'b2a_price_visible')?.status === 'fail',
);
check(
  'x402: no header/mention → fail',
  empty.x402.signal === 'none' &&
    emptyReport.checks.find((item) => item.id === 'b2a_x402')?.status === 'fail',
);
check(
  'unavailable JSON check is excluded from the denominator',
  emptyReport.score === 0 && emptyReport.band === 'critical',
  `${emptyReport.score}`,
);
check(
  'top-3 B2A issues start with API spec and structured price',
  emptyReport.topIssues.map((issue) => issue.id).join(',') ===
    'b2a_api_spec,b2a_price_structured,b2a_x402',
  emptyReport.topIssues.map((issue) => issue.id).join(','),
);

/* ------------------------------ partials ---------------------------------- */

const partialSnapshot = snapshot(
  '<html><body><h1>Clinic</h1><p>Price: 99 USD per month</p></body></html>',
);
const partialFacts = parseSiteFacts(partialSnapshot);
const partial = parseB2aFacts(partialSnapshot, partialFacts, {
  probes: [probe('https://example.com/openapi.json', '', 'application/json', 401)],
});
const partialReport = scoreB2aFacts(partial);

check(
  'API spec: 401 → partial, not pass',
  partialReport.checks.find((item) => item.id === 'b2a_api_spec')?.status === 'partial' &&
    partialReport.checks.find((item) => item.id === 'b2a_api_spec')?.points === 15,
);
check(
  'price: visible only → structured fail, visible pass',
  partial.prices.structured.length === 0 &&
    partial.prices.visible.length > 0 &&
    partialReport.checks.find((item) => item.id === 'b2a_price_structured')?.status === 'fail' &&
    partialReport.checks.find((item) => item.id === 'b2a_price_visible')?.status === 'pass',
);

const metaSnapshot = snapshot(
  '<html><head><meta property="product:price:amount" content="149"><meta property="product:price:currency" content="USD"></head><body><h1>Clinic</h1></body></html>',
);
const metaFacts = parseSiteFacts(metaSnapshot);
const meta = parseB2aFacts(metaSnapshot, metaFacts, { probes: [] });
const metaReport = scoreB2aFacts(meta);
check(
  'price: meta only → partial',
  meta.prices.structured.length === 0 &&
    meta.prices.meta[0]?.amount === 149 &&
    metaReport.checks.find((item) => item.id === 'b2a_price_structured')?.status === 'partial',
);

const jsonLinkSnapshot = snapshot('<html><body><a href="/data.json">data</a></body></html>');
const jsonLinkFacts = parseSiteFacts(jsonLinkSnapshot);
const jsonLink = parseB2aFacts(jsonLinkSnapshot, jsonLinkFacts, {
  probes: [probe('https://example.com/data.json', '{"ok":true}')],
});
check(
  'API JSON: explicit JSON link without spec → partial',
  jsonLink.api.spec === null &&
    jsonLink.api.jsonLinks.length === 1 &&
    scoreB2aFacts(jsonLink).checks.find((item) => item.id === 'b2a_api_json')?.status ===
      'partial',
);

const x402MentionSnapshot = snapshot(
  '<html><body><p>Pay with x402 for machine purchases</p></body></html>',
);
const x402MentionFacts = parseSiteFacts(x402MentionSnapshot);
const x402Mention = parseB2aFacts(x402MentionSnapshot, x402MentionFacts, { probes: [] });
check(
  'x402: mention only → partial',
  x402Mention.x402.signal === 'mention' &&
    scoreB2aFacts(x402Mention).checks.find((item) => item.id === 'b2a_x402')?.status ===
      'partial',
);

/* ----------------------- x402 v2 challenge из OpenAPI ---------------------- */

const x402Spec = {
  openapi: '3.1.0',
  servers: [{ url: 'https://example.com' }],
  paths: {
    '/api/audit/paid': {
      get: {
        responses: {
          402: {
            headers: {
              'PAYMENT-REQUIRED': { schema: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};
const x402Header = Buffer.from(
  JSON.stringify({
    x402Version: 2,
    accepts: [
      {
        scheme: 'exact',
        network: 'eip155:8453',
        amount: '1000000',
        asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        payTo: '0x0000000000000000000000000000000000000001',
      },
    ],
  }),
).toString('base64');

const challengeSnapshot = snapshot('<html><body><h1>Clinic</h1></body></html>');
const challengeFacts = parseSiteFacts(challengeSnapshot);
const liveChallenge = parseB2aFacts(challengeSnapshot, challengeFacts, {
  probes: [probe('https://example.com/openapi.json', JSON.stringify(x402Spec))],
  x402Probe: {
    url: 'https://example.com/api/audit/paid',
    status: 402,
    ok: false,
    contentType: 'application/json',
    text: '',
    error: 'HTTP 402',
    headers: { 'content-type': 'application/json', 'payment-required': x402Header },
  },
});
check(
  'x402: OpenAPI 402 + live challenge → pass',
  liveChallenge.api.spec?.x402DiscoveryUrl === 'https://example.com/api/audit/paid' &&
    liveChallenge.x402.signal === 'challenge' &&
    scoreB2aFacts(liveChallenge).checks.find((item) => item.id === 'b2a_x402')?.status ===
      'pass',
  liveChallenge.x402.evidence[0],
);

const fakeChallenge = parseB2aFacts(challengeSnapshot, challengeFacts, {
  probes: [probe('https://example.com/openapi.json', JSON.stringify(x402Spec))],
  x402Probe: {
    url: 'https://example.com/api/audit/paid',
    status: 402,
    ok: false,
    contentType: 'application/json',
    text: '',
    error: 'HTTP 402',
    headers: { 'content-type': 'application/json', 'payment-required': 'not-base64' },
  },
});
check(
  'x402: bare 402 without a valid challenge → fail',
  fakeChallenge.x402.signal === 'none' &&
    scoreB2aFacts(fakeChallenge).checks.find((item) => item.id === 'b2a_x402')?.status ===
      'fail',
);

const thousandSnapshot = snapshot(
  '<html><body><h1>Clinic</h1><p>Price: $1,200 per month</p></body></html>',
);
const thousandFacts = parseSiteFacts(thousandSnapshot);
const thousand = parseB2aFacts(thousandSnapshot, thousandFacts, { probes: [] });
check(
  'visible price parses thousands, not 1.2',
  thousand.prices.visible[0]?.amount === 1200,
  String(thousand.prices.visible[0]?.amount),
);

// `\b` в JS не видит кириллицу: «Стоимость» раньше не давала контекст, и
// русская цена на главной getmono.site не находилась вовсе.
const cyrillicContextSnapshot = snapshot(
  '<html><body><h1>Clinic</h1><p>Стоимость проекта: 5 000 ₾</p></body></html>',
);
const cyrillicContextFacts = parseSiteFacts(cyrillicContextSnapshot);
const cyrillicContext = parseB2aFacts(cyrillicContextSnapshot, cyrillicContextFacts, {
  probes: [],
});
check(
  'visible price: Cyrillic context «Стоимость» works',
  cyrillicContext.prices.visible[0]?.amount === 5000 &&
    cyrillicContext.prices.visible[0]?.currency === 'GEL',
  String(cyrillicContext.prices.visible[0]?.evidence),
);

/* -------------------- опубликованные артефакты getmono.site ---------------- */
//
// Сканер B2A читает главную страницу и /openapi.json. Оба артефакта лежат в
// репозитории (public/openapi.json, lib/b2a-offer.ts), поэтому проверяем их без
// сети: спека должна дать pass по API, оффер — structured price 149 USD.
// x402 намеренно остаётся «none»: платёжного челленджа у нас нет, а фейковый
// заголовок обещал бы оплату, которой не существует (BACKLOG Phase 2 lock).
const publishedSpec = readFileSync(new URL('../public/openapi.json', import.meta.url), 'utf8');
const specRecord = JSON.parse(publishedSpec) as {
  openapi?: unknown;
  paths?: Record<string, unknown>;
};
check(
  'published openapi.json is OpenAPI 3 with the audit path',
  typeof specRecord.openapi === 'string' &&
    specRecord.openapi.startsWith('3.') &&
    Boolean(specRecord.paths?.['/api/ai-search/audit']),
  String(specRecord.openapi),
);

const ownSnapshot = snapshot(
  `<html><head><script type="application/ld+json">${JSON.stringify(
    b2aAuditJsonLd('ru'),
  )}</script></head><body><h1>Каталог AI-агентов</h1><p>Агенты — от $49/мес</p></body></html>`,
);
const ownFacts = parseSiteFacts(ownSnapshot);
const own = parseB2aFacts(ownSnapshot, ownFacts, {
  probes: [probe('https://getmono.site/openapi.json', publishedSpec)],
});
const ownReport = scoreB2aFacts(own);
check(
  'own artifacts: API spec and JSON contract pass',
  own.api.spec?.kind === 'openapi' &&
    ownReport.checks.find((item) => item.id === 'b2a_api_spec')?.status === 'pass' &&
    ownReport.checks.find((item) => item.id === 'b2a_api_json')?.status === 'pass',
  ownReport.checks.map((item) => `${item.id}:${item.status}`).join(','),
);
check(
  'own artifacts: $149 USD offer is a structured price',
  own.prices.structured[0]?.amount === 149 &&
    own.prices.structured[0]?.currency === 'USD' &&
    ownReport.checks.find((item) => item.id === 'b2a_price_structured')?.status === 'pass',
  own.prices.structured[0]?.evidence,
);
check(
  'own artifacts: readiness is strong without a fake x402 signal',
  ownReport.band === 'strong' &&
    ownReport.score !== null &&
    ownReport.score >= 80 &&
    own.x402.signal === 'none',
  `${ownReport.score}/${ownReport.band}`,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
