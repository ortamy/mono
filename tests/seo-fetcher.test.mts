// «Зрение» SEO-аудитора: H1, canonical, hreflang и JSON-LD должны доезжать до
// промпта, иначе модель считает разметку отсутствующей.
//
// Парсер — чистая функция, поэтому основная часть теста без сети. Сетевую
// обвязку (sitemap → страницы → ошибки) проверяем подменой globalThis.fetch.
import assert from 'node:assert/strict';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { parseSeoSnapshot, formatSeoPage, fetchSiteSeoData } = await import(
  '../lib/agents/tools/seo-fetcher.ts'
);

/* ---------------------------------------------------------------------------
 * 1. Полная страница: все четыре поля и точный формат блока для промпта.
 * ------------------------------------------------------------------------- */

const fullPage = `<!doctype html>
<html lang="ru"><head>
  <title>Тарифы &amp; планы</title>
  <meta content="Старт &quot;$49&quot; в месяц" name="description" />
  <link href="https://getmono.site/pricing/" rel="canonical" />
  <link hrefLang="ru" href="https://getmono.site/pricing/" rel="alternate" />
  <link rel="alternate" hrefLang="en" href="https://getmono.site/en/pricing/" />
  <link rel="alternate" hrefLang="x-default" href="https://getmono.site/pricing/" />
  <link rel="alternate" hrefLang="ru" href="https://getmono.site/pricing/" />
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","contactPoint":{"@type":"ContactPoint"}},{"@type":"ProfessionalService","address":{"@type":"PostalAddress"}}]}</script>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":["Service","WebSite"]}</script>
  <script>window.__payload = {"@type":"NotJsonLd"};</script>
</head><body>
  <script>const fake = "<h1>Фейковый H1 из скрипта</h1>";</script>
  <h1 class="title">Тарифы <span>AI</span><br/>консьержа</h1>
</body></html>`;

const full = parseSeoSnapshot(fullPage);

check('title decoded', full.title === 'Тарифы & планы', full.title);
check('description decoded', full.description === 'Старт "$49" в месяц', full.description);
check('one visible h1 counted', full.h1s.length === 1, JSON.stringify(full.h1s));
check('h1 nested markup becomes text', full.h1s[0] === 'Тарифы AI консьержа', full.h1s[0]);
check('canonical extracted', full.canonical === 'https://getmono.site/pricing/', String(full.canonical));
check('hreflang keeps order and dedupes', full.hreflangs.join(',') === 'ru,en,x-default', full.hreflangs.join(','));
check(
  'json-ld page types only (nested noise excluded)',
  full.jsonLdTypes.join(',') === 'Organization,ProfessionalService,Service,WebSite',
  full.jsonLdTypes.join(','),
);

const fullBlock = formatSeoPage('https://getmono.site/pricing/', full);
check('block heading has URL label', fullBlock.startsWith('### URL: https://getmono.site/pricing/\n'));
check(
  'block matches the agreed prompt format',
  fullBlock ===
    [
      '### URL: https://getmono.site/pricing/',
      '- Title: Тарифы & планы',
      '- Description: Старт "$49" в месяц',
      '- H1 Count: 1 (Text: "Тарифы AI консьержа")',
      '- Canonical: https://getmono.site/pricing/',
      '- Hreflang: ru, en, x-default',
      '- JSON-LD Types: Organization, ProfessionalService, Service, WebSite',
    ].join('\n'),
  fullBlock,
);

/* ---------------------------------------------------------------------------
 * 2. Страница без разметки: ноль H1 и честные «(missing)», без падения.
 * ------------------------------------------------------------------------- */

const bare = parseSeoSnapshot('<html><head><title>Без разметки</title></head><body><p>hi</p></body></html>');
check('no h1 is an empty list', bare.h1s.length === 0, JSON.stringify(bare.h1s));
check('no canonical is null', bare.canonical === null, String(bare.canonical));
check('no hreflang is empty', bare.hreflangs.length === 0, JSON.stringify(bare.hreflangs));
check('no json-ld is empty', bare.jsonLdTypes.length === 0, JSON.stringify(bare.jsonLdTypes));

const bareBlock = formatSeoPage('https://example.test/empty/', bare);
check(
  'missing fields are reported, not silently dropped',
  bareBlock ===
    [
      '### URL: https://example.test/empty/',
      '- Title: Без разметки',
      '- Description: (missing)',
      '- H1 Count: 0 (Text: none)',
      '- Canonical: (missing)',
      '- Hreflang: (missing)',
      '- JSON-LD Types: (missing)',
    ].join('\n'),
  bareBlock,
);

/* ---------------------------------------------------------------------------
 * 3. Ошибки SEO-разметки, которые аудитор должен увидеть: два H1, битый
 *    JSON-LD, сущности, кавычки в атрибутах.
 * ------------------------------------------------------------------------- */

const twoH1 = parseSeoSnapshot('<h1>Первый</h1><h1>Второй</h1>');
check('two h1 counted', twoH1.h1s.length === 2, String(twoH1.h1s.length));
check(
  'two h1 both in one line',
  formatSeoPage('https://example.test/', twoH1).includes('- H1 Count: 2 (Text: "Первый" | "Второй")'),
  formatSeoPage('https://example.test/', twoH1),
);

const brokenJsonLd = parseSeoSnapshot(
  '<script type="application/ld+json">{ "@type": ["FAQPage", "Organization"], broken</script>',
);
check('invalid json-ld falls back to @type regex', brokenJsonLd.jsonLdTypes.join(',') === 'FAQPage,Organization', brokenJsonLd.jsonLdTypes.join(','));

const entities = parseSeoSnapshot("<h1>A&amp;B &#171;тест&#187; &#x27;ok&#x27;</h1>");
check('entities decoded in h1', entities.h1s[0] === "A&B «тест» 'ok'", entities.h1s[0]);

const multiLine = parseSeoSnapshot('<h1>Строка&#10;вторая</h1>');
check('entities cannot inject a new line into the block', multiLine.h1s[0] === 'Строка вторая', JSON.stringify(multiLine.h1s[0]));

const singleQuoted = parseSeoSnapshot(
  "<link rel='canonical' href='https://example.test/a/'><link rel='alternate' hrefLang='ka' href='https://example.test/ka/a/'>",
);
check('single-quoted attributes work', singleQuoted.canonical === 'https://example.test/a/', String(singleQuoted.canonical));
check('single-quoted hrefLang works', singleQuoted.hreflangs.join(',') === 'ka', singleQuoted.hreflangs.join(','));

/* ---------------------------------------------------------------------------
 * 4. Сетевая обвязка: sitemap, дедупликация, ошибка одной страницы не роняет
 *    остальные, падение sitemap возвращает понятную строку.
 * ------------------------------------------------------------------------- */

type StubResult = { status?: number; body?: string } | Error;
const originalFetch = globalThis.fetch;

function stubFetch(routes: Record<string, StubResult>): string[] {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(url);
    const route = routes[url];
    if (!route) return new Response('not found', { status: 404 });
    if (route instanceof Error) throw route;
    return new Response(route.body ?? '', { status: route.status ?? 200 });
  }) as typeof fetch;
  return calls;
}

try {
  const calls = stubFetch({
    'https://example.test/sitemap.xml': {
      body: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset>',
        '<url><loc>https://example.test/</loc></url>',
        '<url><loc>https://example.test/about/</loc></url>',
        '<url><loc>https://example.test/about/</loc></url>',
        '</urlset>',
      ].join(''),
    },
    'https://example.test/': {
      body: '<title>Главная</title><link rel="canonical" href="https://example.test/"><h1>Главная</h1>',
    },
    'https://example.test/about/': { status: 500 },
  });

  const report = await fetchSiteSeoData('https://example.test/');
  check('sitemap requested once', calls[0] === 'https://example.test/sitemap.xml', calls[0]);
  check('duplicate loc fetched once', calls.filter((url) => url === 'https://example.test/about/').length === 1, calls.join(' '));
  check('healthy page has full block', report.includes('- Canonical: https://example.test/') && report.includes('- H1 Count: 1'), report);
  check('broken page is marked in place', report.includes('### URL: https://example.test/about/\n- Failed to fetch: HTTP 500'), report);
  check('two pages are separated by a blank line', report.includes('\n\n### URL: https://example.test/about/'), report);

  stubFetch({ 'https://example.test/sitemap.xml': { body: '<urlset><url><loc>https://example.test/</loc></url></urlset>' } });
  const missingPage = await fetchSiteSeoData('https://example.test');
  check('unreachable page does not abort the report', missingPage.includes('- Failed to fetch: HTTP 404'), missingPage);

  stubFetch({});
  const noSitemap = await fetchSiteSeoData('https://down.test/');
  check('sitemap failure is a plain string', noSitemap === 'Failed to fetch https://down.test/sitemap.xml: HTTP 404', noSitemap);

  stubFetch({ 'https://example.test/sitemap.xml': { body: '<urlset></urlset>' } });
  const noLoc = await fetchSiteSeoData('https://example.test');
  check('empty sitemap is reported', noLoc === 'Failed to fetch: no <loc> entries in https://example.test/sitemap.xml', noLoc);
} finally {
  globalThis.fetch = originalFetch;
}

try {
  assert.equal(typeof parseSeoSnapshot, 'function');
  assert.equal(typeof formatSeoPage, 'function');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
