// Шаг 5: детальные страницы агентов/связок.
//
// Проверяем статически то, что легко потерять при рефакторинге:
//   • четыре route-файла существуют и читают каталог через один loader;
//   • metadata объявляет canonical/hreflang для RU ↔ EN;
//   • JSON-LD содержит Product, Offer и BreadcrumbList;
//   • OS-gate ведёт на /pricing, а не открывает модалку;
//   • связка блокируется, если компонент уже куплен;
//   • /marketplace 301 ведёт в каталог /agents, а slug-роут не перехвачен;
//   • карточка каталога ведёт на детальную страницу, а не в модалку;
//   • sitemap содержит SKU и больше не содержит /marketplace.
import { existsSync, readFileSync } from 'node:fs';
import { positioningRedirects } from '../lib/agents-redirects.mjs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (path: string) => readFileSync(path, 'utf8');
const exists = (path: string) => existsSync(path);

const agentRu = 'app/agents/[slug]/page.tsx';
const agentEn = 'app/en/agents/[slug]/page.tsx';
const bundleRu = 'app/bundles/[slug]/page.tsx';
const bundleEn = 'app/en/bundles/[slug]/page.tsx';
const productPage = 'components/storefront/product-page.tsx';
const purchasePanel = 'components/storefront/purchase-panel.tsx';
const jsonLd = 'components/seo/product-json-ld.tsx';

check('RU agent route exists', exists(agentRu));
check('EN agent route exists', exists(agentEn));
check('RU bundle route exists', exists(bundleRu));
check('EN bundle route exists', exists(bundleEn));
check('shared ProductPage exists', exists(productPage));
check('purchase panel exists', exists(purchasePanel));
check('Product JSON-LD exists', exists(jsonLd));

for (const [label, file] of [
  ['agent RU', agentRu],
  ['agent EN', agentEn],
  ['bundle RU', bundleRu],
  ['bundle EN', bundleEn],
] as const) {
  const src = read(file);
  check(`${label}: uses getCatalogItemBySlug`, src.includes('getCatalogItemBySlug'));
  check(`${label}: 404 for missing/draft`, src.includes('notFound()'));
  check(`${label}: generates static params`, src.includes('generateStaticParams'));
  check(`${label}: has ISR`, src.includes('revalidate = 300'));
  check(`${label}: builds metadata`, src.includes('generateMetadata'));
  check(`${label}: renders JSON-LD`, src.includes('ProductJsonLd'));
  check(`${label}: wraps header/footer`, src.includes('SiteHeader') && src.includes('SiteFooter'));
}

const agentSrc = read(agentRu);
const bundleSrc = read(bundleRu);
check('agent metadata keeps RU canonical', agentSrc.includes('`/agents/${product.slug}/`'));
check('agent metadata links EN hreflang', agentSrc.includes('`/en/agents/${product.slug}/`'));
check('bundle metadata keeps RU canonical', bundleSrc.includes('`/bundles/${product.slug}/`'));
check('bundle metadata links EN hreflang', bundleSrc.includes('`/en/bundles/${product.slug}/`'));

const jsonSrc = read(jsonLd);
check('JSON-LD emits Product', jsonSrc.includes("'@type': 'Product'"));
check('JSON-LD emits AggregateOffer', jsonSrc.includes('AggregateOffer'));
check('JSON-LD emits BreadcrumbList', jsonSrc.includes('BreadcrumbList'));
check('JSON-LD uses canonical URL', jsonSrc.includes('canonicalPageUrl'));
check('JSON-LD escapes script-breaking <', jsonSrc.includes("replace(/</g, '\\\\u003c')"));

const panel = read(purchasePanel);
check('panel reads OS state', panel.includes('/api/marketplace/access/'));
check('panel reads entitlements', panel.includes('/api/marketplace/entitlements/'));
check('no OS → pricing', panel.includes('`/pricing?next=${encodeURIComponent(pathname)}`'));
check('no OS link is a Link', panel.includes('href={pricingHref}'));
check('bundle component conflict blocks buy', panel.includes("product.kind === 'bundle'") && panel.includes("finish('conflict')"));
check('conflict copy names the component', panel.includes('copy.detail.conflictText(conflictName)'));
check('own product is not sold twice', panel.includes("finish('owned')"));
// `shownGate` — это `gate`, перекрытый заглушкой: анонс не открывает checkout
// ни в каком состоянии доступа (`STUB_AGENT_SLUGS`, миграция 118).
check(
  'modal opens only for ready/guest',
  panel.includes("shownGate === 'ready' || shownGate === 'guest'") &&
    panel.includes("isStub ? 'stub' : gate"),
);

const layout = read(productPage);
check('layout renders breadcrumbs', layout.includes('aria-label="Breadcrumb"'));
check(
  'breadcrumb and "back to catalog" point at the /agents page',
  layout.includes("isEn ? '/en/agents' : '/agents'"),
);
check('panel is sticky', read(purchasePanel).includes('lg:sticky'));
check('layout renders bundle composition', layout.includes('copy.detail.bundleTitle'));
check('layout renders savings', layout.includes('copy.detail.bundleSave'));
check('layout renders related products', layout.includes('copy.detail.relatedTitle'));
check('layout renders tiers', layout.includes('copy.detail.tiersTitle'));
check(
  'layout renders the FAQ',
  layout.includes('copy.detail.faqTitle') &&
    (layout.includes('copy.detail.faq.map') ||
      (layout.includes('faq.map(') && layout.includes('copy.detail.faqOneTime'))),
);

const copySrc = read('components/marketplace/copy.ts');
for (const question of ['Как это работает?', 'Что входит в Agent OS?']) {
  check(`FAQ keeps "${question}"`, copySrc.includes(question));
}

/* ------------------------- публикация связок (109) ------------------------ */

const publishMigration = read('supabase/migrations/109_publish_bundles.sql');
check(
  'migration 109 publishes both bundles',
  publishMigration.includes("'bundle-ai-visibility'") &&
    publishMigration.includes("'bundle-sales-team'") &&
    publishMigration.includes("status = 'live'"),
);
check('migration 109 recomputes the 15% discount', publishMigration.includes('0.85'));
check(
  'migration 109 publishes missing sales components',
  publishMigration.includes("'email-hunter', 'outreach-agent'"),
);

/* ----------------------------- /pricing?next ------------------------------ */

const osCard = read('components/pricing/os-purchase-card.tsx');
const pricingContent = read('components/pricing/agent-os-pricing.tsx');
check('pricing renders the OS purchase card', pricingContent.includes('<OsPurchaseCard />'));
check('EN pricing renders the OS purchase card', read('app/en/pricing/page.tsx').includes('<AgentOsPricing lang="en" />'));
check('pricing page renders the shared content', read('app/pricing/page.tsx').includes('<AgentOsPricing lang="ru" />'));
check('OS card reads next', osCard.includes("searchParams.get('next')"));
const safeNextSrc = read('lib/safe-next.ts');
check(
  'OS card rejects open redirects through the shared rule',
  osCard.includes("from '@/lib/safe-next'") &&
    osCard.includes("safeNext(searchParams.get('next'))") &&
    safeNextSrc.includes("raw.startsWith('//')") &&
    safeNextSrc.includes("raw.startsWith('/')"),
);
check('OS card redirects after payment', osCard.includes('onCompleted={() => router.push(next)}'));

const card = read('components/marketplace/product-card.tsx');
check(
  'catalog card links to detail',
  card.includes('href={href}') && card.includes('`${base}/agents/${product.slug}`'),
);
check('catalog card handles bundles', card.includes('`${base}/bundles/${product.slug}`'));

const homeJsonLd = read('components/seo/catalog-json-ld.tsx');
check('catalog page renders catalog ItemList JSON-LD', read('app/agents/page.tsx').includes('<CatalogJsonLd'));
check('EN catalog page renders catalog ItemList JSON-LD', read('app/en/agents/page.tsx').includes('<CatalogJsonLd'));
check('catalog JSON-LD is an ItemList', homeJsonLd.includes("'@type': 'ItemList'"));
check('catalog JSON-LD links product pages', homeJsonLd.includes('/agents/${item.slug}') || homeJsonLd.includes("'/agents'"));
check('catalog JSON-LD uses AggregateOffer', homeJsonLd.includes('AggregateOffer'));
check(
  'catalog JSON-LD points at the catalog page, not the home page',
  homeJsonLd.includes("'/agents/'") && homeJsonLd.includes("'/en/agents/'"),
);

const rules = positioningRedirects();
const bySource = new Map(rules.map((rule: { source: string }) => [rule.source, rule]));
const moved = (source: string, destination: string) => {
  const rule = bySource.get(source) as { destination?: string; statusCode?: number } | undefined;
  return rule?.destination === destination && rule?.statusCode === 301;
};

check('/marketplace → /agents/ is 301', moved('/marketplace', '/agents/'));
check('/en/marketplace → /en/agents/ is 301', moved('/en/marketplace', '/en/agents/'));
check('bare /agents is a real route, not a redirect', !bySource.has('/agents') && !bySource.has('/agents/'));
check('bare /en/agents is a real route, not a redirect', !bySource.has('/en/agents') && !bySource.has('/en/agents/'));
check('/agents/[slug] is not swallowed', !bySource.has('/agents/:path*'));
check('/agents/work/* keeps 301', moved('/agents/work/:path*', '/ai-agents/work/:path*'));
check('/en/agents work keeps 301', moved('/en/agents/work/:path*', '/en/ai-agents/work/:path*'));

const sitemap = read('app/sitemap.ts');
check('sitemap drops /marketplace', !sitemap.includes("ru: '/marketplace'"));
check(
  'sitemap lists the catalog pair',
  sitemap.includes("ru: '/agents'") && sitemap.includes("en: '/en/agents'"),
);
check('sitemap includes agent/bundle entries', sitemap.includes("`/bundles/${item.slug}`") && sitemap.includes("`/agents/${item.slug}`"));
check('sitemap links EN twins', sitemap.includes('`/en/agents/${item.slug}`'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
