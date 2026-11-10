// Agent Marketplace (smoke test): страницы, словарь, навигация, индексация,
// роут листа ожидания и миграция. Тест статический: сеть и Supabase не нужны.
//
// Сторожит решения, которые легко откатить незаметно:
//  - страница открыта для индексации и входит в sitemap парой RU ↔ EN;
//  - «App Store» не вернулся в копию (юридический риск с Apple);
//  - в шапке пункт стоит в SMB-колонке с бейджем «Лист ожидания»;
//  - заявка пишется в отдельную таблицу, а не в landing_leads/newsletter;
//  - подписи кнопок не длиннее двух слов (словарь скрипт check:buttons не видит).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { marketplaceCopy } from '../components/marketplace/copy.ts';
import { positioningRedirects } from '../lib/agents-redirects.mjs';
import { barNav, navGroups } from '../lib/header-nav.ts';
import { sectionMeta } from '../lib/sections.ts';
import { switchLocalePath } from '../lib/locale.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

/**
 * Файлы рантайма, где ещё встречается легаси-домен почты.
 *
 * Гейт существует потому, что адрес живёт не только в JSX: он лежит текстом в
 * JSON юридических страниц, в `llms.txt` и в константе `EMAIL`. Одна замена в
 * подвале оставила бы его в остальных местах — ровно так он и дожил до 2026-11-10.
 * `tests/` и `docs/` намеренно не сканируются: в первом лежит сам этот гейт, во
 * втором — исторические заметки.
 */
function legacyEmailFiles(roots: string[]): string[] {
  const hits: string[] = [];
  const walk = (rel: string): void => {
    const dir = new URL(`../${rel}`, import.meta.url);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        walk(child);
      } else if (/\.(?:ts|tsx|json|txt|md|mdx)$/.test(entry.name)) {
        if (readFileSync(new URL(`../${child}`, import.meta.url), 'utf8').includes('proton.me')) {
          hits.push(child);
        }
      }
    }
  };
  for (const root of roots) if (exists(root)) walk(root);
  return hits;
}

/* ------------------------------- страницы -------------------------------- */

// Полный каталог переехал с главной на собственный маршрут: на главной остаются
// три «топовых» карточки и большой CTA, а сетка с поиском и фильтрами живёт на
// /agents. Обе страницы каталога — настоящие (не редиректы).
check('RU marketplace page is deleted', !exists('app/marketplace/page.tsx'));
check('EN marketplace page is deleted', !exists('app/en/marketplace/page.tsx'));
check('RU catalog page exists', exists('app/agents/page.tsx'));
check('EN catalog page exists', exists('app/en/agents/page.tsx'));
check(
  'RU catalog page renders the catalog',
  exists('app/agents/page.tsx') && read('app/agents/page.tsx').includes('<CatalogBrowser lang="ru" />'),
);
check(
  'EN catalog page renders the catalog',
  exists('app/en/agents/page.tsx') && read('app/en/agents/page.tsx').includes('<CatalogBrowser lang="en" />'),
);
check(
  'home pages no longer render the full catalog',
  !read('app/page.tsx').includes('<CatalogBrowser') && !read('app/en/page.tsx').includes('<CatalogBrowser'),
);
check(
  'home renders the top three agents with the approved catalog CTA label',
  /<FeaturedAgents lang="ru" limit=\{3\} ctaLabel=\{CATALOG_CTA\} initialProducts=\{featured\} \/>/.test(
    read('app/page.tsx'),
  ) &&
    /<FeaturedAgents lang="en" limit=\{3\} ctaLabel=\{CATALOG_CTA\} initialProducts=\{featured\} \/>/.test(
      read('app/en/page.tsx'),
    ),
);
check(
  'home reads the catalog on the server so the shelf is in the raw HTML',
  read('app/page.tsx').includes('await listCatalog()') &&
    read('app/en/page.tsx').includes('await listCatalog()'),
);
check(
  'home keeps the approved catalog CTA wording as a constant',
  read('app/page.tsx').includes("const CATALOG_CTA = 'Смотреть всех агентов'") &&
    read('app/en/page.tsx').includes("const CATALOG_CTA = 'Browse all agents'"),
);

/* -------------------------------- словарь --------------------------------- */

const ru = marketplaceCopy('ru');
const en = marketplaceCopy('en');

check('RU title sells the marketplace', ru.meta.title.includes('Магазин AI-агентов'));
check('EN title sells the marketplace', en.meta.title.includes('AI Agent Marketplace'));
check(
  'copy never claims the App Store brand',
  !/app\s*store/i.test(JSON.stringify(ru)) && !/app\s*store/i.test(JSON.stringify(en)),
);
check(
  'hero keeps the approved positioning',
  ru.hero.title.includes('Магазин AI-агентов') && en.hero.title.includes('AI Agent Marketplace'),
);
check(
  'hero keeps the "don\'t build from scratch" promise',
  ru.hero.titleMuted.includes('Не собирайте с нуля') && en.hero.titleMuted.includes("Don't build from scratch"),
);
check(
  'catalog has exactly three placeholder agents',
  ru.agents.cards.length === 3 && en.agents.cards.length === 3,
  `${ru.agents.cards.length}/${en.agents.cards.length}`,
);
check(
  'hero mock names the three tiers of the live product',
  ru.agents.cards.map((card) => card.name).join() === 'Standard,Mindful,Super Smart' &&
    en.agents.cards.map((card) => card.name).join() === 'Standard,Mindful,Super Smart',
  ru.agents.cards.map((card) => card.name).join(),
);
check(
  'tier rows carry no coming-soon status',
  ru.agents.cards.every((card) => card.status === '') &&
    en.agents.cards.every((card) => card.status === ''),
);
// Кнопки: максимум два слова (docs/ui/RULES.md §1). check-button-labels.mjs
// литералы в словаре не видит, поэтому проверяем здесь.
const words = (label: string) => label.trim().split(/\s+/).length;
for (const [locale, copy] of [
  ['ru', ru],
  ['en', en],
] as const) {
  const labels = [
    copy.hero.primary,
    copy.card.buy,
    copy.card.request,
    copy.request.submit,
    copy.landing.cta,
    copy.checkout.pay,
    copy.checkout.promoApply,
    copy.checkout.copyAddress,
    copy.checkout.refresh,
  ];
  check(
    `${locale} button labels are at most two words`,
    labels.every((label) => words(label) <= 2),
    labels.filter((label) => words(label) > 2).join(' '),
  );
}

/* ------------------------------ компоненты -------------------------------- */

// Магазин продаёт: лист ожидания удалён вместе со smoke-test-этапом, заявка
// переехала в карточку и модалку товара без цены.
check('obsolete waitlist form is deleted', !exists('components/marketplace/waitlist-form.tsx'));
check('obsolete landing page is removed', !exists('components/marketplace/landing.tsx'));
check(
  'request form is a client component that posts to the lead funnel',
  exists('components/marketplace/request-form.tsx') &&
    read('components/marketplace/request-form.tsx').includes("'use client'") &&
    read('components/marketplace/request-form.tsx').includes("fetch('/api/lead/'") &&
    read('components/marketplace/request-form.tsx').includes("source: 'marketplace'"),
);

/* ---------------------------------- API ----------------------------------- */

const routeFile = 'app/api/marketplace/waitlist/route.ts';
const route = exists(routeFile) ? read(routeFile) : '';
check('waitlist route exists', route.length > 0);
check('route validates input with zod', route.includes('z.object') && route.includes('z.email') && route.includes('max(254)'));
check('route is rate limited per IP', route.includes('checkRateLimit') && route.includes('RATE_LIMIT'));
check('route uses the server-side service client', route.includes('serviceClient'));
check('route writes the dedicated marketplace table', route.includes(".from('marketplace_waitlist')"));
check('route is idempotent for repeat emails', route.includes('ignoreDuplicates: true') && route.includes("onConflict: 'email'"));
check('route fails closed without Supabase', route.includes('status: 503'));
check(
  'route does not write the sales funnel or newsletter tables',
  !/\.from\(['"](?:landing_leads|newsletter_subscribers)['"]\)/.test(route),
);

/* -------------------------------- миграция -------------------------------- */

const migrationFile = 'supabase/migrations/061_marketplace_waitlist.sql';
const migration = exists(migrationFile) ? read(migrationFile) : '';
check('migration 061 exists', migration.length > 0);
check('migration creates the waitlist table', migration.includes('marketplace_waitlist'));
check('migration keeps email unique', /email text not null unique/i.test(migration));
check('migration constrains locale', migration.includes("locale in ('ru', 'en')"));
check('migration enables RLS', migration.includes('enable row level security'));
check('migration registers itself in the ledger', migration.includes("values ('061', '061_marketplace_waitlist')"));

const guardian = read('supabase/migrations/042_migration_guardian.sql');
check(
  'migration guardian backfills 061',
  guardian.includes("('061', '061_marketplace_waitlist')"),
);

/* ---------------------------- навигация и SEO ----------------------------- */

const groupsRu = navGroups('ru');
const groupsEn = navGroups('en');
check(
  'header keeps the catalog in the SMB column without a status badge',
  groupsRu[0].links.some((link) => link.href === '/agents' && !link.badge) &&
    groupsEn[0].links.some((link) => link.href === '/en/agents' && !link.badge),
);
check(
  'header adds the catalog as the first lean bar item',
  barNav('ru').some((item) => item.id === 'store' && item.href === '/agents') &&
    barNav('en').some((item) => item.id === 'store' && item.href === '/en/agents') &&
    read('components/site-header.tsx').includes('barNav'),
);
check(
  'footer links the catalog in the products column of both locales',
  read('components/site-footer.tsx').includes("label: 'Все агенты', href: '/agents'") &&
    read('components/site-footer.tsx').includes("label: 'All agents', href: '/en/agents'"),
);
check(
  'locale switch keeps the catalog in the same language',
  switchLocalePath('/agents/', 'en') === '/en/agents/' &&
    switchLocalePath('/en/agents/', 'ru') === '/agents/',
);
check(
  'logo label names the section in both locales',
  sectionMeta('/agents').label === 'agents' &&
    sectionMeta('/en/agents').label === 'agents' &&
    sectionMeta('/agents').tone === 'light',
);

/* ------------------------------ редиректы ---------------------------------- */

// Старый адрес витрины ведёт на каталог, а голые /agents и /en/agents — живые
// страницы: редирект на них перехватил бы роут раньше файловой системы.
const positioning = positioningRedirects();
const redirectTarget = (source: string): string | undefined =>
  positioning.find((rule) => rule.source === source)?.destination as string | undefined;
check(
  'old marketplace URL redirects to the catalog',
  redirectTarget('/marketplace') === '/agents/' && redirectTarget('/marketplace/') === '/agents/',
  String(redirectTarget('/marketplace')),
);
check(
  'old EN marketplace URL redirects to the EN catalog',
  redirectTarget('/en/marketplace') === '/en/agents/' &&
    redirectTarget('/en/marketplace/') === '/en/agents/',
  String(redirectTarget('/en/marketplace')),
);
check(
  'bare /agents is a real page, not a redirect',
  !positioning.some((rule) => rule.source === '/agents' || rule.source === '/agents/'),
);
check(
  'bare /en/agents is a real page, not a redirect',
  !positioning.some((rule) => rule.source === '/en/agents' || rule.source === '/en/agents/'),
);

const sitemap = read('app/sitemap.ts');
check(
  'marketplace is not listed in the sitemap (301 → /agents/)',
  !sitemap.includes("ru: '/marketplace'") && !sitemap.includes("en: '/en/marketplace'"),
);
check(
  'catalog pair is listed in the sitemap',
  sitemap.includes("ru: '/agents'") && sitemap.includes("en: '/en/agents'"),
);
check(
  'agent and bundle detail pages are listed in the sitemap',
  sitemap.includes('`/agents/${item.slug}`') &&
    sitemap.includes('`/bundles/${item.slug}`') &&
    sitemap.includes('`/en/agents/${item.slug}`'),
);

/* --------------------------------- AEO ------------------------------------ */

// AEO-эталон: llms.txt, явный allow для AI-краулеров и серверная ссылка на
// витрину с главной. Всё это читается без JS, иначе answer engine снова
// увидит маркетплейс только в бургер-меню.
const llms = read('public/llms.txt');
check(
  'llms.txt follows the llmstxt.org shape',
  llms.startsWith('# mono.') && llms.includes('> ') && llms.includes('## Страницы') && llms.includes('## Контакты'),
);
check(
  'llms.txt links the catalog and contacts on the canonical host',
  llms.includes('https://getmono.site/agents/') &&
    llms.includes('https://t.me/mono_supporty') &&
    llms.includes('hello@getmono.site') &&
    llms.includes('partner@getmono.site'),
);
check('llms.txt does not advertise the old Render host', !llms.includes('onrender.com'));

/* ---------------------------- контакты студии ---------------------------- */

// 2026-11-10: корпоративная почта переехала на свой домен. Общий адрес —
// hello@ (подвал, меню, JSON-LD, юридика), партнёрский — partner@ (/partners,
// кабинет). Адрес-заглушка на proton.me не работал, но жил в девяти файлах,
// включая JSON юридических страниц, — поэтому «найти и забыть» тут не работает.
check(
  'public contact addresses live on the studio domain',
  read('lib/header-nav.ts').includes("export const EMAIL = 'hello@getmono.site'") &&
    read('lib/header-nav.ts').includes("export const PARTNER_EMAIL = 'partner@getmono.site'"),
);
check(
  'footer, menu and JSON-LD read the shared constant instead of a literal',
  read('components/site-footer.tsx').includes('mailto:${EMAIL}') &&
    read('components/site-menu.tsx').includes('mailto:${EMAIL}') &&
    read('components/seo/json-ld.tsx').includes('email: EMAIL'),
);
const legacyEmailHits = legacyEmailFiles(['app', 'components', 'data', 'content', 'public', 'lib']);
check(
  'no legacy proton.me mailbox is left in shipped sources',
  legacyEmailHits.length === 0,
  legacyEmailHits.join(', '),
);

const robots = read('app/robots.ts');
for (const bot of ['GPTBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot']) {
  check(`robots.txt allows ${bot}`, robots.includes(`'${bot}'`));
}

const homeRu = read('app/page.tsx');
const homeEn = read('app/en/page.tsx');
check(
  'RU home has a server-rendered catalog link',
  homeRu.includes('href="/agents"'),
);
check(
  'EN home has a server-rendered catalog link',
  homeEn.includes('href="/en/agents"'),
);

const jsonLd = read('components/seo/product-json-ld.tsx');
check(
  'product JSON-LD declares Product and BreadcrumbList',
  jsonLd.includes("'@type': 'Product'") && jsonLd.includes('BreadcrumbList'),
);
check(
  'product JSON-LD publishes prices, not zero "on request" tiers',
  jsonLd.includes('priceUsd > 0') && jsonLd.includes('AggregateOffer'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
