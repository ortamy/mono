// Шапка сайта: единая реализация, логотип → «/», CTA без битых якорей,
// контекстные ссылки разделов существуют на своих страницах.
//
// Эти проверки — стражи от регрессий, которые уже случались:
//  - /developer называл себя «/ web» и получал светлую шапку на тёмной странице;
//  - /demo и /developer вели кнопку на #contact, которого на странице нет;
//  - /stack показывал якоря агентов (#chatbot, #work…), которых там нет;
//  - логотип в портфолио вёл на /design, а не на главную с консьержем.
import { existsSync, readFileSync } from 'node:fs';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { sectionMeta, normalizePath, SECTION_ROUTES } from '../lib/sections.ts';
import { barNav, ctaFor, headerCopy } from '../lib/header-nav.ts';
import { segmentCopy } from '../components/segment-hub/copy.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
/** Сайт-путь → файл страницы: '/mid-market/x' → 'app/mid-market/x/page.tsx'. */
const pageFileFor = (href: string) => {
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '').replace(/^\/+/, '');
  return clean ? `app/${clean}/page.tsx` : 'app/page.tsx';
};

/* --------------------------- справочник разделов -------------------------- */

check('home has no section suffix', sectionMeta('/').label === null);
check('home is light', sectionMeta('/').tone === 'light');
check(
  'agent os follows the site theme',
  sectionMeta('/agent-os').tone === 'light' && sectionMeta('/en/agent-os').tone === 'light',
);
check(
  'enterprise os is its own light section',
  sectionMeta('/enterprise-os').label === 'enterprise-os' &&
    sectionMeta('/en/enterprise-os').label === 'enterprise-os' &&
    sectionMeta('/enterprise-os').tone === 'light',
);
check('trailing slash is ignored', normalizePath('/ai-agents/') === '/ai-agents');
check('nested route inherits section', sectionMeta('/ai-agents/work/support-furniture/').label === 'ai-agents');
check('en agents is the same section', sectionMeta('/en/ai-agents/').label === 'ai-agents');
check('ka pages are labelled ka', sectionMeta('/ka/ai-agents/').label === 'ka');
check('developer is not web', sectionMeta('/developer').label === 'developer');
check('developer is a dark page', sectionMeta('/developer').tone === 'dark');
check('contacts page is dark', sectionMeta('/contact').tone === 'dark');
check('pricing is light', sectionMeta('/pricing').tone === 'light');
check(
  'concierge is its own light section',
  sectionMeta('/concierge').label === 'concierge' && sectionMeta('/concierge').tone === 'light',
);
check('home stays the studio, not the product', sectionMeta('/').label === null && sectionMeta('/concierge').label !== null);
check('voice is its own light section', sectionMeta('/voice').label === 'voice' && sectionMeta('/voice').tone === 'light');
check('cases is its own light section', sectionMeta('/cases').label === 'cases' && sectionMeta('/cases').tone === 'light');
// Заглушки «В разработке»: раздел у них всё равно должен быть, иначе в логотипе
// на пункте из меню останется один бренд и страница выглядит «чужой».
check(
  'mid-market products are their own light sections',
  // Снятая заглушка «Агентная система» осталась под /mid-market, а два живых
  // продукта сегмента переехали на плоские адреса 2026-11-05: у каждого своя
  // подпись в логотипе, иначе «mono. / revenue-engine» превращался бы в
  // «mono. / mid-market» и страницы выглядели бы одной.
  sectionMeta('/mid-market/agentic-system').label === 'mid-market' &&
    sectionMeta('/revenue-engine').label === 'revenue-engine' &&
    sectionMeta('/omnichannel-ai').label === 'omnichannel-ai' &&
    sectionMeta('/omnichannel-ai').tone === 'light',
);
check(
  'argus is its own light section under enterprise',
  sectionMeta('/enterprise/argus').label === 'argus' &&
    sectionMeta('/en/enterprise/argus').label === 'argus' &&
    sectionMeta('/enterprise/argus').tone === 'light',
);
check(
  'lead-gen is its own light section',
  sectionMeta('/ai-search').label === 'ai-search' &&
    sectionMeta('/en/ai-search').label === 'ai-search' &&
    sectionMeta('/ai-search').tone === 'light',
);
check(
  'ai-audience is its own light section',
  sectionMeta('/ai-audience').label === 'ai-audience' &&
    sectionMeta('/en/ai-audience').label === 'ai-audience' &&
    sectionMeta('/ai-audience').tone === 'light',
);

/* -------------------- EN-копии в справочнике разделов --------------------- */

// Английские страницы подписаны тем же разделом, что и русские двойники:
// locale не должен подменять раздел («mono. / en» вместо «mono. / concierge»).
check('en home is the studio home', sectionMeta('/en').label === null);
check('en home is light', sectionMeta('/en').tone === 'light');
const EN_SECTIONS: Array<[string, string, string]> = [
  ['/en/concierge', 'concierge', 'light'],
  ['/en/pricing', 'pricing', 'light'],
  ['/en/voice', 'voice', 'light'],
  ['/en/contact', 'contact', 'dark'],
  ['/en/about', 'about', 'dark'],
  ['/en/privacy', 'privacy', 'dark'],
  ['/en/web', 'web', 'dark'],
  ['/en/blog', 'blog', 'light'],
  ['/en/ai-agents', 'ai-agents', 'auto'],
  // EN-двойники заглушек «В разработке»: подпись та же, что у RU-страниц.
  ['/en/mid-market/agentic-system', 'mid-market', 'light'],
  ['/en/enterprise/argus', 'argus', 'light'],
  // Enterprise OS — новая пара RU ↔ EN: подпись раздела одинаковая, иначе на
  // английской копии в логотипе пропадал бы раздел.
  ['/en/enterprise-os', 'enterprise-os', 'light'],
  ['/en/ai-search', 'ai-search', 'light'],
  // AI Audience: EN-двойник подписан так же, как RU-оригинал.
  ['/en/ai-audience', 'ai-audience', 'light'],
];
for (const [path, label, tone] of EN_SECTIONS) {
  const meta = sectionMeta(path);
  check(`en section ${path} → ${label}/${tone}`, meta.label === label && meta.tone === tone, `${meta.label}/${meta.tone}`);
}
check(
  'en nested page inherits its own EN section',
  sectionMeta('/en/ai-agents/work/support-furniture/').label === 'ai-agents',
);
// E-commerce (/en/mono) и Brand (/en/brand) удалены из проекта: их URL теперь
// редиректят, а справочник разделов не должен узнавать удалённые страницы.
check(
  'removed EN sections are no longer in the registry',
  sectionMeta('/en/mono').label !== 'e-commerce' && sectionMeta('/en/brand').label !== 'brand',
);
check(
  'every registry prefix is a real path',
  SECTION_ROUTES.every(([prefix]) => prefix.startsWith('/') && !prefix.endsWith('/')),
);

/* ---------------------------------- меню --------------------------------- */

// 2026-11-10: шапка — четыре пункта и одна кнопка. Деление по размеру бизнеса
// снято, легаси-услуги студии (ИИ-консалтинг, A.R.G.U.S., Голосовой AI,
// Омниканальный ИИ, Движок выручки) убраны из глобального меню.
const navRu = barNav('ru');
const navEn = barNav('en');
type NavItem = (typeof navRu)[number];
const navLinks = (items: NavItem[]) => items.flatMap((item) => item.links ?? []);
const navHrefs = (items: NavItem[]) => navLinks(items).map((link) => link.href);
const navAllHrefs = (items: NavItem[]) =>
  items
    .flatMap((item) => [item.href, ...(item.links ?? []).map((link) => link.href)])
    .filter((href): href is string => Boolean(href));

check(
  'header nav has exactly four items',
  navRu.length === 4 && navEn.length === 4,
  String(navRu.length),
);
check(
  'header nav is catalog, Agent OS, solutions and company',
  navRu.map((item) => item.id).join('|') === 'catalog|agentOs|solutions|company' &&
    navEn.map((item) => item.id).join('|') === 'catalog|agentOs|solutions|company',
  navRu.map((item) => item.id).join('|'),
);
check(
  'catalog opens the agent marketplace in both locales',
  navRu[0].label === 'Каталог агентов' &&
    navRu[0].href === '/agents' &&
    navEn[0].label === 'Agent catalog' &&
    navEn[0].href === '/en/agents',
);
check(
  'Agent OS is a direct link to pricing, not the legacy product page',
  navRu[1].label === 'Agent OS' &&
    navRu[1].href === '/pricing' &&
    !navRu[1].links &&
    navEn[1].label === 'Agent OS' &&
    navEn[1].href === '/en/pricing' &&
    !navEn[1].links,
);
check(
  'solutions is a compact four-link industry menu',
  navHrefs([navRu[2]]).join() === '/for-dental,/for-hotels,/for-legal,/industries' &&
    navHrefs([navEn[2]]).join() === '/for-dental,/for-hotels,/for-legal,/en/industries',
  navHrefs([navRu[2]]).join(),
);
check(
  'company is a compact five-link menu',
  navHrefs([navRu[3]]).join() === '/about,/cases,/blog,/partners,/contact' &&
    navHrefs([navEn[3]]).join() === '/en/about,/en/cases,/en/blog,/en/partners,/en/contact',
  navHrefs([navRu[3]]).join(),
);
// Легаси: ни одной колонки по размеру бизнеса и ни одной услуги студии.
const LEGACY_LABELS = [
  'Малый бизнес',
  'Средний бизнес',
  'Крупный бизнес',
  'Small business',
  'Mid-market',
  'Enterprise',
];
const LEGACY_HREFS = [
  '/ai-audience',
  '/en/ai-audience',
  '/concierge',
  '/en/concierge',
  '/voice',
  '/en/voice',
  '/ai-search',
  '/en/ai-search',
  '/ai-agents',
  '/ai-agents/clinics-hotels',
  '/agent-os',
  '/en/agent-os',
  '/enterprise',
  '/en/enterprise',
  '/enterprise-os',
  '/enterprise/argus',
  '/for-mid-market',
  '/en/for-mid-market',
  '/for-enterprise',
  '/en/for-enterprise',
  '/for-small-business',
  '/en/for-small-business',
  '/omnichannel-ai',
  '/revenue-engine',
  '/demo',
];
check(
  'header drops the business-size columns',
  navRu.every((item) => !LEGACY_LABELS.includes(item.label)) &&
    navEn.every((item) => !LEGACY_LABELS.includes(item.label)),
);
check(
  'header drops the legacy studio services',
  [...navAllHrefs(navRu), ...navAllHrefs(navEn)].every((href) => !LEGACY_HREFS.includes(href)),
  [...navAllHrefs(navRu), ...navAllHrefs(navEn)].filter((href) => LEGACY_HREFS.includes(href)).join(' '),
);
check(
  'header keeps audit and AI search out of the dropdowns',
  !navHrefs(navRu).includes('/ai-audience') &&
    !navHrefs(navEn).includes('/en/ai-audience') &&
    !navHrefs(navRu).includes('/ai-search') &&
    !navHrefs(navEn).includes('/en/ai-search'),
);
check(
  'every nav label is at most two words',
  [...navRu, ...navEn].every((item) => item.label.split(/\s+/).length <= 2) &&
    [...navLinks(navRu), ...navLinks(navEn)].every((link) => link.label.split(/\s+/).length <= 2),
  [...navRu, ...navEn]
    .filter((item) => item.label.split(/\s+/).length > 2)
    .map((item) => item.label)
    .join(' '),
);
check(
  'every nav href is a site path',
  navAllHrefs(navRu).every((href) => href.startsWith('/')),
);
check(
  'solutions never point back at the business-size hub',
  navHrefs(navRu).includes('/industries') && !navHrefs(navRu).includes('/for-small-business'),
);

/* ---------------------- лаконичный бар (Vercel Dark) ---------------------- */

const headerSrc = read('components/site-header.tsx');
check(
  'bar has exactly four lean items',
  navRu.map((item) => item.id).join('|') === 'catalog|agentOs|solutions|company' &&
    navEn.map((item) => item.id).join('|') === 'catalog|agentOs|solutions|company',
  navRu.map((item) => item.id).join('|'),
);
check(
  'bar drops the old product tabs and the size badge',
  !headerSrc.includes('ProductTab') &&
    !headerSrc.includes('agentOsBadge') &&
    !headerSrc.includes('Средний бизнес') &&
    !headerSrc.includes('СРЕДНИЙ БИЗНЕС'),
);
check(
  'header renders the four items from barNav and never from navGroups',
  headerSrc.includes('barNav') && headerSrc.includes('<BarNav') && !headerSrc.includes('navGroups'),
);
check(
  'bar store opens the catalogue page in both locales',
  navRu[0].href === '/agents' && navEn[0].href === '/en/agents',
);
check(
  'bar store active state follows its href, not the home page',
  !headerSrc.includes("current === '/' || current === '/en'"),
);
check(
  'bar industries and company keep their real links',
  navRu[2].links?.length === 4 &&
    navRu[3].links?.length === 5 &&
    navEn[2].links?.length === 4 &&
    navEn[3].links?.length === 5,
);
check(
  'desktop bar is the only navigation on lg; burger stays mobile-only',
  headerSrc.includes('lg:flex') && headerSrc.includes('lg:hidden'),
);

/* --------------------------- гостевая точка входа ------------------------- */

// До этого у гостя на десктопе не было ни «Войти», ни «Кабинет»: до формы
// входа можно было добраться только по адресу. Кнопка вторичная, а не акцентная:
// единственная акцентная в шапке — «Проверить сайт».
check(
  'guest header has a login button to /login',
  headerSrc.includes('href="/login"') && headerSrc.includes('{copy.login}') && headerSrc.includes('onAuthPage'),
);
check(
  'header login button hides on the auth pages',
  headerSrc.includes("path === '/login'") && headerSrc.includes("path === '/register'"),
);
check(
  'guest login copy exists in both locales',
  headerCopy('ru').login === 'Войти' && headerCopy('en').login === 'Sign in',
);

/* ------------------------------ английское меню --------------------------- */

const enLinks = navLinks(navEn);
check('EN nav has four items', navEn.length === 4, String(navEn.length));
check(
  'EN nav mirrors the RU structure',
  navEn.map((item) => item.id).join('|') === navRu.map((item) => item.id).join('|'),
);
check('EN catalog opens /en/agents', navEn[0].href === '/en/agents');
check('EN Agent OS opens /en/pricing', navEn[1].href === '/en/pricing');
check(
  'EN solutions keep the industry landings and the all-industries index',
  navHrefs([navEn[2]]).join() === '/for-dental,/for-hotels,/for-legal,/en/industries',
  navHrefs([navEn[2]]).join(),
);
check(
  'EN company mirrors the RU order',
  navHrefs([navEn[3]]).join() === '/en/about,/en/cases,/en/blog,/en/partners,/en/contact',
  navHrefs([navEn[3]]).join(),
);
// Исключение ровно одно: у трёх отраслевых лендингов нет EN-копий, и EN-подписи
// ведут на те же русские страницы. Всё остальное — только /en/*.
const EN_INDUSTRY_EXCEPTION = /^\/(for-dental|for-hotels|for-legal)$/;
check(
  'every EN nav href is English content (industry landings excepted)',
  enLinks.every((link) => link.href.startsWith('/en/') || EN_INDUSTRY_EXCEPTION.test(link.href)),
  enLinks.map((link) => link.href).join(' '),
);
check(
  'EN nav has no RU-only routes',
  !enLinks.some((link) =>
    ['/agents', '/pricing', '/about', '/cases', '/blog', '/partners', '/contact', '/industries'].includes(link.href),
  ),
);
check('EN nav has no Home', !enLinks.some((link) => link.label === 'Home'));
check(
  'EN nav keeps the blog in company',
  navEn[3].links?.some((link) => link.href === '/en/blog') === true,
);

/* ---------------------- ссылки меню открывают страницы -------------------- */

// Регрессия, которую сторожит этот блок: пункт есть в меню, а файла нет — и
// клиент получает 404. «Все отрасли» тоже обязан открывать страницу.
const menuHrefs = [...new Set([...navAllHrefs(navRu), ...navAllHrefs(navEn)])];
const unresolved = menuHrefs.filter((href) => !exists(pageFileFor(href)));
check('every menu href opens a page', unresolved.length === 0, unresolved.join(' '));

/* --------------------- реестр заглушек (lib/dev-pages) -------------------- */

// 2026-11-04: последняя заглушка, «Омниканальный ИИ», получила настоящий
// лендинг /omnichannel-ai, поэтому реестр опустел. 2026-11-10 из шапки ушли
// сами продукты студии: проверяем, что реестр пуст, а живые лендинги остаются
// в карте сайта и не возвращаются в меню.
const devHrefs = DEV_PAGES.flatMap((page) => [page.ru.path, page.en.path]);
const sitemapSrc = read('app/sitemap.ts');
check('the in-development registry is empty', DEV_PAGES.length === 0, String(DEV_PAGES.length));
for (const path of ['/omnichannel-ai', '/en/omnichannel-ai']) {
  check(path + ' is in the sitemap', sitemapSrc.includes("'" + path + "'"));
}
// 2026-11-03: «Агентная система» вышла из реестра — продукт стал Agent OS
// (/agent-os), а старый адрес отдаёт 301 (lib/agents-redirects.mjs).
const RETIRED_PLACEHOLDERS: Array<[string, string]> = [
  ['app/mid-market/agentic-system/page.tsx', '/agent-os/'],
  ['app/en/mid-market/agentic-system/page.tsx', '/en/agent-os/'],
];
check(
  'the retired Agentic System is out of the in-development registry',
  !DEV_PAGES.some((page) => page.ru.path === '/mid-market/agentic-system'),
);
for (const [file, target] of RETIRED_PLACEHOLDERS) {
  const src = read(file);
  check(
    file + ' is a meta-refresh redirect stub',
    src.includes('httpEquiv="refresh"') && src.includes('content="0;url=' + target + '"'),
  );
  check(
    file + ' stays noindex',
    src.includes('index: false') && src.includes('follow: false'),
  );
}
const inDevSrc = read('components/in-development.tsx');
check(
  'in-development template points its CTA at contact',
  inDevSrc.includes("'/contact'") && inDevSrc.includes("'/en/contact'"),
);
check(
  'AI Search is out of the in-development registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'lead-gen') &&
    !devHrefs.includes('/ai-search') &&
    !devHrefs.includes('/en/ai-search'),
);
check(
  'AI Search is the header action, not a nav row',
  ctaFor('/', 'ru').href === '/ai-search' && !navHrefs(navRu).includes('/ai-search'),
);
const leadGenCopySrc = read('data/lead-gen.ts');
check(
  'AI Search landing keeps the approved hero and the subscription prices',
  leadGenCopySrc.includes('How many customers are you losing in ChatGPT?') &&
    leadGenCopySrc.includes('$29/мес') &&
    leadGenCopySrc.includes('$49/мес') &&
    !leadGenCopySrc.includes('$199') &&
    !leadGenCopySrc.includes('$499') &&
    !leadGenCopySrc.includes('$999'),
);

/* ------------------- размер бизнеса = офферная лестница ------------------- */

// Меню больше не строится по размеру бизнеса: осталась одна проверка на
// старый SMB-хаб, чтобы он не вернулся в шапку.
check(
  'SMB never points at the /system stub',
  !navAllHrefs(navRu).some((href) => href === '/system' || href.startsWith('/system/')),
);

/* -------------------------------- CTA-ссылки ------------------------------ */

// С 2026-11-10 кнопка шапки одна на весь сайт: «Проверить сайт» → /ai-search.
// Она не зависит от маршрута: на продуктовых страницах больше нет отдельного
// «Попробовать бесплатно» в шапке — бесплатный старт живёт на самих страницах.
const CTA_PAGES = [
  '/',
  '/blog',
  '/demo',
  '/developer',
  '/ai-agents/',
  '/ai-agents/work/support-furniture/',
  '/web',
  '/audit/',
  '/contact',
  '/voice',
  '/design',
  '/pricing',
  '/agents',
  '/for-dental',
  '/industries',
];
for (const path of CTA_PAGES) {
  const cta = ctaFor(path, 'ru');
  check(
    'CTA on ' + path + ' opens the site checker',
    cta.href === '/ai-search' && cta.label === 'Проверить сайт' && cta.shortLabel === 'Проверить',
    cta.href + ' ' + cta.label,
  );
}
check('EN CTA opens the EN site checker', ctaFor('/en/', 'en').href === '/en/ai-search');
check('EN CTA label is English', ctaFor('/en/agents', 'en').label === 'Check site');
check('ka CTA uses the RU site checker', ctaFor('/ka/ai-agents/', 'ka').href === '/ai-search');

/* --------------------- логотип ведёт на главную своего языка --------------- */

// Логотип остаётся «на главную», но язык учитывается: с /en/* он ведёт на /en/,
// иначе клиент с запада по клику на бренд терял английскую версию.
check(
  'header logo links to the language home',
  headerSrc.includes('homeHref') && headerSrc.includes('href={homeHref}') && headerSrc.includes("'/en/'"),
);
check(
  'logo href does not depend on the section',
  !headerSrc.includes('agentsHomePath') && !headerSrc.includes('href={logoHref}'),
);

/* ----------------------- мобильная подпись CTA ---------------------------- */

// На 375px полная фраза не влезает в шапку и переносится на две строки.
// Поэтому у CTA есть короткая мобильная подпись: она не длиннее 9 символов
// (иначе снова начнёт переноситься) и короче полной. Действие при этом одно
// и то же — сокращается текст, а не смысл и не ссылка.
const CTA_SAMPLES: Array<[string, 'ru' | 'en' | 'ka']> = [
  ['/', 'ru'],
  ['/agents', 'ru'],
  ['/pricing', 'ru'],
  ['/en/', 'en'],
  ['/en/agents', 'en'],
  ['/ka/ai-agents/', 'ka'],
];
check(
  'every CTA has a short mobile label',
  CTA_SAMPLES.every(([path, lang]) => {
    const { label, shortLabel } = ctaFor(path, lang);
    return shortLabel.length > 0 && shortLabel !== label && [...shortLabel].length <= 9;
  }),
  CTA_SAMPLES.map(([path, lang]) => path + ':' + ctaFor(path, lang).shortLabel).join(' '),
);
check(
  'site-check CTA keeps its short mobile label',
  ctaFor('/concierge', 'ru').shortLabel === 'Проверить' &&
    ctaFor('/en/concierge', 'en').shortLabel === 'Check',
);
// Без whitespace-nowrap короткая подпись всё ещё может переноситься на узких
// экранах, а без пары md-hidden/md-inline на мобилке останется полная фраза.
check(
  'header switches the CTA label at md and keeps it on one line',
  headerSrc.includes('md:hidden') &&
    headerSrc.includes('hidden md:inline') &&
    headerSrc.includes('whitespace-nowrap bg-[var(--hdr-accent-bg)]'),
);
const menuSrc = read('components/site-menu.tsx');
check(
  'menu logo links to the language home',
  menuSrc.includes('homeHref') && menuSrc.includes('href={homeHref}') && menuSrc.includes("'/en/'"),
);
// P0: меню должно быть в SSR-разметке, а не монтироваться только после клика.
// Поэтому никаких AnimatePresence/open && и скрытие через CSS.
check(
  'menu links are always rendered server-side',
  !menuSrc.includes('AnimatePresence') &&
    !menuSrc.includes('{open && (') &&
    menuSrc.includes('aria-hidden={!open}'),
);
check(
  'closed menu is hidden with CSS, not unmounted',
  menuSrc.includes("open ? 'visible opacity-100'") &&
    menuSrc.includes('invisible pointer-events-none opacity-0'),
);
// 2026-11-09: шапка — сплошной чёрный хром (Vercel Dark), без стекла. Это
// заодно снимает риск регрессии 05.11.2026: `backdrop-filter` делал <header>
// containing block'ом для `position: fixed` меню, и оно сжималось до высоты
// бара. Теперь фильтра нет, а меню обязано оставаться `fixed inset-0`.
check(
  'header is solid black chrome, without glass or backdrop-filter',
  headerSrc.includes('bg-[var(--hdr-bg)]') &&
    !headerSrc.includes('glass-chrome') &&
    !headerSrc.includes('backdrop-blur') &&
    menuSrc.includes('fixed inset-0'),
);
// Статус — тихая плашка: только токены `--hdr-*`, без цветов статуса; в строке
// с бейджем стрелка не рендерится, иначе длинная подпись + статус не влезают
// в колонку ~218 px. Размер задаётся шкалой (`text-meta`), а не произвольным
// `text-[9px]`: дизайн-рефакторинг перевёл бейдж на токен, поэтому проверяем
// масштаб, а не конкретный литерал.
check(
  'menu is a compact list, not the old four-column megamenu',
  !menuSrc.includes('lg:grid-cols-4') &&
    !menuSrc.includes('linkBlocks') &&
    !menuSrc.includes('industryLinks') &&
    menuSrc.includes('barNav'),
);
check(
  'menu rows carry no product status badges',
  !menuSrc.includes('link.badge'),
);
// Подвал теперь языко-зависимый: с EN-страницы логотип ведёт на /en/, а не на
// русскую главную, иначе переход по логотипу выглядел бы как потеря языка.
// Поэтому литерала href="/" в файле больше нет — проверяем вычисленный homeHref.
const footerSrc = read('components/site-footer.tsx');
check(
  'footer logo links to the language home',
  footerSrc.includes('homeHref') && footerSrc.includes('href={homeHref}') && footerSrc.includes("'/en/'"),
);
check(
  'footer accepts a lang prop',
  /lang\?: Lang/.test(footerSrc) && footerSrc.includes("lang = 'ru'"),
);
check(
  'footer links pricing and the scenarios page',
  footerSrc.includes("href: '/pricing'") && footerSrc.includes("href: '/cases'"),
);
// Agentic AI с 2026-11-07 живёт в полосе «Отрасли» меню, а не в подвале:
// подвал больше не единственный общий вход к кампанийному лендингу.
check(
  'footer no longer links the agentic landing',
  !footerSrc.includes("href: '/ai-agents/clinics-hotels'") &&
    !footerSrc.includes("label: 'Agentic AI'"),
);
// 2026-11-10: подвал — зеркало шапки, три колонки одного веса:
// Маркетплейс · Решения · Компания. Из «Решений» ушло деление по размеру
// бизнеса, а отдельной колонки «Платформа» и услуг студии больше нет.
check(
  'footer columns are marketplace, solutions and company',
  ['Маркетплейс', 'Решения', 'Компания'].every((title) => footerSrc.includes(`title: '${title}'`)) &&
    ['Marketplace', 'Solutions', 'Company'].every((title) =>
      footerSrc.includes(`title: '${title}'`),
    ) &&
    !footerSrc.includes("title: 'Платформа'") &&
    !footerSrc.includes("title: 'Platform'"),
);
check('footer grid has three equal columns on desktop', footerSrc.includes('lg:grid-cols-3'));
/** Текст одной колонки: от её title до title следующей колонки. */
const footerColumn = (title: string) => {
  const start = footerSrc.indexOf(`title: '${title}'`);
  if (start === -1) return '';
  const next = footerSrc.indexOf("title: '", start + 1);
  return footerSrc.slice(start, next === -1 ? undefined : next);
};
// «Тарифы» живут в «Маркетплейсе» рядом с каталогом и Agent OS, а «Сценарии» —
// в «Компании». Проверяем именно колонку, а не наличие href в файле, иначе
// переезд можно откатить незаметно.
check(
  'footer puts pricing in the marketplace column',
  footerColumn('Маркетплейс').includes("href: '/pricing'") &&
    footerColumn('Marketplace').includes("href: '/en/pricing'"),
);
check(
  'footer marketplace column is catalog, Agent OS and pricing',
  ['/agents', '/agent-os', '/pricing'].every((href) =>
    footerColumn('Маркетплейс').includes(`href: '${href}'`),
  ) &&
    ['/en/agents', '/en/agent-os', '/en/pricing'].every((href) =>
      footerColumn('Marketplace').includes(`href: '${href}'`),
    ),
);
// Продуктовые лендинги (консьерж, AI-поиск, AI Audience, голос) остаются
// живыми и индексируемыми, но в подвале их больше нет: колонка продаёт каталог,
// Agent OS и тарифы, а не инвентаризацию продуктов.
check(
  'footer marketplace column drops the old product landings',
  ['/concierge', '/ai-search', '/ai-audience', '/voice'].every(
    (href) => !footerColumn('Маркетплейс').includes(`href: '${href}'`),
  ) &&
    ['/en/concierge', '/en/ai-search', '/en/ai-audience', '/en/voice'].every(
      (href) => !footerColumn('Marketplace').includes(`href: '${href}'`),
    ),
);
check(
  'footer puts scenarios in the company column',
  footerColumn('Компания').includes("href: '/cases'") &&
    footerColumn('Company').includes("href: '/en/cases'"),
);
// Публичная документация — общий вход для клиентов и разработчиков, поэтому
// стоит в «Компании» на обоих языках. Английской версии документов пока нет:
// EN-подпись ведёт на русскую /docs — та же оговорка, что у отраслевых лендингов.
check(
  'footer puts public docs in the company column',
  footerColumn('Компания').includes("href: '/docs'") &&
    footerColumn('Company').includes("href: '/docs'"),
);
// Agent store — SMB-продукт: в шапке без бейджа (магазин открыт), в подвале —
// обычная ссылка в «Маркетплейсе» (подвал статусы не печатает).
check(
  'menu links the agent store without a status badge',
  navRu[0].href === '/agents' && navEn[0].href === '/en/agents',
);
check(
  'footer puts Marketplace in the marketplace column',
  footerColumn('Маркетплейс').includes("href: '/agents'") &&
    footerColumn('Marketplace').includes("href: '/en/agents'"),
);
// Юридические документы вынесены в нижнюю панель: отдельной колонки «Ресурсы»
// больше нет, но ссылки обязаны остаться.
check(
  'footer legal links live in the bottom bar',
  footerSrc.includes('privacyHref') &&
    footerSrc.includes('termsHref') &&
    !footerSrc.includes("title: 'Ресурсы'") &&
    !footerSrc.includes("title: 'Resources'"),
);
check(
  'footer links the marketplace, industry and company pages',
  [
    '/agents',
    '/agent-os',
    '/pricing',
    '/for-dental',
    '/for-hotels',
    '/for-legal',
    '/about',
    '/cases',
    '/blog',
    '/partners',
    '/contact',
  ].every((href) => footerSrc.includes(`href: '${href}'`)),
);
// Подвал больше не продаёт услуги студии и не делит клиентов по размеру
// бизнеса: размерные хабы, A.R.G.U.S., «Разработка агентов», Голосовой AI,
// Корпоративная ОС (Enterprise OS), Custom Architecture, Омниканальный ИИ и
// продуктовые лендинги сняты (2026-11-10).
const FOOTER_LEGACY = [
  '/for-small-business',
  '/en/for-small-business',
  '/for-mid-market',
  '/en/for-mid-market',
  '/for-enterprise',
  '/en/for-enterprise',
  '/enterprise-os',
  '/en/enterprise-os',
  '/enterprise',
  '/en/enterprise',
  '/enterprise/argus',
  '/en/enterprise/argus',
  '/ai-agents',
  '/en/ai-agents',
  '/concierge',
  '/en/concierge',
  '/ai-search',
  '/en/ai-search',
  '/ai-audience',
  '/en/ai-audience',
  '/voice',
  '/en/voice',
  '/omnichannel-ai',
  '/en/omnichannel-ai',
  '/revenue-engine',
  '/en/revenue-engine',
];
check(
  'footer drops the legacy studio and business-size links',
  FOOTER_LEGACY.every((href) => !footerSrc.includes(`href: '${href}'`)) &&
    LEGACY_LABELS.every((label) => !footerSrc.includes(`label: '${label}'`)) &&
    !footerSrc.includes("label: 'A.R.G.U.S.'"),
  FOOTER_LEGACY.filter((href) => footerSrc.includes(`href: '${href}'`)).join(' '),
);
// Контракт «ссылка в подвале открывает страницу»: иначе подвал снова начнёт
// вести на удалённый раздел, а клиент получит 404 из футера.
const footerHrefs = [...new Set([...footerSrc.matchAll(/href: '([^']+)'/g)].map((m) => m[1]))];
const brokenFooterLinks = footerHrefs.filter((href) => !exists(pageFileFor(href)));
check(
  'every footer link opens a page',
  footerHrefs.length > 0 && brokenFooterLinks.length === 0,
  brokenFooterLinks.join(' '),
);
// Снятая заглушка не должна вернуться в подвал: продукт теперь Agent OS, и
// ссылка на /mid-market/agentic-system уводила бы через 301 на соседнюю строку.
check(
  'footer no longer links the retired Agentic System placeholder',
  !footerSrc.includes("'/mid-market/agentic-system'") &&
    !footerSrc.includes("'/en/mid-market/agentic-system'"),
);
check(
  'footer keeps EN twins of the marketplace and company links',
  ['/en/agents', '/en/agent-os', '/en/pricing', '/en/about', '/en/cases', '/en/blog', '/en/partners', '/en/contact'].every(
    (href) => footerSrc.includes(`href: '${href}'`),
  ),
);
// AI Audience больше не выводится в подвале: шапка и подвал продают
// Маркетплейс, а продуктовые лендинги остаются живыми по прямым ссылкам.
check(
  'footer drops AI Audience from the navigation',
  (footerColumn('Маркетплейс').match(/href: '\/ai-audience'/g) ?? []).length === 0 &&
    (footerColumn('Marketplace').match(/href: '\/en\/ai-audience'/g) ?? []).length === 0,
);
// Подгрупп в подвале больше нет: «Отрасли» и «Ресурсы» стали полноценными
// колонками, поэтому механизм вложенных блоков из компонента удалён, а ссылки
// печатаются одним плоским списком.
check(
  'footer columns are flat, without nested blocks',
  !footerSrc.includes('subgroup') &&
    !footerSrc.includes('linkBlocks') &&
    footerSrc.includes('column.links.map'),
);
// Контракт нового подвала: статус-ссылка на healthcheck, обязательные
// юридические страницы, RU/EN-переключатель и брендовые иконки соцсетей.
check(
  'footer status links to the healthcheck',
  footerSrc.includes("publicPath('/api/health')") && footerSrc.includes('bg-agentos-up'),
);
check(
  'footer keeps legal pages',
  footerSrc.includes("'/privacy'") &&
    footerSrc.includes("'/terms'") &&
    footerSrc.includes('privacyHref') &&
    footerSrc.includes('termsHref'),
);
check(
  'footer renders RU/EN switch and social icons',
  footerSrc.includes('FooterLocaleSwitch') &&
    footerSrc.includes('TelegramIcon') &&
    footerSrc.includes('WhatsAppIcon') &&
    footerSrc.includes('EmailIcon'),
);
// Колонки — семантический nav + аккордеон на details: ссылки остаются в SSR,
// а на десктопе раскрыты всегда (дублирующего DOM нет).
check(
  'footer columns are semantic and SSR-friendly',
  footerSrc.includes('<nav') && footerSrc.includes('<details') && footerSrc.includes('<ul'),
);
// Старый «мягкий градиент» нарушал docs/ui/RULES.md §2 (glow в UI запрещён).
check('footer has no gradient glow', !footerSrc.includes('radial-gradient'));
check('design footer links to the site home', read('components/design/design-footer.tsx').includes('href="/"'));

/* ------------------- консалтинг: подвал и сегментные хабы ----------------- */

// Пивот 2026-11-05 жил в подвале двумя ссылками на размерные хабы. 2026-11-10
// подвал зеркалит шапку: в нём только три отраслевых лендинга, поэтому
// консалтинговых хабов и «ИИ-консалтинга» здесь больше нет. Сами хабы остаются
// живыми и индексируемыми — их контент по-прежнему проверяется ниже.
check(
  'footer drops both consulting hubs',
  !footerColumn('Решения').includes('/for-mid-market') &&
    !footerColumn('Решения').includes('/for-enterprise') &&
    !footerColumn('Solutions').includes('/for-mid-market') &&
    !footerColumn('Solutions').includes('/for-enterprise') &&
    !footerSrc.includes("label: 'ИИ-консалтинг'"),
);
const midRu = segmentCopy('mid-market', 'ru');
const midEn = segmentCopy('mid-market', 'en');
const entRu = segmentCopy('enterprise', 'ru');
const entEn = segmentCopy('enterprise', 'en');
check(
  'mid-market hub sells AI consulting and names the three services',
  midRu.meta.title.includes('ИИ-консалтинг') &&
    midRu.meta.title.includes('AX') &&
    midRu.meta.title.includes('CRO') &&
    midEn.title.includes('AI consulting') &&
    ['AX-внедрение', 'CRO-оптимизация', 'Agent OS'].every((service) =>
      midRu.products.items.some((item) => item.title === service),
    ) &&
    ['AX implementation', 'CRO optimisation', 'Agent OS'].every((service) =>
      midEn.products.items.some((item) => item.title === service),
    ),
);
check(
  'enterprise hub sells AI consulting and names strategy and AX implementation',
  entRu.meta.title.includes('ИИ-консалтинг') &&
    entEn.title.includes('AI consulting') &&
    ['ИИ-стратегия', 'AX-внедрение'].every((service) =>
      entRu.products.items.some((item) => item.title === service),
    ) &&
    ['AI strategy', 'AX implementation'].every((service) =>
      entEn.products.items.some((item) => item.title === service),
    ),
);
// Карточки услуг ведут на форму заявки, продукты — на свои лендинги. Мёртвых
// href на хабах быть не должно: это тот же контракт, что и у меню.
const hubItems = [midRu, midEn, entRu, entEn].flatMap((hub) => hub.products.items);
check(
  'every hub card opens a real page',
  hubItems.every((item) => exists(pageFileFor(item.href))),
  hubItems.filter((item) => !exists(pageFileFor(item.href))).map((item) => item.href).join(' '),
);
// Правило UI §1: подпись действия — не больше двух слов.
check(
  'every hub CTA is at most two words',
  [midRu, midEn, entRu, entEn].every((hub) =>
    [...hub.products.items, hub.finalCta].every((item) => item.cta.split(/\s+/).length <= 2),
  ),
  hubItems
    .filter((item) => item.cta.split(/\s+/).length > 2)
    .map((item) => item.cta)
    .join(' '),
);
// Две услуги консалтинга ведут на одну форму заявки (/contact), поэтому
// key=href давал бы дубли ключей в React-сетке. Ключ — название, и названия
// внутри хаба обязаны быть уникальными.
check(
  'hub card titles are unique',
  [midRu, midEn, entRu, entEn].every(
    (hub) => new Set(hub.products.items.map((item) => item.title)).size === hub.products.items.length,
  ),
);
check(
  'hub grid keys cards by title, not by href',
  read('components/segment-hub/segment-hub.tsx').includes('key={item.title}'),
);

/* ------------------------- тарифы: Agent OS ------------------------------- */

// /pricing больше не продаёт студийную лестницу: основной продукт — Agent OS
// $29/мес. Страницы тонкие, общий контент — components/pricing/agent-os-pricing.
const ruPricing = read('app/pricing/page.tsx');
const enPricing = read('app/en/pricing/page.tsx');
const pricingContent = read('components/pricing/agent-os-pricing.tsx');
check(
  'pricing pages render the shared Agent OS pricing',
  ruPricing.includes('<AgentOsPricing lang="ru" />') &&
    enPricing.includes('<AgentOsPricing lang="en" />'),
);
check(
  'pricing keeps the OS price and credit pool',
  pricingContent.includes('$29') && pricingContent.includes('1000'),
);
check(
  'pricing keeps a catalog CTA',
  pricingContent.includes("catalogHref: '/agents'") &&
    pricingContent.includes("catalogHref: '/en/agents'"),
);
check(
  'pricing drops the high-ticket studio ladder',
  !ruPricing.includes('OFFER_LADDER') &&
    !enPricing.includes('OFFER_LADDER') &&
    !/\$5,000|\$100,000/.test(ruPricing) &&
    !/\$5,000|\$100,000/.test(enPricing),
);
check(
  'pricing title sells Agent OS',
  ruPricing.includes('Agent OS') && enPricing.includes('Agent OS'),
);
check(
  'pricing keeps the invoice/contact block',
  pricingContent.includes('Нужно внедрение под ключ?') &&
    pricingContent.includes('Need a turnkey implementation?'),
);

/* ------------------- главная: маркетплейс, а не студия ------------------- */

const homeSrc = read('app/page.tsx');
check(
  'home sells the agent marketplace, not the studio services',
  homeSrc.includes('Наймите команду AI-агентов') &&
    homeSrc.includes('<AgentSearch lang="ru" />') &&
    homeSrc.includes('<FeaturedAgents') &&
    !homeSrc.includes('AuditWidget') &&
    !homeSrc.includes('Что берём на себя') &&
    !homeSrc.includes('Что берем на себя') &&
    !homeSrc.includes('Один сценарий') &&
    !homeSrc.includes('/demo/dental-house/'),
);

/* --------------------------- SEO: titles и заглушки ------------------------ */

check(
  'web title has no manual brand suffix',
  !read('app/web/page.tsx').includes("| mono'"),
);
check(
  'demo title has no manual brand suffix',
  !read('app/demo/page.tsx').includes("| mono'"),
);
check('about has its own metadata', read('app/about/page.tsx').includes('buildMetadata'));
check('developer has its own metadata', read('app/developer/page.tsx').includes('buildMetadata'));

/* ------------------------- одна шапка на всех страницах ------------------- */

const PUBLIC_PAGES = [
  'app/agent-os/page.tsx',
  'app/en/agent-os/page.tsx',
  // /enterprise — RU-версия high-ticket лендинга: раньше у него была своя
  // изолированная шапка без бургера и переключателя языка. Теперь это общий
  // SiteHeader, как у /agent-os, и контракт сторожит тот же список.
  'app/enterprise/page.tsx',
  // EN-двойник /enterprise: та же страница под /en/enterprise.
  'app/en/enterprise/page.tsx',
  'app/page.tsx',
  'app/about/page.tsx',
  'app/audit/page.tsx',
  'app/blog/page.tsx',
  'app/blog/[slug]/page.tsx',
  // /cases — витрина живых демо и продуктовых сценариев.
  'app/cases/page.tsx',
  // /brand удалён: страница айдентики снята вместе с пунктом меню, URL → /.
  // Лендинг продукта: своя шапка нужна так же, как главной студии.
  'app/concierge/page.tsx',
  'app/contact/page.tsx',
  'app/demo/page.tsx',
  'app/demo/[niche]/page.tsx',
  'app/developer/page.tsx',
  // /mono (E-commerce) удалён: URL → / (см. lib/agents-redirects.mjs).
  'app/not-found.tsx',
  'app/pricing/page.tsx',
  'app/privacy/page.tsx',
  // /product больше не самостоятельный лендинг: это 301/meta-refresh заглушка
  // на /for-small-business/, общей шапки у неё нет намеренно — как у /robots ниже.
  // 'app/product/page.tsx',
  // /for-small-business — единый хаб решений (RU): рендерит общую шапку, как /agent-os.
  'app/for-small-business/page.tsx',
  // /robots — внутренний редирект в /admin/agents, а не публичная страница:
  // общей шапки у него нет намеренно.
  // 'app/robots/page.tsx',
  'app/voice/page.tsx',
  'app/web/page.tsx',
  // AI Audience — полноценный продуктовый лендинг с общей шапкой и подвалом.
  'app/ai-audience/page.tsx',
  // Заглушки «В разработке»: шапка и подвал у них те же, что у остальных
  // публичных страниц (components/in-development.tsx — только контент).
  // /ai-search — AI-поиск (AEO): настоящий индексируемый лендинг, а не заглушка,
  // но общий хром у него тот же, поэтому файл остаётся в контракте.
  'app/ai-search/page.tsx',
  // Сегментные хабы (2026-11-05): каждый рендерит общую шапку и подвал.
  'app/for-mid-market/page.tsx',
  'app/for-enterprise/page.tsx',
  // /mid-market/agentic-system снят 2026-11-03: продукт стал Agent OS, а адрес —
  // meta-refresh заглушкой на /agent-os (как /product и /system), поэтому общей
  // шапки у него нет намеренно. Наличие заглушки сторожит блок выше.
  'app/omnichannel-ai/page.tsx',
  'app/revenue-engine/page.tsx',
  'app/enterprise/argus/page.tsx',
  // /enterprise-os — лендинг крупного сегмента (мульти-агентные сети, HITL и
  // безопасность, выделенный SLA). Рендерит общую шапку и подвал, как /agent-os.
  'app/enterprise-os/page.tsx',
  'components/auth/auth-screen.tsx',
  'components/design/design-shell.tsx',
  // У /en нет общего layout, поэтому шапку рендерит сама страница-заглушка.
  'app/en/under-construction/page.tsx',
  // Английские страницы: у /en тоже нет общего layout, шапку и подвал рендерит
  // каждая страница сама (как и на русской главной). Их наличие и метаданные
  // сторожит отдельный tests/en-pages.test.mts.
  'app/en/page.tsx',
  'app/en/about/page.tsx',
  'app/en/cases/page.tsx',
  'app/en/concierge/page.tsx',
  'app/en/contact/page.tsx',
  'app/en/pricing/page.tsx',
  'app/en/voice/page.tsx',
  'app/en/privacy/page.tsx',
  'app/en/web/page.tsx',
  // EN-двойник AI Audience: у /en нет общего layout, поэтому страница сама
  // рендерит общую шапку и подвал.
  'app/en/ai-audience/page.tsx',
  // EN-двойники заглушек «В разработке»: у /en нет общего layout, поэтому
  // каждая страница рендерит шапку и подвал сама.
  'app/en/ai-search/page.tsx',
  'app/en/for-mid-market/page.tsx',
  'app/en/for-enterprise/page.tsx',
  // EN-двойник снятой заглушки — тоже meta-refresh на /en/agent-os и без общей
  // шапки; его контракт сторожит блок «заглушки „В разработке“» выше.
  'app/en/omnichannel-ai/page.tsx',
  'app/en/revenue-engine/page.tsx',
  'app/en/enterprise/argus/page.tsx',
  // EN-двойник Enterprise OS: у /en нет общего layout, шапку рендерит страница.
  'app/en/enterprise-os/page.tsx',
  // Грузинским страницам шапку даёт layout, а не каждая страница.
  'app/ka/layout.tsx',
];
// Страницы блога не рендерят шапку сами, а отдают контент своему shell-компоненту
// (BlogIndex/BlogArticle), который и вставляет SiteHeader. Проверяем цепочку,
// а не только верхний файл: иначе контракт «есть страница — есть шапка» ложно
// краснел на страницах с общим layout-компонентом.
const PAGE_SHELLS: Record<string, string> = {
  'app/blog/page.tsx': 'components/blog/blog-index.tsx',
  'app/blog/[slug]/page.tsx': 'components/blog/blog-article.tsx',
};
const rendersSharedHeader = (file: string) => {
  if (!exists(file)) return true; // отсутствие сторожит tests/en-pages.test.mts
  if (read(file).includes('SiteHeader')) return true;
  const shell = PAGE_SHELLS[file];
  return Boolean(shell && exists(shell) && read(shell).includes('SiteHeader'));
};
// Файлов, которых ещё нет на диске (страницы пишутся параллельно), не валим:
// их существование сторожит tests/en-pages.test.mts, а здесь важен контракт
// «есть страница — есть общая шапка».
const missingPublicPages = PUBLIC_PAGES.filter((file) => !exists(file));
const withoutHeader = PUBLIC_PAGES.filter((file) => !rendersSharedHeader(file));
check('every public page renders the shared header', withoutHeader.length === 0, withoutHeader.join(' '));
check(
  'no EN page disappears from the header contract',
  missingPublicPages.every((file) => file.startsWith('app/en/')),
  missingPublicPages.join(' '),
);
// /enterprise больше не несёт собственный header: меню, язык и тема живут в
// одной шапке сайта. Возврат локального EnterpriseHeader снова спрятал бы
// бургер с enterprise-лендинга, поэтому это сторожится отдельно.
check(
  'enterprise page has no isolated header',
  read('app/enterprise/page.tsx').includes('SiteHeader') &&
    read('app/en/enterprise/page.tsx').includes('SiteHeader') &&
    !read('components/enterprise/ui.tsx').includes('EnterpriseHeader'),
);

const OLD_HEADERS = [
  'components/navigation/unified-header.tsx',
  'components/agents/agents-header.tsx',
  'components/design/design-header.tsx',
  'components/shop/shop-header.tsx',
];
const lingering = OLD_HEADERS.filter(exists);
check('old header components are deleted', lingering.length === 0, lingering.join(' '));

/* --------------------------- сквозные требования -------------------------- */

const legacyPages = ['app/web/page.tsx', 'app/about/page.tsx', 'app/developer/page.tsx'];
check(
  'legacy pages keep the skip-link target',
  legacyPages.every((file) => read(file).includes('id="main-content"')),
);
check(
  'header is not nested into a padded container',
  !read('app/web/page.tsx').includes('<main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">\n      <SiteHeader') &&
    !read('app/privacy/page.tsx').includes('<main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8"><SiteHeader'),
);
check('tokens define the header colour layer', read('components/ui/tokens.css').includes('--hdr-muted'));
const tokensCss = read('components/ui/tokens.css');
const monoBgValues = [...tokensCss.matchAll(/--mono-bg:\s*([^;]+);/g)].map((m) => m[1].trim());
check(
  'tokens keep one base palette for both themes',
  // `--mono-*` — базовый слой (см. комментарий в tokens.css): две базовые
  // палитры (light/dark) плюс две палитры Vercel, но только в скоупе админки.
  // Публичный слой по-прежнему один на обе темы и не растёт.
  monoBgValues.length === 4 &&
    monoBgValues[0] === '#fafafa' &&
    monoBgValues[1] === '#09090b' &&
    monoBgValues[2] === '#fcfcfc' &&
    monoBgValues[3] === '#000000',
  monoBgValues.join(' '),
);
check(
  'agentos tokens alias the base palette',
  read('components/ui/tokens.css').includes('--agentos-bg: var(--mono-bg)'),
);
check('widget is hidden while the menu is open', read('components/site-menu.tsx').includes("querySelector<HTMLElement>('[data-mono-widget]')"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
