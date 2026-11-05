// Единый хаб решений: /for-small-business и /en/for-small-business.
//
// Хаб заменил три страницы (/product, /system, /en/system) и стал точкой входа
// в три оффера: SMB, пилот Agent OS и Enterprise. Тест сторожит то, что
// разъезжается быстрее всего при правке текста и перестановке секций:
//  - лестница тарифов: три ступени в порядке smb → mid → enterprise, цены и
//    ссылки CTA не разъехались с офферами, популярна только средняя ступень;
//  - чистота копии: в английском тексте нет кириллицы, подписи кнопок не
//    длиннее двух слов (docs/ui/RULES.md §1);
//  - внутренние ссылки живые: демо, Agent OS, Enterprise и «концепты» ведут на
//    существующие страницы, а не в 404;
//  - старые URL (/product, /system, /en/system) отдают редирект, а не 404 —
//    иначе внешние ссылки и закладки ведут в пустоту.
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
/** Чтение, которое не роняет весь прогон: отсутствие файла — это FAIL, не краш. */
const readOr = (rel: string) => (exists(rel) ? read(rel) : '');

const CYRILLIC = /[\u0400-\u04FF]/;

/** Все строковые значения языковой копии: в английской кириллицы быть не должно. */
function cyrillicIn(value: unknown, key = '$'): string | null {
  if (typeof value === 'string') {
    if (CYRILLIC.test(value)) return `${key}: ${value.slice(0, 60)}`;
    return null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const found = cyrillicIn(value[index], `${key}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) {
      const found = cyrillicIn(child, `${key}.${childKey}`);
      if (found) return found;
    }
  }
  return null;
}

type Lang = 'ru' | 'en';
const LANGS: Lang[] = ['ru', 'en'];

/** Достать значение по точечному пути: 'hero.ctaPrimary', 'freemium.cta.label'. */
function pick(tree: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => {
    if (!node || typeof node !== 'object') return undefined;
    return (node as Record<string, unknown>)[key];
  }, tree);
}

/** Сайт-путь → файл страницы: '/en/agent-os' → 'app/en/agent-os/page.tsx'. */
function pageFileFor(href: string): string {
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '').replace(/^\/+/, '');
  return clean ? `app/${clean}/page.tsx` : 'app/page.tsx';
}

/** Тело массива по имени константы — чтобы проверять «внутри», а не «где-то в файле». */
function arrayBlock(source: string, name: string): string {
  const start = source.indexOf(`const ${name}`);
  if (start < 0) return '';
  const end = source.indexOf('];', start);
  return end < 0 ? source.slice(start) : source.slice(start, end);
}

/* -------------------------------- A. файлы -------------------------------- */

const HUB_FILES = [
  'app/for-small-business/page.tsx',
  'app/en/for-small-business/page.tsx',
  'components/solutions/copy.ts',
  'components/solutions/solutions-landing.tsx',
  'components/solutions/pricing-ladder.tsx',
  'components/solutions/freemium-block.tsx',
  'components/solutions/hero-mockup.tsx',
  'data/offers.ts',
];
for (const file of HUB_FILES) {
  check(`${file} exists`, exists(file));
}

/* ----------------------------- B. метаданные ------------------------------ */

const ruPage = readOr('app/for-small-business/page.tsx');
const enPage = readOr('app/en/for-small-business/page.tsx');

check('RU hub builds its metadata', ruPage.includes('buildMetadata('));
check('RU hub is canonical at /for-small-business', /path\s*:\s*['"]\/for-small-business['"]/.test(ruPage));
check(
  'RU hub declares ru/en hreflang',
  /languages\s*:\s*\{[^}]*\bru\s*:/.test(ruPage) && /languages\s*:\s*\{[^}]*\ben\s*:/.test(ruPage),
);
check('EN hub is canonical at /en/for-small-business', /path\s*:\s*['"]\/en\/for-small-business['"]/.test(enPage));
check(
  'EN hub declares ru/en hreflang',
  /languages\s*:\s*\{[^}]*\bru\s*:/.test(enPage) && /languages\s*:\s*\{[^}]*\ben\s*:/.test(enPage),
);
// У /en нет общего layout: шапку, подвал и язык страница рендерит сама.
check('EN hub renders the shared SiteHeader', enPage.includes('<SiteHeader'));
check('EN hub renders the EN footer', enPage.includes('<SiteFooter lang="en"'));
check('EN hub keeps lang="en"', /\blang=["']en["']/.test(enPage));

/* ------------------------------ C. лестница ------------------------------- */

const { OFFER_LADDER } = await import('../data/offers.ts');
const { solutionsCopy } = await import('../components/solutions/copy.ts');

type Tier = { id: string; price: string; href: string; popular?: boolean; footnote?: string };
type Ladder = { tiers: Tier[]; footnote?: string };
const ladderOf = (lang: Lang) => (OFFER_LADDER as Record<Lang, Ladder>)[lang];
const tiersOf = (lang: Lang) => (ladderOf(lang)?.tiers ?? []) as Tier[];
const tierOf = (lang: Lang, id: string) => tiersOf(lang).find((tier) => tier.id === id);

for (const lang of LANGS) {
  const ids = tiersOf(lang).map((tier) => tier.id).join(',');
  check(`${lang} ladder has exactly the three tiers in order`, ids === 'smb,mid,enterprise', ids);
}

check(
  'RU smb price is $1,000 setup + $300/mo',
  tierOf('ru', 'smb')?.price.includes('$1,000') && tierOf('ru', 'smb')?.price.includes('$300'),
  tierOf('ru', 'smb')?.price ?? 'missing',
);
check(
  'EN smb price is $1,000 setup + $300/mo',
  tierOf('en', 'smb')?.price.includes('$1,000') && tierOf('en', 'smb')?.price.includes('$300'),
  tierOf('en', 'smb')?.price ?? 'missing',
);
check('RU smb CTA goes to the hub', tierOf('ru', 'smb')?.href === '/for-small-business', tierOf('ru', 'smb')?.href ?? '');
check('EN smb CTA goes to the EN hub', tierOf('en', 'smb')?.href === '/en/for-small-business', tierOf('en', 'smb')?.href ?? '');

check(
  'RU mid price is the Agent OS pilot',
  tierOf('ru', 'mid')?.price.includes('$5,000') && tierOf('ru', 'mid')?.price.includes('Пилот'),
  tierOf('ru', 'mid')?.price ?? 'missing',
);
check(
  'EN mid price is the Agent OS pilot',
  tierOf('en', 'mid')?.price.includes('$5,000') && tierOf('en', 'mid')?.price.includes('Pilot'),
  tierOf('en', 'mid')?.price ?? 'missing',
);
check('RU mid CTA goes to Agent OS', tierOf('ru', 'mid')?.href === '/agent-os', tierOf('ru', 'mid')?.href ?? '');
check('EN mid CTA goes to EN Agent OS', tierOf('en', 'mid')?.href === '/en/agent-os', tierOf('en', 'mid')?.href ?? '');

check(
  'RU enterprise price starts at $100,000',
  tierOf('ru', 'enterprise')?.price.includes('$100,000'),
  tierOf('ru', 'enterprise')?.price ?? 'missing',
);
check(
  'EN enterprise price starts at $100,000',
  tierOf('en', 'enterprise')?.price.includes('$100,000'),
  tierOf('en', 'enterprise')?.price ?? 'missing',
);
check(
  'RU enterprise CTA goes to the enterprise landing',
  tierOf('ru', 'enterprise')?.href === '/enterprise',
  tierOf('ru', 'enterprise')?.href ?? '',
);
check(
  'EN enterprise CTA goes to the EN enterprise landing',
  tierOf('en', 'enterprise')?.href === '/en/enterprise',
  tierOf('en', 'enterprise')?.href ?? '',
);

// Сноска живёт на лестнице (OfferLadderCopy.footnote), а не в карточке: без неё
// $100,000 читается как ставка, а не как стартовый бюджет проекта.
for (const lang of LANGS) {
  const footnote = String(ladderOf(lang)?.footnote ?? '');
  check(`${lang} ladder footnote says $100,000`, footnote.includes('$100,000'), footnote.slice(0, 120));
}

// Надстройка над тарифом одна — пилот Agent OS: лестница рисует «популярно» только
// у неё, SMB-ступень остаётся базовой.
check('smb tier is not marked popular', tierOf('ru', 'smb')?.popular !== true && tierOf('en', 'smb')?.popular !== true);
check('mid tier is marked popular', tierOf('ru', 'mid')?.popular === true && tierOf('en', 'mid')?.popular === true);

/* --------------------------- D. чистота копии ----------------------------- */

const copyOf = (lang: Lang) => solutionsCopy(lang) as Record<string, unknown>;
const enCopy = copyOf('en');
const ruCopy = copyOf('ru');

check('RU copy is not empty', JSON.stringify(ruCopy).length > 200, String(JSON.stringify(ruCopy).length));
check('EN copy is not empty', JSON.stringify(enCopy).length > 200, String(JSON.stringify(enCopy).length));
const enCyrillic = cyrillicIn(enCopy);
check('EN copy has no Cyrillic', enCyrillic === null, enCyrillic ?? '');

// Лимит подписи кнопки — два слова (docs/ui/RULES.md §1). Подписи живут в
// словаре и рендерятся из данных, поэтому `npm run check:buttons` их не видит:
// лимит держит этот тест. «Начать бесплатно» и «Start free» — ровно на границе.
const CTA_PATHS = [
  'hero.ctaPrimary',
  'hero.ctaSecondary',
  'offer.cta',
  'agentOs.cta',
  'enterprise.cta',
  'finalCta.cta',
  'freemium.cta.label',
];
for (const lang of LANGS) {
  const copy = copyOf(lang);
  for (const path of CTA_PATHS) {
    const label = pick(copy, path);
    const text = typeof label === 'string' ? label : '';
    check(
      `${lang} ${path} holds the two-word button limit`,
      text.length > 0 && text.split(/\s+/).length <= 2,
      text || 'missing',
    );
  }
}

/* -------------------------- E. внутренние ссылки -------------------------- */

// Герой-CTA ведёт наружу (Telegram поддержки) — такие ссылки не резолвятся в
// app/. Проверяем только, что это действительно внешний https-адрес.
const heroCta = pick(enCopy, 'hero.ctaHref');
check('hero CTA is an external link', typeof heroCta === 'string' && /^https:\/\//.test(heroCta), String(heroCta ?? ''));

// Демо-кейсы: href вида /demo/<slug>/ должен открывать страницу демо или JSON
// контента, иначе витрина хаба уводит в 404.
const DEMO_LINK = /\/demo\/([a-z0-9][a-z0-9-]*)\/?$/i;
let demoLinks = 0;
for (const lang of LANGS) {
  const items = pick(copyOf(lang), 'demos.items');
  const list = Array.isArray(items) ? (items as Array<Record<string, unknown>>) : [];
  check(`${lang} hub lists demo cases`, list.length > 0, String(list.length));
  for (const item of list) {
    const href = String(item.href ?? '');
    const match = href.match(DEMO_LINK);
    if (!match) continue; // внешняя ссылка на живое демо — не внутренний роут
    demoLinks++;
    const slug = match[1];
    check(
      `${lang} demo ${slug} has a page or content`,
      exists(`app/demo/${slug}/page.tsx`) || exists(`content/demos/${slug}.json`),
      href,
    );
  }
}
check('hub links its demo cases as site routes', demoLinks > 0, String(demoLinks));

// Agent OS, Enterprise и «Все концепты» — входы в воронку со страницы хаба.
for (const lang of LANGS) {
  for (const path of ['agentOs.href', 'enterprise.href', 'proof.moreHref']) {
    const href = String(pick(copyOf(lang), path) ?? '');
    check(
      `${lang} ${path} resolves under app/`,
      href.startsWith('/') && exists(pageFileFor(href)),
      `${href || 'missing'} → ${pageFileFor(href)}`,
    );
  }
}

/* ----------------------------- F. редиректы ------------------------------- */

const redirects = readOr('lib/agents-redirects.mjs');
check(
  'redirects file exports solutionsRedirects',
  /export\s+(?:function|const)\s+solutionsRedirects/.test(redirects),
);
// Шесть пар: оба варианта пути на каждый старый URL (trailingSlash: source без
// слэша не матчит путь со слэшем). /product и /system теперь служебные адреса,
// а не страницы — их контент живёт в хабе.
const SOLUTIONS_REDIRECTS: Array<[string, string]> = [
  ['/product', '/for-small-business/'],
  ['/product/', '/for-small-business/'],
  ['/system', '/for-small-business/'],
  ['/system/', '/for-small-business/'],
  ['/en/system', '/en/for-small-business/'],
  ['/en/system/', '/en/for-small-business/'],
];
for (const [source, destination] of SOLUTIONS_REDIRECTS) {
  check(
    `redirect ${source} → ${destination}`,
    redirects.includes(`moved('${source}', '${destination}')`),
  );
}

/* ----------------------------- G. реестры --------------------------------- */

const sitemap = readOr('app/sitemap.ts');
check('sitemap lists the solutions hub', sitemap.includes("'/for-small-business'"));
check('sitemap lists the EN solutions hub', sitemap.includes("'/en/for-small-business'"));
check(
  'sitemap no longer lists /product',
  !sitemap.includes("canonicalPageUrl('/product')"),
  (sitemap.match(/canonicalPageUrl\('\/product[^')]*'\)/g) ?? []).join(' '),
);

const localeSrc = readOr('lib/locale.ts');
const enBaseRoutes = arrayBlock(localeSrc, 'EN_BASE_ROUTES');
check('EN_BASE_ROUTES lists the solutions pair', enBaseRoutes.includes("'/for-small-business/'"));
check(
  'EN_BASE_ROUTES drops /system',
  enBaseRoutes.length > 0 && !enBaseRoutes.includes("'/system/'"),
  enBaseRoutes.slice(0, 120),
);

const sections = readOr('lib/sections.ts');
check('sections registry knows the solutions hub', sections.includes("'/for-small-business'"));
check('sections registry drops /product', !sections.includes("'/product'"));

/* ------------------------- H. заглушки старых URL ------------------------- */

const STUBS: Array<[string, string]> = [
  ['app/product/page.tsx', '/for-small-business/'],
  ['app/system/page.tsx', '/for-small-business/'],
  ['app/en/system/page.tsx', '/en/for-small-business/'],
];
for (const [file, target] of STUBS) {
  const src = readOr(file);
  check(`${file} exists`, src.length > 0);
  check(`${file} is a meta-refresh stub`, src.includes('httpEquiv="refresh"'));
  check(`${file} is noindex`, src.includes('index: false'));
  check(`${file} points at ${target}`, src.includes(target));
}

/* ---------------------- I. сегмент с хабов в форму ------------------------ */
// P0: форма живёт на /contact, поэтому Referer при сабмите уже не хаб.
// Сегмент передаётся ссылкой, форма читает query и отправляет его в API.

const { hubContactHref } = await import('../components/segment-hub/copy.ts');
const { segmentFromSearch } = await import('../lib/leads/client-segment.ts');

check('mid hub contact link carries segment', hubContactHref('/contact', 'mid-market') === '/contact?segment=mid');
check(
  'enterprise hub contact link carries segment',
  hubContactHref('/contact', 'enterprise') === '/contact?segment=enterprise',
);
check(
  'EN mid hub contact link carries segment',
  hubContactHref('/en/contact', 'mid-market') === '/en/contact?segment=mid',
);
check(
  'EN enterprise hub contact link carries segment',
  hubContactHref('/en/contact', 'enterprise') === '/en/contact?segment=enterprise',
);
check('non-contact hub link is untouched', hubContactHref('/agent-os', 'mid-market') === '/agent-os');

const hubSrc = readOr('components/segment-hub/segment-hub.tsx');
check('hub product CTA uses hubContactHref', hubSrc.includes('hubContactHref(item.href, segment)'));
check('hub final CTA uses hubContactHref', hubSrc.includes('hubContactHref(copy.finalCta.href, segment)'));

const solutionsSrc = readOr('components/solutions/solutions-landing.tsx');
check('EN SMB CTA carries segment=smb', solutionsSrc.includes('/en/contact?segment=smb'));

const ruForm = readOr('components/shop/contact-form.tsx');
check('RU form reads segment from query', ruForm.includes('currentLeadSegment()'));
check('RU form sends segment', ruForm.includes('segment,'));
check('RU form validates via canon', readOr('lib/leads/client-segment.ts').includes('normalizeLeadSegment'));

const enForm = readOr('components/en/en-contact-form.tsx');
check('EN form reads segment from query', enForm.includes('currentLeadSegment()'));
check('EN form sends segment', enForm.includes('segment,'));

check('query mid is accepted', segmentFromSearch('?segment=mid') === 'mid');
check('query enterprise is accepted', segmentFromSearch('?segment=enterprise') === 'enterprise');
check('query junk becomes unknown', segmentFromSearch('?segment=gov') === 'unknown');
check('empty query becomes unknown', segmentFromSearch('') === 'unknown');
check('client segment reads window search', readOr('lib/leads/client-segment.ts').includes('window.location.search'));

const attributionSrc = readOr('lib/leads/attribution.ts');
check('audit lead-magnet maps to smb', attributionSrc.includes("['/audit', 'smb']"));
check('ai-search lead-magnet maps to smb', attributionSrc.includes("['/ai-search', 'smb']"));

const productLinkSrc = readOr('lib/leads/product-link.ts');
check('catalog lookup has a 1.5s timeout', productLinkSrc.includes('LOOKUP_TIMEOUT_MS = 1500'));
check('catalog lookup races the timeout', productLinkSrc.includes('Promise.race'));
check('catalog lookup clears the timer', productLinkSrc.includes('withTimeout(lookup, LOOKUP_TIMEOUT_MS)'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
