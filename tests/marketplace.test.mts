// Agent Marketplace (smoke test): страницы, словарь, навигация, индексация,
// роут листа ожидания и миграция. Тест статический: сеть и Supabase не нужны.
//
// Сторожит решения, которые легко откатить незаметно:
//  - страница открыта для индексации и входит в sitemap парой RU ↔ EN;
//  - «App Store» не вернулся в копию (юридический риск с Apple);
//  - в шапке пункт стоит в SMB-колонке с бейджем «Лист ожидания»;
//  - заявка пишется в отдельную таблицу, а не в landing_leads/newsletter;
//  - подписи кнопок не длиннее двух слов (словарь скрипт check:buttons не видит).
import { existsSync, readFileSync } from 'node:fs';
import { marketplaceCopy } from '../components/marketplace/copy.ts';
import { navGroups } from '../lib/header-nav.ts';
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

/* ------------------------------- страницы -------------------------------- */

const RU_PAGE = 'app/marketplace/page.tsx';
const EN_PAGE = 'app/en/marketplace/page.tsx';

for (const file of [RU_PAGE, EN_PAGE]) {
  check(`${file} exists`, exists(file));
}

const ruPage = read(RU_PAGE);
const enPage = read(EN_PAGE);

check("RU page is canonical /marketplace", ruPage.includes("path: '/marketplace'"));
check("EN page is canonical /en/marketplace", enPage.includes("path: '/en/marketplace'"));
check(
  'RU page declares hreflang ru/en',
  /languages\s*:\s*\{[^}]*\bru\s*:/.test(ruPage) && /languages\s*:\s*\{[^}]*\ben\s*:/.test(ruPage),
);
check(
  'EN page declares hreflang ru/en',
  /languages\s*:\s*\{[^}]*\bru\s*:/.test(enPage) && /languages\s*:\s*\{[^}]*\ben\s*:/.test(enPage),
);

// Витрина продаёт и открыта для индексации: AEO-этап включён.
for (const [file, src] of [
  [RU_PAGE, ruPage],
  [EN_PAGE, enPage],
] as const) {
  check(`${file} is indexable`, !src.includes('index: false'));
  check(`${file} renders the shared header and footer`, src.includes('<SiteHeader') && /<SiteFooter\s+lang=/.test(src));
  check(
    `${file} renders ItemList/Product JSON-LD`,
    src.includes('<MarketplaceJsonLd'),
  );
}

check('RU page wraps content in lang="ru"', ruPage.includes('lang="ru"'));
check('EN page wraps content in lang="en"', enPage.includes('lang="en"'));
check('EN page uses the EN footer', enPage.includes('<SiteFooter lang="en" />'));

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
const sections = read('components/marketplace/marketplace-sections.tsx');

check(
  'waitlist section is gone from the storefront',
  !sections.includes('id="waitlist"') && !sections.includes('WaitlistForm'),
);
check('obsolete waitlist form is deleted', !exists('components/marketplace/waitlist-form.tsx'));
check('obsolete landing page is removed', !exists('components/marketplace/landing.tsx'));
check(
  'request form is a client component that posts to the lead funnel',
  exists('components/marketplace/request-form.tsx') &&
    read('components/marketplace/request-form.tsx').includes("'use client'") &&
    read('components/marketplace/request-form.tsx').includes("fetch('/api/lead/'") &&
    read('components/marketplace/request-form.tsx').includes("source: 'marketplace'"),
);
check(
  'new sections use agentos tokens only',
  !/#[0-9a-fA-F]{3,8}/.test(sections) && !sections.includes('dark:'),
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
  'header keeps the store in the SMB column without a status badge',
  groupsRu[0].links.some((link) => link.href === '/marketplace' && !link.badge) &&
    groupsEn[0].links.some((link) => link.href === '/en/marketplace' && !link.badge),
);
check(
  'header adds the store as a second product tab',
  read('components/site-header.tsx').includes('/marketplace') &&
    read('components/site-header.tsx').includes('copy.marketplace'),
);
check(
  'footer links Marketplace in the products column of both locales',
  read('components/site-footer.tsx').includes("href: '/marketplace'") &&
    read('components/site-footer.tsx').includes("href: '/en/marketplace'"),
);
check(
  'locale switch keeps the marketplace page in the same language',
  switchLocalePath('/marketplace/', 'en') === '/en/marketplace/' &&
    switchLocalePath('/en/marketplace/', 'ru') === '/marketplace/',
);
check(
  'logo label names the section in both locales',
  sectionMeta('/marketplace').label === 'marketplace' &&
    sectionMeta('/en/marketplace').label === 'marketplace' &&
    sectionMeta('/marketplace').tone === 'light',
);

const sitemap = read('app/sitemap.ts');
check(
  'marketplace is not listed in the sitemap (301 → /)',
  !sitemap.includes("ru: '/marketplace'") && !sitemap.includes("en: '/en/marketplace'"),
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
  'llms.txt links the marketplace and contacts on the canonical host',
  llms.includes('https://getmono.site/marketplace/') &&
    llms.includes('https://t.me/mono_supporty') &&
    llms.includes('monoai_support@proton.me'),
);
check('llms.txt does not advertise the old Render host', !llms.includes('onrender.com'));

const robots = read('app/robots.ts');
for (const bot of ['GPTBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot']) {
  check(`robots.txt allows ${bot}`, robots.includes(`'${bot}'`));
}

const homeRu = read('app/page.tsx');
const homeEn = read('app/en/page.tsx');
check(
  'RU home has a server-rendered link to the marketplace',
  homeRu.includes('href="/marketplace"'),
);
check(
  'EN home has a server-rendered link to the marketplace',
  homeEn.includes('href="/en/marketplace"'),
);

const jsonLd = read('components/seo/marketplace-json-ld.tsx');
check(
  'marketplace JSON-LD declares ItemList and Product',
  jsonLd.includes("'@type': 'ItemList'") && jsonLd.includes("'@type': 'Product'"),
);
check(
  'marketplace JSON-LD publishes prices, not zero "on request" tiers',
  jsonLd.includes('priceUsd > 0') && jsonLd.includes('AggregateOffer'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
