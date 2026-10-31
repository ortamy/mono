// Шапка сайта: единая реализация, логотип → «/», CTA без битых якорей,
// контекстные ссылки разделов существуют на своих страницах.
//
// Эти проверки — стражи от регрессий, которые уже случались:
//  - /developer называл себя «/ web» и получал светлую шапку на тёмной странице;
//  - /demo и /developer вели кнопку на #contact, которого на странице нет;
//  - /stack показывал якоря агентов (#chatbot, #work…), которых там нет;
//  - логотип в портфолио вёл на /design, а не на главную с консьержем.
import { existsSync, readFileSync } from 'node:fs';
import { OFFER_LADDER } from '../data/offers.ts';
import { sectionMeta, normalizePath, SECTION_ROUTES } from '../lib/sections.ts';
import { ctaFor, navGroups, sectionLinks, topLinks } from '../lib/header-nav.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

/* --------------------------- справочник разделов -------------------------- */

check('home has no section suffix', sectionMeta('/').label === null);
check('home is light', sectionMeta('/').tone === 'light');
check(
  'agent os follows the site theme',
  sectionMeta('/agent-os').tone === 'light' && sectionMeta('/en/agent-os').tone === 'light',
);
check('trailing slash is ignored', normalizePath('/agents/') === '/agents');
check('nested route inherits section', sectionMeta('/agents/work/support-furniture/').label === 'agents');
check('en agents is the same section', sectionMeta('/en/agents/').label === 'agents');
check('ka pages are labelled ka', sectionMeta('/ka/agents/').label === 'ka');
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
  ['/en/agents', 'agents', 'auto'],
];
for (const [path, label, tone] of EN_SECTIONS) {
  const meta = sectionMeta(path);
  check(`en section ${path} → ${label}/${tone}`, meta.label === label && meta.tone === tone, `${meta.label}/${meta.tone}`);
}
check(
  'en nested page inherits its own EN section',
  sectionMeta('/en/agents/work/support-furniture/').label === 'agents',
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

const ru = navGroups('ru');
const en = navGroups('en');
check('menu has four groups', ru.length === 4, String(ru.length));
// 21 = 3+5+5+8. 2026-11-01: меню собрано как подвал (components/site-footer.tsx):
// «Решения» — три уровня офферной лестницы (data/offers.ts), «Продукты» —
// инструменты, «Отрасли» — вертикали, «Компания» — ресурсы и документы плюс
// блок «Работы» (/design, /web и /audit живут только в этом меню).
check('menu covers 21 sections', ru.flatMap((g) => g.links).length === 21);
// Размер бизнеса — это уровни офферной лестницы, а не выдумка меню: SMB ведёт
// на /solutions (хаб), Mid-Market — на /agent-os, Enterprise — на /enterprise.
// /system в меню не возвращаем: это редирект-заглушка, а не лендинг.
check(
  'product column leads with the size ladder',
  ['/solutions', '/agent-os', '/enterprise'].every((href, i) => ru[0].links[i]?.href === href),
  ru[0].links.slice(0, 3).map((l) => l.href).join(' '),
);
check(
  'size rows are labelled and badged',
  ru[0].links[0]?.label === 'Малый бизнес' &&
    ru[0].links[0]?.badge === 'SMB' &&
    ru[0].links[1]?.label === 'Средний бизнес' &&
    ru[0].links[1]?.badge === 'MID' &&
    ru[0].links[2]?.label === 'Крупный бизнес' &&
    ru[0].links[2]?.badge === 'ENT',
);
check(
  'menu links the Agent OS flagship as the mid-market tier',
  ru[0].links.some((l) => l.label === 'Средний бизнес' && l.href === '/agent-os' && l.featured) &&
    ru[0].links.findIndex((l) => l.href === '/agent-os') + 1 ===
      ru[0].links.findIndex((l) => l.href === '/enterprise'),
);
check('menu links the product site', ru.flatMap((g) => g.links).some((l) => l.label === 'Консьерж' && l.href === '/concierge'));
check('menu links agents (renamed from services)', ru.flatMap((g) => g.links).some((l) => l.label === 'Агенты' && l.href === '/agents'));
check('menu links the agentic landing', ru.flatMap((g) => g.links).some((l) => l.label === 'Agentic AI' && l.href === '/agentic'));
// /solutions — единый хаб решений (бывший /product и /system). В меню он вход
// «Малый бизнес»: так называется SMB-уровень офферной лестницы.
check(
  'menu links the solutions hub as the SMB entry',
  ru.flatMap((g) => g.links).some((l) => l.label === 'Малый бизнес' && l.href === '/solutions'),
);
check('menu links the voice AI page', ru.flatMap((g) => g.links).some((l) => l.label === 'Голосовой AI' && l.href === '/voice'));
check('menu links pricing', ru.flatMap((g) => g.links).some((l) => l.label === 'Цены' && l.href === '/pricing'));
check('menu links cases', ru.flatMap((g) => g.links).some((l) => l.label === 'Кейсы' && l.href === '/cases'));
check('menu links design (renamed from portfolio)', ru.flatMap((g) => g.links).some((l) => l.label === 'Дизайн' && l.href === '/design'));
check('menu links AI development (renamed from web)', ru.flatMap((g) => g.links).some((l) => l.label === 'AI Development' && l.href === '/web'));
check('menu keeps blog in the company column', ru[3].links.some((l) => l.label === 'Блог' && l.href === '/blog'));
check(
  'menu has no removed directions',
  !ru.flatMap((g) => g.links).some((l) => ['/mono', '/brand', '/stack', '/e-commerce'].includes(l.href)),
);
check('every menu href is a site path', ru.every((g) => g.links.every((l) => l.href.startsWith('/'))));
check('inline slot shows seven commercial links', topLinks('ru').length === 7);
check(
  'inline slot includes the agentic landing',
  topLinks('ru').some((l) => l.href === '/agentic'),
);
check(
  'inline slot includes pricing and cases',
  topLinks('ru').some((l) => l.href === '/pricing') && topLinks('ru').some((l) => l.href === '/cases'),
);

/* ------------------------- английское меню и CTA -------------------------- */

const enLinks = en.flatMap((g) => g.links);
check('en menu has four groups', en.length === 4, String(en.length));
// 19 = 3+5+5+6: EN-зеркало подвала. «Industries» — две английские статьи и три
// общие демо-страницы (единственное исключение из правила языка, см. ниже),
// «Company» держит блок Work.
check('en menu covers 19 sections', enLinks.length === 19, String(enLinks.length));
check(
  'EN product column leads with the size ladder',
  ['/en/solutions', '/en/agent-os', '/en/enterprise'].every((href, i) => en[0].links[i]?.href === href),
  en[0].links.slice(0, 3).map((l) => l.href).join(' '),
);
check(
  'EN size rows are labelled and badged',
  en[0].links[0]?.label === 'Small business' &&
    en[0].links[0]?.badge === 'SMB' &&
    en[0].links[1]?.label === 'Mid-market' &&
    en[0].links[1]?.badge === 'MID' &&
    en[0].links[2]?.label === 'Enterprise' &&
    en[0].links[2]?.badge === 'ENT',
);
check(
  'EN menu links the Agent OS flagship as the mid-market tier',
  enLinks.some((l) => l.label === 'Mid-market' && l.href === '/en/agent-os' && l.featured) &&
    en[0].links.findIndex((l) => l.href === '/en/agent-os') + 1 ===
      en[0].links.findIndex((l) => l.href === '/en/enterprise'),
);
// /enterprise — RU-версия лендинга, английская копия живёт под /en/enterprise,
// поэтому EN-меню ведёт на неё, а не на русский /enterprise.
check(
  'EN menu links the EN enterprise landing under Agent OS',
  enLinks.some((l) => l.label === 'Enterprise' && l.href === '/en/enterprise') &&
    en[0].links.findIndex((l) => l.href === '/en/agent-os') + 1 ===
      en[0].links.findIndex((l) => l.href === '/en/enterprise'),
);
check('EN menu links the voice AI page', enLinks.some((l) => l.label === 'Voice AI' && l.href === '/en/voice'));
check('EN menu links the agentic landing', enLinks.some((l) => l.label === 'Agentic AI' && l.href === '/en/agentic'));
// /en/solutions — EN-хаб решений (пара к /solutions). В меню он вход
// «Small business», то есть SMB-уровень, а не отдельный ярлык «Solutions».
check(
  'EN menu links the solutions hub as the SMB entry',
  enLinks.some((l) => l.label === 'Small business' && l.href === '/en/solutions'),
);
// Главное правило английской шапки: ни одной ссылки на русскую страницу.
// Раньше EN-меню вело на /concierge, /agents, /stack, /design, /product — и
// клиент с запада попадал в русский текст. /agentic и /enterprise — тоже
// пары RU/EN, поэтому EN-меню держит только префикс /en/.
//
// Исключение ровно одно и узкое: /demo/*. Демо-сайты (content/demos) пока
// только русские, английских двойников нет, а подвал уже ведёт на них с
// переведёнными ярлыками — меню повторяет этот набор, иначе колонка
// «Industries» расходится с подвалом. Это allowlist, а не ослабление правила:
// любой другой русский путь по-прежнему падает здесь.
const EN_DEMO_EXCEPTION = /^\/demo\//;
check(
  'every EN menu href is English content (demo pages excepted)',
  enLinks.every((l) => l.href.startsWith('/en/') || EN_DEMO_EXCEPTION.test(l.href)),
  enLinks.map((l) => l.href).join(' '),
);
check(
  'EN menu inline slot is EN too',
  topLinks('en').length === 7 && topLinks('en').every((l) => l.href.startsWith('/en/')),
);
check(
  'EN menu links the EN product pages',
  ['/en/concierge', '/en/agents', '/en/voice', '/en/pricing'].every((href) => enLinks.some((l) => l.href === href)),
);
check(
  'EN menu links the EN studio pages',
  ['/en/about', '/en/contact', '/en/privacy'].every((href) => enLinks.some((l) => l.href === href)),
);
check('EN menu has no Home', !enLinks.some((l) => l.label === 'Home' && l.href === '/en/'));
check('EN menu has Pricing', enLinks.some((l) => l.label === 'Pricing' && l.href === '/en/pricing'));
check(
  'EN menu keeps blog in the company column',
  en[3].links.some((l) => l.label === 'Blog' && l.href === '/en/blog'),
);
check(
  'EN menu points cases at the EN cases page',
  enLinks.some((l) => l.href === '/en/cases'),
);
check('EN menu has no RU-only routes', !enLinks.some((l) => ['/stack', '/design', '/product', '/audit', '/blog', '/concierge', '/agents'].includes(l.href)));
check(
  'EN menu has no removed directions',
  !enLinks.some((l) => ['/en/mono', '/en/brand', '/mono', '/brand'].includes(l.href)),
);

/* ------------------- размер бизнеса = офферная лестница ------------------- */

// Меню не должно разъезжаться с прайсом: ссылка уровня меняется в
// data/offers.ts, а расхождение падает здесь, а не в проде.
check(
  'RU size ladder matches the offer ladder',
  ru[0].links.slice(0, 3).map((l) => l.href).join() === OFFER_LADDER.ru.tiers.map((t) => t.href).join(),
  ru[0].links.slice(0, 3).map((l) => l.href).join(),
);
check(
  'EN size ladder matches the offer ladder',
  en[0].links.slice(0, 3).map((l) => l.href).join() === OFFER_LADDER.en.tiers.map((t) => t.href).join(),
  en[0].links.slice(0, 3).map((l) => l.href).join(),
);
// /system — редирект-заглушка на /solutions/: SMB не должен попадать туда
// кликом из меню, иначе «не знаю, какой продукт мой» лечится редиректом.
check(
  'SMB never points at the /system stub',
  !ru.flatMap((g) => g.links).some((l) => l.href === '/system' || l.href.startsWith('/system/')),
);

/* -------------------------------- CTA-ссылки ------------------------------ */

// Dedicated support account: every inquiry CTA in the header opens Telegram in a
// new tab, while the product landing keeps its free-trial signup.
const SUPPORT_TELEGRAM = 'https://t.me/mono_supporty';
const INQUIRY_PAGES = [
  '/',
  '/blog',
  '/demo',
  '/developer',
  '/agents/',
  '/agents/work/support-furniture/',
  '/web',
  '/audit/',
  '/contact',
  '/voice',
  '/design',
];
for (const path of INQUIRY_PAGES) {
  const cta = ctaFor(path, 'ru');
  check(
    `CTA on ${path} opens Telegram support`,
    cta.href === SUPPORT_TELEGRAM && cta.external === true && cta.label === 'Обсудить проект',
    `${cta.href} external=${cta.external}`,
  );
}
check('CTA on /en/voice opens Telegram support', ctaFor('/en/voice', 'en').href === SUPPORT_TELEGRAM);
check('CTA on /en/voice keeps the project label', ctaFor('/en/voice', 'en').label === 'Discuss project');
check('CTA on /en/agents opens Telegram support', ctaFor('/en/agents/', 'en').href === SUPPORT_TELEGRAM);
check('CTA on the EN home opens Telegram support', ctaFor('/en/', 'en').href === SUPPORT_TELEGRAM);
check(
  'EN CTA opens Telegram in a new tab',
  ['/en/', '/en/agents/', '/en/blog/', '/en/web', '/en/about', '/en/contact', '/en/pricing'].every(
    (path) => ctaFor(path, 'en').external === true,
  ),
);
// Продуктовый лендинг продаёт подписку, а не заявку студии: его CTA — тот же
// вход, что и hero-кнопка «Попробовать бесплатно».
check('CTA on /concierge starts the free trial', ctaFor('/concierge', 'ru').href === '/register');
check('CTA label on /concierge is the product one', ctaFor('/concierge/', 'ru').label === 'Попробовать бесплатно');
check(
  'EN CTA on /en/concierge starts the free trial',
  ctaFor('/en/concierge', 'en').label === 'Start free' && ctaFor('/en/concierge', 'en').href === '/register',
);
check('ka CTA opens Telegram support', ctaFor('/ka/agents/', 'ka').href === SUPPORT_TELEGRAM);

/* ---------------------- якоря разделов существуют ------------------------- */

/**
 * Где искать id у якорей раздела. Файлов может быть несколько: на /agents
 * блок тарифов живёт в отдельном компоненте.
 */
const ANCHOR_HOSTS: Record<string, string[]> = {
  agents: ['app/agents/page.tsx', 'components/agents/agent-packages-section.tsx'],
  design: ['app/design/page.tsx'],
  audit: ['app/audit/page.tsx'],
  concierge: ['app/concierge/page.tsx'],
};
for (const [section, files] of Object.entries(ANCHOR_HOSTS)) {
  const sources = files.map(read).join('\n');
  const links = sectionLinks(`/${section}`, 'ru').filter((l) => l.href.startsWith('#'));
  const missing = links.filter((l) => !sources.includes(`id="${l.href.slice(1)}"`));
  check(
    `anchor links of /${section} exist on the page`,
    links.length > 0 && missing.length === 0,
    missing.map((l) => l.href).join(' '),
  );
}

check(
  '/stack uses real sections, not agents anchors',
  sectionLinks('/stack', 'ru').every((l) => !l.href.startsWith('#')) &&
    sectionLinks('/stack', 'ru').length === 7,
);

/* ------------------------ контекстные ссылки EN-страниц -------------------- */

// /en/concierge — двойник /concierge: те же три якоря, что и на русском
// лендинге, но с английскими подписями. Если бы ветка не распознавала /en/…,
// в шапке оказались бы ссылки меню на чужие разделы.
check(
  'EN concierge keeps its own how/pricing/audit anchors',
  sectionLinks('/en/concierge', 'en').map((l) => l.href).join() === '#how,#pricing,#audit',
  sectionLinks('/en/concierge', 'en').map((l) => l.href).join(),
);
check(
  'EN concierge anchors are labelled in English',
  sectionLinks('/en/concierge', 'en').map((l) => l.label).join() === 'How it works,Pricing,Site audit',
  sectionLinks('/en/concierge', 'en').map((l) => l.label).join(),
);
check(
  'RU concierge stays Russian',
  sectionLinks('/concierge', 'ru').map((l) => l.label).join() === 'Как это работает,Тарифы,Аудит сайта',
  sectionLinks('/concierge', 'ru').map((l) => l.label).join(),
);
// /en/pricing — витрина тарифов без якорей: общий EN-набор ссылок.
check(
  'EN pricing falls back to the EN menu links',
  sectionLinks('/en/pricing', 'en').length === 7 &&
    sectionLinks('/en/pricing', 'en').every((l) => l.href.startsWith('/en/')),
  sectionLinks('/en/pricing', 'en').map((l) => l.href).join(),
);
check(
  'EN agents case anchors live on the EN agents home',
  sectionLinks('/en/agents/work/foo/', 'en').every((l) => l.href.startsWith('/en/agents/')),
  sectionLinks('/en/agents/work/foo/', 'en').map((l) => l.href).join(),
);

/* --------------------- логотип ведёт на главную своего языка --------------- */

const headerSrc = read('components/site-header.tsx');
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
  ['/concierge', 'ru'],
  ['/agents/', 'ru'],
  ['/en/', 'en'],
  ['/en/concierge', 'en'],
  ['/ka/agents/', 'ka'],
];check(
  'every CTA has a short mobile label',
  CTA_SAMPLES.every(([path, lang]) => {
    const { label, shortLabel } = ctaFor(path, lang);
    return shortLabel.length > 0 && shortLabel !== label && [...shortLabel].length <= 9;
  }),
  CTA_SAMPLES.map(([path, lang]) => `${path}:${ctaFor(path, lang).shortLabel}`).join(' '),
);
check(
  'product CTA on mobile keeps the hero promise',
  ctaFor('/concierge', 'ru').shortLabel === 'Начать' &&
    ctaFor('/en/concierge', 'en').shortLabel === 'Start',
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
  'footer links pricing, demo and cases',
  footerSrc.includes("href: '/pricing'") &&
    footerSrc.includes("href: '/demo/'") &&
    footerSrc.includes("href: '/cases'"),
);
check(
  'footer links the agentic landing',
  footerSrc.includes("href: '/agentic'") &&
    footerSrc.includes("href: '/en/agentic'") &&
    footerSrc.includes("label: 'Agentic AI'"),
);
// Контракт нового подвала: статус-ссылка на healthcheck, обязательные
// юридические страницы, RU/EN-переключатель и брендовые иконки соцсетей.
check(
  'footer status links to the healthcheck',
  footerSrc.includes("publicPath('/api/health')") && footerSrc.includes('bg-agentos-up'),
);
check(
  'footer keeps legal pages',
  footerSrc.includes("href: '/privacy'") && footerSrc.includes("href: '/terms'"),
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

/* --------------------------- главная: «Для кого» --------------------------- */

const homeSrc = read('app/page.tsx');
check(
  'home has a use-case block for clinics, hotels and salons',
  homeSrc.includes('Для кого') &&
    homeSrc.includes('/demo/dental-house/') &&
    homeSrc.includes('/demo/hotel/') &&
    homeSrc.includes('/demo/beauty/'),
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
  // на /solutions/, общей шапки у неё нет намеренно — как у /robots ниже.
  // 'app/product/page.tsx',
  // /solutions — единый хаб решений (RU): рендерит общую шапку, как /agent-os.
  'app/solutions/page.tsx',
  // /robots — внутренний редирект в /admin/agents, а не публичная страница:
  // общей шапки у него нет намеренно.
  // 'app/robots/page.tsx',
  'app/voice/page.tsx',
  'app/web/page.tsx',
  'components/auth/auth-screen.tsx',
  'components/docs/DocsBrowser.tsx',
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
check(
  'tokens keep one base palette for both themes',
  // `--mono-*` — намеренно базовый слой (см. комментарий в tokens.css):
  // ровно два определения на палитру — светлая тема и `data-theme="dark"`.
  // Раньше здесь требовалось удалить `--mono-*`, но на них завязаны
  // globals.css и совместимые имена `--agentos-*`/`--hdr-*`.
  (read('components/ui/tokens.css').match(/--mono-bg:/g) ?? []).length === 2,
);
check(
  'agentos tokens alias the base palette',
  read('components/ui/tokens.css').includes('--agentos-bg: var(--mono-bg)'),
);
check('widget is hidden while the menu is open', read('components/site-menu.tsx').includes("querySelector<HTMLElement>('[data-mono-widget]')"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
