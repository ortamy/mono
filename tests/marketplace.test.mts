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

/* ------------------------------- страницы -------------------------------- */

// Витрина слилась с главной: страниц /marketplace больше нет, оба адреса
// обслуживает 301 из lib/agents-redirects.mjs, а каталог рендерится на `/`.
check('RU marketplace page is deleted', !exists('app/marketplace/page.tsx'));
check('EN marketplace page is deleted', !exists('app/en/marketplace/page.tsx'));
check('home renders the catalog', read('app/page.tsx').includes('<CatalogBrowser lang="ru" />'));
check('EN home renders the catalog', read('app/en/page.tsx').includes('<CatalogBrowser lang="en" />'));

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
  'header keeps the store in the SMB column without a status badge',
  groupsRu[0].links.some((link) => link.href === '/#catalog' && !link.badge) &&
    groupsEn[0].links.some((link) => link.href === '/en/#catalog' && !link.badge),
);
check(
  'header adds the store as the first lean bar item',
  barNav('ru').some((item) => item.id === 'store' && item.href === '/#catalog') &&
    barNav('en').some((item) => item.id === 'store' && item.href === '/en/#catalog') &&
    read('components/site-header.tsx').includes('barNav'),
);
check(
  'footer links Marketplace in the products column of both locales',
  read('components/site-footer.tsx').includes("href: '/#catalog'") &&
    read('components/site-footer.tsx').includes("href: '/en/#catalog'"),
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
  'RU home has a server-rendered catalog link',
  homeRu.includes('href="#catalog"'),
);
check(
  'EN home has a server-rendered catalog link',
  homeEn.includes('href="#catalog"'),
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
