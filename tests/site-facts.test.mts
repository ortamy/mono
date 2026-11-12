// Снимок сайта → факты: парсер и нормализация URL.
//
// Сеть не трогаем: `parseSiteFacts` — чистая функция, поэтому проверяем её
// фикстурами. Отдельно проверяем robots-правила: именно там легко решить, что
// «бот упомянут» = «бот разрешён», и завысить скор.
import { normalizeAuditUrl } from '../lib/site-facts/fetch.ts';
import { parseSiteFacts } from '../lib/site-facts/parse.ts';
import type { SiteResource, SiteSnapshot } from '../lib/site-facts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function resource(text: string, overrides: Partial<SiteResource> = {}): SiteResource {
  return {
    ok: true,
    status: 200,
    text,
    chars: text.length,
    finalUrl: 'https://example.com/',
    error: null,
    truncated: false,
    ...overrides,
  };
}

const HTML = `<!doctype html>
<html lang="ru">
<head>
  <title>Стоматология в Тбилиси — запись онлайн</title>
  <meta name="description" content="Лечение зубов без боли: запись онлайн, отзывы пациентов, цены и адрес клиники в Тбилиси." />
  <meta property="og:site_name" content="Example Clinic" />
  <link rel="canonical" href="https://example.com/" />
  <meta property="og:image" content="https://example.com/og.png" />
  <meta name="robots" content="noindex, follow" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","sameAs":["https://t.me/clinic"]}</script>
  <script type="application/ld+json">{"@type":"FAQPage","mainEntity":[]}</script>
  <script type="application/ld+json">{broken}</script>
</head>
<body>
  <h1>Стоматология в Тбилиси</h1>
  <h2>Что входит в приём?</h2>
  <h3>Сколько стоит лечение?</h3>
  <h2>Как записаться?</h2>
  <p>Прямой ответ: клиника принимает взрослых и детей, запись онлайн и по телефону, консультация бесплатна.</p>
  <img src="/a.jpg" alt="Кабинет" />
  <img src="/b.jpg" />
  <a href="tel:+995555000000">Позвонить</a>
  <a href="https://instagram.com/clinic">Instagram</a>
  <a href="/contact">Контакты</a>
  <p>Отзывы пациентов и рейтинг клиники.</p>
</body>
</html>`;

function snapshot(overrides: Partial<SiteSnapshot> = {}): SiteSnapshot {
  return {
    requestedUrl: 'https://example.com/',
    origin: 'https://example.com',
    fetchedAt: '2026-11-05T10:00:00.000Z',
    home: resource(HTML, { finalUrl: 'https://example.com/' }),
    robots: resource(
      'User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml',
      { finalUrl: 'https://example.com/robots.txt' },
    ),
    llms: resource('# Clinic\n\n- [Услуги](https://example.com/services)', {
      finalUrl: 'https://example.com/llms.txt',
    }),
    sitemap: resource(
      '<urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/contact</loc></url></urlset>',
      { finalUrl: 'https://example.com/sitemap.xml' },
    ),
    ok: true,
    error: null,
    ...overrides,
  };
}

/* ------------------------------- URL ------------------------------------- */

check('bare domain becomes https', normalizeAuditUrl('example.com') === 'https://example.com/');
check(
  'path is kept and hash is dropped',
  normalizeAuditUrl('https://example.com/path#section') === 'https://example.com/path',
);
check('empty URL is rejected', (() => {
  try {
    normalizeAuditUrl('   ');
    return false;
  } catch {
    return true;
  }
})());
check('non-http scheme is rejected', (() => {
  try {
    normalizeAuditUrl('ftp://example.com');
    return false;
  } catch {
    return true;
  }
})());

/* ------------------------------- факты ----------------------------------- */

const facts = parseSiteFacts(snapshot());
check('title is parsed', facts.title === 'Стоматология в Тбилиси — запись онлайн', facts.title);
check('description is parsed', facts.description.startsWith('Лечение зубов'), facts.description);
check('og:site_name is parsed', facts.siteName === 'Example Clinic', facts.siteName);
check('h1 is parsed once', facts.h1 === 'Стоматология в Тбилиси' && facts.h1Count === 1, `${facts.h1Count}`);
check('lang is parsed', facts.lang === 'ru', facts.lang);
check('canonical is parsed', facts.canonical === 'https://example.com/', facts.canonical);
check('og:image is parsed', facts.ogImage === 'https://example.com/og.png', facts.ogImage);
check('noindex is detected', facts.noindex === true);
check('headings include questions', facts.headings.filter((h) => h.text.includes('?')).length === 3);
check('first paragraph is parsed', facts.firstParagraph.startsWith('Прямой ответ'), facts.firstParagraph);
check('word count is positive', facts.wordCount > 10, String(facts.wordCount));
check('images are counted', facts.imagesTotal === 2 && facts.imagesWithAlt === 1, `${facts.imagesWithAlt}/${facts.imagesTotal}`);
check(
  'sameAs URLs are captured with the type',
  facts.jsonLd.hasSameAs === true &&
    facts.jsonLd.sameAsUrls?.includes('https://t.me/clinic') === true,
);
check(
  'Organization fields are captured, not invented',
  facts.jsonLd.organization?.sameAs.includes('https://t.me/clinic') === true &&
    facts.jsonLd.organization?.name === null,
);
check(
  'contact and social hrefs are kept, not only counted',
  facts.contactHrefs?.includes('tel:+995555000000') === true &&
    facts.socialUrls?.includes('https://instagram.com/clinic') === true,
);
check(
  'visible FAQ pair is captured',
  facts.faqPairs?.some((pair) => pair.question.includes('Как записаться')) === true,
);

const FAQ_HTML = `<html><body>
  <h2>Сколько стоит имплант?</h2>
  <p>Имплант стоит от 1500 лари, включая консультацию и снимок.</p>
  <h2>Есть ли рассрочка?</h2>
  <p>Да, рассрочка на шесть месяцев без переплаты и первого взноса.</p>
</body></html>`;
const withFaq = parseSiteFacts(snapshot({ home: resource(FAQ_HTML) }));
check(
  'two visible FAQ pairs are enough for a FAQPage artifact',
  withFaq.faqPairs?.length === 2,
  String(withFaq.faqPairs?.length ?? 0),
);

// Служебные картинки не считаются контентом: пиксель Метрики, 1×1-пиксель,
// скрытый и декоративный `<img>` не должны портить alt_text. Иначе сайт с
// корректным `alt=""` у счётчика получает ложный провал (так и случилось на
// getmono.site: 1 из 2 «картинок» — пиксель аналитики).
const WITH_PIXELS = HTML.replace(
  '</body>',
  `  <noscript><div><img src="https://mc.yandex.ru/watch/123456" style="position:absolute;left:-9999px" alt="" /></div></noscript>
  <img src="/pixel.gif" width="1" height="1" />
  <img src="/decor.svg" alt="" aria-hidden="true" />
  <img src="/hidden.png" alt="" hidden />
</body>`,
);
const withPixels = parseSiteFacts(snapshot({ home: resource(WITH_PIXELS) }));
check(
  'tracking and decorative images are not counted as content',
  withPixels.imagesTotal === 2 && withPixels.imagesWithAlt === 1,
  `${withPixels.imagesWithAlt}/${withPixels.imagesTotal}`,
);

// Обратная сторона: у настоящей картинки пустой alt — это по-прежнему пропуск.
const withEmptyAlt = parseSiteFacts(
  snapshot({ home: resource(HTML.replace('<img src="/a.jpg" alt="Кабинет" />', '<img src="/a.jpg" alt="" />')) }),
);
check(
  'a content image with an empty alt still counts as missing',
  withEmptyAlt.imagesTotal === 2 && withEmptyAlt.imagesWithAlt === 0,
  `${withEmptyAlt.imagesWithAlt}/${withEmptyAlt.imagesTotal}`,
);

check('JSON-LD types are parsed', facts.jsonLd.types.includes('Organization') && facts.jsonLd.types.includes('FAQPage'));

// Лимит на число типов не должен отсекать легитимную разметку: Service и
// AggregateOffer идут последними блоками layout, и при лимите 12 страница с
// FAQ и отзывами теряла их — проверка jsonld_offer падала при живой разметке.
const MANY_TYPES = parseSiteFacts(
  snapshot({
    home: resource(
      HTML.replace(
        '</head>',
        `  <script type="application/ld+json">{"@type":["WebSite","WebPage","BreadcrumbList","ImageObject","LocalBusiness","Store","Corporation","Offer","Product","ItemList","ListItem","Article","BlogPosting","Country","City","ContactPoint","Person","Rating","Review","Service","AggregateOffer"]}</script>
</head>`,
      ),
    ),
  }),
);
check(
  'the JSON-LD type cap keeps Service and AggregateOffer behind many other types',
  MANY_TYPES.jsonLd.types.includes('Service') && MANY_TYPES.jsonLd.types.includes('AggregateOffer'),
  String(MANY_TYPES.jsonLd.types.length),
);
check('FAQPage flag is set', facts.jsonLd.hasFaqPage === true);
check('sameAs flag is set', facts.jsonLd.hasSameAs === true);
check('invalid JSON-LD is counted', facts.jsonLd.invalidBlocks === 1, String(facts.jsonLd.invalidBlocks));
check('contact links are counted', facts.contactLinks === 1, String(facts.contactLinks));
check('social links are counted', facts.socialLinks === 1, String(facts.socialLinks));
check('contact page link is detected', facts.contactPageLink === true);
check('reviews signal is detected', facts.reviewsSignal === true);
check('sitemap URLs are counted', facts.sitemap.urls === 2, String(facts.sitemap.urls));
check('sitemap line is detected', facts.robots.sitemapLine === true);

/* ------------------------------- robots ---------------------------------- */

const blockedAll = parseSiteFacts(
  snapshot({ robots: resource('User-agent: *\nDisallow: /') }),
);
check('wildcard Disallow blocks all six bots', blockedAll.robots.blockedBots.length === 6, blockedAll.robots.blockedBots.join(','));
check('no bots are allowed when wildcard blocks all', blockedAll.robots.allowedBots.length === 0);

const blockedSpecific = parseSiteFacts(
  snapshot({
    robots: resource('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /'),
  }),
);
check(
  'specific group overrides wildcard',
  blockedSpecific.robots.blockedBots.length === 1 && blockedSpecific.robots.blockedBots[0] === 'GPTBot',
  blockedSpecific.robots.blockedBots.join(','),
);
check('other bots stay allowed', blockedSpecific.robots.allowedBots.length === 5);

const allowedRoot = parseSiteFacts(
  snapshot({ robots: resource('User-agent: *\nAllow: /\nDisallow: /private') }),
);
check('Disallow /private does not block the root', allowedRoot.robots.blockedBots.length === 0);

const emptyRobots = parseSiteFacts(snapshot({ robots: resource('') }));
check('empty robots.txt allows everyone', emptyRobots.robots.blockedBots.length === 0);
check('empty robots.txt is still a 200 response', emptyRobots.robots.ok === true);

/* ------------------------------ unreadable ------------------------------- */

const down = parseSiteFacts(
  snapshot({
    home: resource('', { ok: false, status: 0, error: 'HTTP 503', chars: 0 }),
    robots: resource('', { ok: false, status: 0, error: 'HTTP 503', chars: 0 }),
    llms: resource('', { ok: false, status: 0, error: 'HTTP 503', chars: 0 }),
    sitemap: resource('', { ok: false, status: 0, error: 'HTTP 503', chars: 0 }),
    ok: false,
    error: 'HTTP 503',
  }),
);
check('unreadable home is not ok', down.ok === false);
check('unreadable home keeps the error', down.error === 'HTTP 503', String(down.error));
check('unreadable home has no title', down.title === '');

const spa = parseSiteFacts(
  snapshot({
    home: resource(
      '<div id="root"></div><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script>',
    ),
  }),
);
check('empty JS shell is detected as JS-rendered', spa.jsRendered === true);

/* --------------------------- sameAs honesty ------------------------------ */

const emptySameAs = parseSiteFacts(
  snapshot({
    home: resource(
      '<html><head><script type="application/ld+json">{"@type":"Organization","sameAs":[]}</script></head><body><h1>x</h1></body></html>',
    ),
  }),
);
check('пустой sameAs не считается подтверждением', emptySameAs.jsonLd.hasSameAs === false);

const junkSameAs = parseSiteFacts(
  snapshot({
    home: resource(
      '<html><head><script type="application/ld+json">{"@type":"Organization","sameAs":["telegram","not a url"]}</script></head><body><h1>x</h1></body></html>',
    ),
  }),
);
check('sameAs без схемы не считается подтверждением', junkSameAs.jsonLd.hasSameAs === false);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
