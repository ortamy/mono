// Шапка сайта: единая реализация, логотип → «/», CTA без битых якорей,
// контекстные ссылки разделов существуют на своих страницах.
//
// Эти проверки — стражи от регрессий, которые уже случались:
//  - /developer называл себя «/ web» и получал светлую шапку на тёмной странице;
//  - /demo и /developer вели кнопку на #contact, которого на странице нет;
//  - /stack показывал якоря агентов (#chatbot, #work…), которых там нет;
//  - логотип в портфолио вёл на /design, а не на главную с консьержем.
import { existsSync, readFileSync } from 'node:fs';
import { sectionMeta, normalizePath, SECTION_ROUTES } from '../lib/sections.ts';
import { ctaFor, CTA_ANCHORS, navGroups, sectionLinks, topLinks } from '../lib/header-nav.ts';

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
check(
  'every registry prefix is a real path',
  SECTION_ROUTES.every(([prefix]) => prefix.startsWith('/') && !prefix.endsWith('/')),
);

/* ---------------------------------- меню --------------------------------- */

const ru = navGroups('ru');
const en = navGroups('en');
check('menu has three groups', ru.length === 3, String(ru.length));
// 12 = 4+4+4. После разделения бренда и продукта в меню добавились «Консьерж»
// (/concierge) и «Услуги» (/agents), а /product остался в группе «Студия».
check('menu covers 12 sections', ru.flatMap((g) => g.links).length === 12);
check('menu links the product site', ru.flatMap((g) => g.links).some((l) => l.label === 'Консьерж' && l.href === '/concierge'));
check('menu links services', ru.flatMap((g) => g.links).some((l) => l.label === 'Услуги' && l.href === '/agents'));
check('every menu href is a site path', ru.every((g) => g.links.every((l) => l.href.startsWith('/'))));
check('en menu has the same links', en.flatMap((g) => g.links).map((l) => l.href).join() === ru.flatMap((g) => g.links).map((l) => l.href).join());
check('inline slot is capped at 4 links', topLinks('ru').length === 4);

/* -------------------------------- CTA-ссылки ------------------------------ */

check('CTA on inner pages goes to /contact', ctaFor('/blog', 'ru').href === '/contact');
check('CTA on /demo goes to /contact', ctaFor('/demo', 'ru').href === '/contact');
check('CTA on /developer goes to /contact', ctaFor('/developer', 'ru').href === '/contact');
check('CTA on agents scrolls to its own form', ctaFor('/agents/', 'ru').href === '#contact');
check('CTA on an agents case goes to /contact', ctaFor('/agents/work/support-furniture/', 'ru').href === '/contact');
check('CTA on /web scrolls to its own form', ctaFor('/web', 'ru').href === '#contact');
check('CTA on /audit scrolls to its own form', ctaFor('/audit', 'ru').href === '#audit-form');
check('CTA on /contact scrolls to its own form', ctaFor('/contact', 'ru').href === '#contact-form');
check('CTA on /voice scrolls to its own form', ctaFor('/voice', 'ru').href === '#voice-form');
// Продуктовый лендинг продаёт подписку, а не заявку студии: его CTA — тот же
// вход, что и hero-кнопка «Попробовать бесплатно».
check('CTA on /concierge starts the free trial', ctaFor('/concierge', 'ru').href === '/register');
check('CTA label on /concierge is the product one', ctaFor('/concierge/', 'ru').label === 'Попробовать бесплатно');
check('CTA label is the same everywhere in ru', ['/', '/web', '/agents/', '/blog/', '/audit/', '/contact', '/demo', '/developer'].every((path) => ctaFor(path, 'ru').label === 'Обсудить проект'));
check('en CTA is external (no EN contact page)', ctaFor('/en/agents/', 'en').external === true);
check('ka CTA stays in the locale', ctaFor('/ka/agents/', 'ka').href === '/ka/contact');

/** Якорь формы должен реально существовать на своей странице. */
const CTA_HOSTS: Record<string, string[]> = {
  '/contact': ['app/contact/page.tsx'],
  '/agents': ['app/agents/page.tsx'],
  '/design': ['app/design/page.tsx'],
  '/audit': ['app/audit/page.tsx'],
  '/web': ['components/web/web-form.tsx'],
  '/voice': ['app/voice/page.tsx'],
};
for (const [path, files] of Object.entries(CTA_HOSTS)) {
  const id = CTA_ANCHORS[path].slice(1);
  check(
    `CTA anchor of ${path} exists (id="${id}")`,
    files.some((file) => read(file).includes(`id="${id}"`)),
  );
}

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
    sectionLinks('/stack', 'ru').length === 4,
);

/* --------------------------- логотип всегда «/» --------------------------- */

const headerSrc = read('components/site-header.tsx');
check('header logo links to the home page', /<Link\s+href="\/"/.test(headerSrc));
check(
  'logo href does not depend on the section',
  !headerSrc.includes('agentsHomePath') && !headerSrc.includes('href={logoHref}'),
);
check('menu logo links to the home page', read('components/site-menu.tsx').includes('href="/"'));
check('footer logo links to the home page', read('components/site-footer.tsx').includes('href="/"'));
check('design footer links to the site home', read('components/design/design-footer.tsx').includes('href="/"'));

/* ------------------------- одна шапка на всех страницах ------------------- */

const PUBLIC_PAGES = [
  'app/page.tsx',
  'app/about/page.tsx',
  'app/audit/page.tsx',
  'app/blog/page.tsx',
  'app/blog/[slug]/page.tsx',
  'app/brand/page.tsx',
  // Лендинг продукта: своя шапка нужна так же, как главной студии.
  'app/concierge/page.tsx',
  'app/contact/page.tsx',
  'app/demo/page.tsx',
  'app/demo/[niche]/page.tsx',
  'app/developer/page.tsx',
  'app/mono/page.tsx',
  'app/not-found.tsx',
  'app/pricing/page.tsx',
  'app/privacy/page.tsx',
  'app/product/page.tsx',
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
  // Грузинским страницам шапку даёт layout, а не каждая страница.
  'app/ka/layout.tsx',
];
const withoutHeader = PUBLIC_PAGES.filter((file) => !read(file).includes('SiteHeader'));
check('every public page renders the shared header', withoutHeader.length === 0, withoutHeader.join(' '));

const OLD_HEADERS = [
  'components/navigation/unified-header.tsx',
  'components/agents/agents-header.tsx',
  'components/design/design-header.tsx',
  'components/shop/shop-header.tsx',
];
const lingering = OLD_HEADERS.filter(exists);
check('old header components are deleted', lingering.length === 0, lingering.join(' '));

/* --------------------------- сквозные требования -------------------------- */

const legacyPages = ['app/web/page.tsx', 'app/about/page.tsx', 'app/brand/page.tsx', 'app/developer/page.tsx'];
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
