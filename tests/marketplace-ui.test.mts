// Витрина Agent Marketplace: чистые хелперы каталога, словарь, контракты
// компонентов и API. Тест статический для разметки (в проекте нет
// testing-library) и настоящий — для логики фильтра/сортировки/лимитов.
//
// Сторожит решения, которые легко откатить незаметно:
//  - витрина тянет данные только из GET /api/marketplace/catalog, заказ — POST;
//  - в компонентах нет сырых строк: все подписи из components/marketplace/copy.ts;
//  - карточки в сетке держат действие у нижнего края (RULES §6.1);
//  - модалка собрана на DevModeSurface с размерами wide/md и тоном glass;
//  - «Мои агенты» читает entitlements и показывает расход квоты.
import { existsSync, readFileSync } from 'node:fs';

import { marketplaceCopy } from '../components/marketplace/copy.ts';
import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import type { CatalogProductDto, CatalogTierDto } from '../lib/marketplace/api-types.ts';
import {
  categoryOptions,
  daysLeft,
  filterAndSort,
  filterProducts,
  formatUsd,
  isNewProduct,
  lowestCatalogPrice,
  lowestPrice,
  normalizeQuery,
  orderedTiers,
  sortProducts,
  tierHasPrice,
  tierLimitRows,
  usageRatio,
} from '../lib/marketplace/catalog-ui.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/* ------------------------------- фикстуры -------------------------------- */

const tier = (over: Partial<CatalogTierDto> & Pick<CatalogTierDto, 'tier'>): CatalogTierDto => ({
  title: over.tier,
  priceUsd: 0,
  currency: 'USD',
  termDays: 30,
  features: [],
  limits: { runsPerMonth: 5, artifacts: [], modes: [] },
  ...over,
});

const makeProduct = (over: Partial<CatalogProductDto> & Pick<CatalogProductDto, 'slug'>): CatalogProductDto => ({
  id: `id-${over.slug}`,
  category: 'audit',
  featured: false,
  icon: null,
  coverUrl: null,
  copy: {
    ru: { name: 'Агент', summary: 'Кратко', description: 'Подробно', features: [] },
    en: { name: 'Agent', summary: 'Short', description: 'Details', features: [] },
  },
  version: '1.0.0',
  createdAt: '2026-11-05T00:00:00.000Z',
  tiers: [tier({ tier: 'standard' })],
  ...over,
});

const A = makeProduct({
  slug: 'ax-designer',
  category: 'audit',
  featured: true,
  tiers: [tier({ tier: 'standard', priceUsd: 100 }), tier({ tier: 'mindful', priceUsd: 50 })],
});
const B = makeProduct({
  slug: 'sales-agent',
  category: 'sales',
  tiers: [tier({ tier: 'standard', priceUsd: 500 })],
  copy: {
    ru: { name: 'Продажи', summary: 'Квалификация лидов', description: 'd', features: [] },
    en: { name: 'Sales', summary: 'Lead qualification', description: 'd', features: [] },
  },
});
const C = makeProduct({ slug: 'no-tiers', category: 'support', tiers: [] });

/* ---------------------------- чистые хелперы ------------------------------ */

check('normalizeQuery trims and lowercases', normalizeQuery('  AX Designer  ') === 'ax designer');
check('normalizeQuery folds ё to е', normalizeQuery('Ёлки') === 'елки');

check(
  'categoryOptions dedupes and sorts',
  categoryOptions([B, A, C, A]).join() === 'audit,sales,support',
  categoryOptions([B, A, C, A]).join(),
);

check('filterProducts finds by EN name', filterProducts([A, B, C], { query: 'sales', category: null }).length === 1);
check(
  'filterProducts finds by RU name',
  filterProducts([A, B, C], { query: 'продаж', category: null }).map((p) => p.slug).join() === 'sales-agent',
);
check(
  'filterProducts honours category',
  filterProducts([A, B, C], { query: '', category: 'audit' }).map((p) => p.slug).join() === 'ax-designer',
);
check(
  'filterProducts returns empty for a miss',
  filterProducts([A, B], { query: 'нет такого', category: null }).length === 0,
);

check('lowestPrice is the cheapest tier', lowestPrice(A) === 50, String(lowestPrice(A)));
check('lowestPrice is null without tiers', lowestPrice(C) === null);
// Ноль — «цена не утверждена», а не бесплатно: в «от» он не попадает, иначе
// товар за $99 показывал бы «от $0» и открывался как «По запросу».
const MIXED = makeProduct({
  slug: 'mixed',
  tiers: [tier({ tier: 'standard', priceUsd: 99 }), tier({ tier: 'mindful', priceUsd: 0 })],
});
check('lowestPrice ignores unpriced tiers', lowestPrice(MIXED) === 99, String(lowestPrice(MIXED)));
check(
  'lowestPrice is null when every tier is unpriced',
  lowestPrice(makeProduct({ slug: 'all-zero', tiers: [tier({ tier: 'standard' })] })) === null,
);

// Бейдж «от $49» в hero считается из всего каталога, а не хранится литералом:
// иначе после правки прайса первый экран обещал бы старую цену.
check(
  'lowestCatalogPrice finds the cheapest assigned price in the catalog',
  lowestCatalogPrice(MARKETPLACE_SEED) === 49,
  String(lowestCatalogPrice(MARKETPLACE_SEED)),
);
check(
  'lowestCatalogPrice ignores unpriced and inactive tiers',
  lowestCatalogPrice([
    { tiers: [{ priceUsd: 0 }, { priceUsd: 99, isActive: false }, { priceUsd: 149, isActive: true }] },
  ]) === 149,
);
check(
  'lowestCatalogPrice returns null when nothing is priced',
  lowestCatalogPrice([{ tiers: [{ priceUsd: 0 }] }, { tiers: [] }]) === null,
);

check(
  'sort popular puts featured first',
  sortProducts([B, A], 'popular').map((p) => p.slug).join() === 'ax-designer,sales-agent',
);
check(
  'sort price-asc orders by cheapest tier',
  sortProducts([B, A], 'price-asc').map((p) => p.slug).join() === 'ax-designer,sales-agent',
);
check(
  'sort price-desc orders by cheapest tier reversed',
  sortProducts([A, B], 'price-desc').map((p) => p.slug).join() === 'sales-agent,ax-designer',
);
check(
  'sort keeps products without tiers last',
  sortProducts([C, A], 'price-asc').map((p) => p.slug).join() === 'ax-designer,no-tiers',
);
check(
  'filterAndSort composes both steps',
  filterAndSort([A, B, C], { query: '', category: 'sales' }, 'popular').map((p) => p.slug).join() ===
    'sales-agent',
);

check('formatUsd renders whole dollars', formatUsd(5000) === '$5,000', formatUsd(5000));
check('formatUsd floors negative/broken prices to $0', formatUsd(-5) === '$0');
check('tierHasPrice is false for a zero price', tierHasPrice(tier({ tier: 'standard', priceUsd: 0 })) === false);
check('tierHasPrice is true for a paid tier', tierHasPrice(tier({ tier: 'standard', priceUsd: 99 })) === true);

check(
  'orderedTiers follows standard → mindful → super-smart',
  orderedTiers([
    tier({ tier: 'super-smart' }),
    tier({ tier: 'standard' }),
    tier({ tier: 'mindful' }),
  ])
    .map((item) => item.tier)
    .join() === 'standard,mindful,super-smart',
);

const rows = tierLimitRows(
  tier({
    tier: 'mindful',
    limits: {
      runsPerMonth: null,
      safetyRunsPerDay: 100,
      maxPagesPerRun: 2,
      artifacts: ['llms_txt'],
      modes: ['contract'],
      maxOutputTokens: 1600,
    },
  }),
);
check(
  'tierLimitRows lists runs first and keeps null as unlimited',
  rows[0].key === 'runs' && rows[0].value === null,
  JSON.stringify(rows[0]),
);
check(
  'tierLimitRows includes safety, pages, modes and artifacts',
  ['runs', 'safetyRuns', 'pages', 'modes', 'artifacts'].every((key) => rows.some((row) => row.key === key)),
  rows.map((row) => row.key).join(),
);
check(
  'tierLimitRows hides empty mods/artifacts lists',
  tierLimitRows(tier({ tier: 'standard' })).every((row) => row.key !== 'modes' && row.key !== 'artifacts'),
);
check(
  'tierLimitRows skips unknown safety/pages fields',
  tierLimitRows(tier({ tier: 'standard', limits: { runsPerMonth: 5, artifacts: [], modes: [] } })).length === 1,
);

check('usageRatio computes a fraction', usageRatio(2, 5) === 0.4);
check('usageRatio caps at 1', usageRatio(9, 5) === 1);
check('usageRatio is null for unlimited', usageRatio(2, null) === null);
check('usageRatio is null for a broken limit', usageRatio(2, 0) === null);

const now = Date.parse('2026-11-05T00:00:00.000Z');
check('daysLeft counts days', daysLeft('2026-11-15T00:00:00.000Z', now) === 10);
check('daysLeft is null for perpetual access', daysLeft(null, now) === null);
check('daysLeft is negative when expired', (daysLeft('2026-11-01T00:00:00.000Z', now) ?? 0) < 0);

check('isNewProduct true within 30 days', isNewProduct('2026-11-01T00:00:00.000Z', now) === true);
check('isNewProduct false after 30 days', isNewProduct('2026-09-01T00:00:00.000Z', now) === false);
check('isNewProduct false for a future date', isNewProduct('2026-12-01T00:00:00.000Z', now) === false);
check('isNewProduct false for a broken date', isNewProduct('не дата', now) === false);

/* --------------------- seed совместим с хелперами ------------------------- */

check('seed has at least one product', MARKETPLACE_SEED.length > 0);
check(
  'seed product exposes the three canonical tiers',
  orderedTiers(MARKETPLACE_SEED[0].tiers).map((item) => item.tier).join() ===
    'standard,mindful,super-smart',
);
check('seed product has a category and copy in both locales', Boolean(MARKETPLACE_SEED[0].category) &&
  Boolean(MARKETPLACE_SEED[0].copy.ru.name) && Boolean(MARKETPLACE_SEED[0].copy.en.name));
check(
  'tierLimitRows works on every seed tier',
  MARKETPLACE_SEED[0].tiers.every((item) => tierLimitRows(item).length >= 1),
);

/* -------------------------------- словарь --------------------------------- */

const ru = marketplaceCopy('ru');
const en = marketplaceCopy('en');

check(
  'catalog copy exists in both locales',
  Boolean(ru.catalog.title && ru.catalog.searchPlaceholder && en.catalog.title && en.catalog.searchPlaceholder),
);
check(
  'catalog copy localises known categories',
  ru.catalog.categories.audit === 'Аудит' && en.catalog.categories.audit === 'Audit',
);
check(
  'result counter speaks both locales',
  ru.catalog.resultCount(2, 5) === '2 из 5' && en.catalog.resultCount(2, 5) === '2 of 5',
);

// Hero-поиск: подписи из словаря, числа бейджей — из каталога. Формулировки
// держим в обоих языках, иначе EN-страница отстанет от RU.
check(
  'hero search copy exists in both locales',
  ru.hero.search.submit === 'Найти' &&
    en.hero.search.submit === 'Find' &&
    Boolean(ru.hero.search.label && ru.hero.search.placeholder && ru.hero.search.disclaimer) &&
    Boolean(en.hero.search.label && en.hero.search.placeholder && en.hero.search.disclaimer),
);
check(
  'hero trust badges localise the catalog numbers',
  ru.hero.trust.agents(9) === '9+ агентов' &&
    en.hero.trust.agents(9) === '9+ agents' &&
    ru.hero.trust.fromPrice('$49') === 'от $49' &&
    en.hero.trust.fromPrice('$49') === 'from $49' &&
    ru.hero.trust.noSignup === 'Без регистрации' &&
    en.hero.trust.noSignup === 'No sign-up',
);

const wordCount = (label: string) => label.trim().split(/\s+/).length;
const ruLabels = [
  ru.hero.search.submit,
  ru.product.connect,
  ru.product.sentClose,
  ru.myAgents.retry,
  ru.myAgents.launch,
  ru.catalog.retry,
  ru.catalog.emptyCta,
  ru.catalog.resetFilters,
  ru.card.more,
];
const enLabels = [
  en.hero.search.submit,
  en.product.connect,
  en.product.sentClose,
  en.myAgents.retry,
  en.myAgents.launch,
  en.catalog.retry,
  en.catalog.emptyCta,
  en.catalog.resetFilters,
  en.card.more,
];
check(
  'RU action labels are at most two words',
  ruLabels.every((label) => wordCount(label) <= 2),
  ruLabels.filter((label) => wordCount(label) > 2).join(' '),
);
check(
  'EN action labels are at most two words',
  enLabels.every((label) => wordCount(label) <= 2),
  enLabels.filter((label) => wordCount(label) > 2).join(' '),
);

// EN-словарь не должен содержать кириллицы: иначе английская витрина
// показывает русский текст (tests/en-pages.test.mts ловит это для страниц,
// здесь — для словаря).
check('EN dictionary has no Cyrillic', !/[\u0400-\u04FF]/.test(JSON.stringify(en)));

/* ------------------------------ компоненты -------------------------------- */

const COMPONENTS = [
  'components/marketplace/catalog-browser.tsx',
  'components/marketplace/catalog-fallback.tsx',
  'components/marketplace/marketplace-hero.tsx',
  'components/marketplace/marketplace-hero-search.tsx',
  'components/marketplace/product-card.tsx',
  'components/marketplace/checkout-modal.tsx',
  'components/marketplace/checkout-summary.tsx',
  'components/marketplace/payment-method-selector.tsx',
  'components/marketplace/promo-code-field.tsx',
  'components/marketplace/order-totals.tsx',
  'components/marketplace/bank-invoice-panel.tsx',
  'components/payments/crypto-invoice-panel.tsx',
  'components/marketplace/product-icon.tsx',
  'components/marketplace/request-form.tsx',
  'components/marketplace/featured-agents.tsx',
  'components/marketplace/my-agents.tsx',
  'components/marketplace/marketplace-sections.tsx',
];
for (const file of COMPONENTS) {
  check(`${file} exists`, exists(file));
}

const browser = read('components/marketplace/catalog-browser.tsx');
const card = read('components/marketplace/product-card.tsx');
const modal = read('components/marketplace/checkout-modal.tsx');
const summary = read('components/marketplace/checkout-summary.tsx');
const methods = read('components/marketplace/payment-method-selector.tsx');
const promoField = read('components/marketplace/promo-code-field.tsx');
const totals = read('components/marketplace/order-totals.tsx');
const bankPanel = read('components/marketplace/bank-invoice-panel.tsx');
const cryptoPanel = read('components/payments/crypto-invoice-panel.tsx');
const myAgents = read('components/marketplace/my-agents.tsx');
const surface = read('components/admin/dev-mode-surface.tsx');

check('catalog browser is a client component', browser.includes("'use client'"));
check('catalog fetches the public catalog route', browser.includes("fetch('/api/marketplace/catalog/'"));
check(
  'catalog declares the #catalog anchor the hero links to',
  browser.includes('id="catalog"') && browser.includes('scroll-mt-24'),
);
check(
  'catalog renders loading, empty, filter-empty and error states',
  browser.includes('CatalogSkeleton') &&
    browser.includes('catalog.emptyTitle') &&
    browser.includes('catalog.filterEmptyTitle') &&
    browser.includes('catalog.errorTitle') &&
    browser.includes('catalog.retry'),
);
check(
  'result counter is announced to screen readers',
  browser.includes('aria-live="polite"'),
);
check(
  'catalog grid is one column on mobile and up to three on xl',
  browser.includes('grid-cols-1') && browser.includes('md:grid-cols-2') && browser.includes('xl:grid-cols-3'),
);
// Одна сетка на весь каталог: отдельной полки «Рекомендуемые» быть не должно,
// иначе на стыке двух гридов снова появится 32 px против 16 px внутри сетки,
// а на планшете полка разложится как 2 + 1.
check(
  'catalog renders one grid and no featured shelf',
  !browser.includes('showFeatured') && !browser.includes('copy.featured'),
);
check('catalog aborts the request on unmount', browser.includes('AbortController') && browser.includes('controller.abort()'));

// Hero: заголовок и бейджи остаются в статическом HTML (серверный компонент), а
// URL-поиск живёт в клиентском острове и обновляет `?q=`.
const hero = read('components/marketplace/marketplace-hero.tsx');
const heroSearch = read('components/marketplace/marketplace-hero-search.tsx');
const catalogFallback = read('components/marketplace/catalog-fallback.tsx');

check(
  'hero is a server component with the centred h1 and trust badges',
  !hero.includes("'use client'") &&
    hero.includes('export function MarketplaceHero') &&
    hero.includes('<h1') &&
    hero.includes('copy.hero.trust') &&
    hero.includes('MarketplaceHeroSearch'),
);
check(
  'hero search is a client island that updates the URL',
  heroSearch.includes("'use client'") &&
    heroSearch.includes('useSearchParams') &&
    heroSearch.includes('useRouter') &&
    heroSearch.includes('usePathname'),
);
check(
  'hero search writes ?q= without App Router scroll reset',
  heroSearch.includes("next.set('q', trimmed)") &&
    heroSearch.includes('router.push(') &&
    heroSearch.includes('{ scroll: false }'),
);
check(
  'hero search scrolls to the catalog with reduced-motion support',
  heroSearch.includes('scrollIntoView') &&
    heroSearch.includes("behavior: reduceMotion ? 'auto' : 'smooth'") &&
    heroSearch.includes('prefers-reduced-motion'),
);
check(
  'hero submit mirrors the /ai-search button with an arrow',
  heroSearch.includes('ArrowRight') && heroSearch.includes('copy.hero.search.submit'),
);
check(
  'hero search has an SSR fallback that still submits a plain GET',
  heroSearch.includes('MarketplaceHeroSearchFallback') &&
    heroSearch.includes('method="get"') &&
    heroSearch.includes('name="q"'),
);
check(
  'catalog reads the ?q= query shared with the hero',
  browser.includes("searchParams.get('q')") && browser.includes('setQuery(urlQuery)'),
);
check(
  'catalog reset also clears ?q= from the URL',
  browser.includes("params.delete('q')") && browser.includes('router.replace('),
);
check(
  'catalog fallback keeps the #catalog anchor in the static HTML',
  catalogFallback.includes('id="catalog"') && catalogFallback.includes('scroll-mt-24'),
);
// h-56 = 224 px, а измеренная высота живой карточки — 227.58 px: разница давала
// сдвиг сетки при гидратации. Держим 228 px, чтобы SSR-заглушка не прыгала.
check(
  'catalog fallback skeleton matches the measured card height',
  catalogFallback.includes('h-[228px]'),
);

check('card is exported with the public name', card.includes('export function MarketplaceProductCard'));
check('card uses the shared product icon', card.includes('ProductIcon'));
check(
  'card keeps the action at the bottom edge of the grid row (RULES §6.1)',
  card.includes('flex flex-col') && card.includes('mt-auto') && card.includes('pt-4'),
);
check(
  'card is fully clickable through one stretched button',
  card.includes('absolute inset-0') && card.includes('aria-label={copy.card.open'),
);
check(
  'card hover uses border + transform, not a shadow glow',
  stripComments(card).includes('hover:border-agentos-ink') &&
    !/hover:shadow-(lift|agentos)|glow/i.test(stripComments(card)),
);
check(
  'card animates opacity/transform and respects reduced motion',
  card.includes('useReducedMotion') && card.includes('opacity: 0') && card.includes('y: 10'),
);

check('checkout modal is exported with the public name', modal.includes('export function MarketplaceCheckoutModal'));
check('checkout modal is built on DevModeSurface', modal.includes("from '@/components/admin/dev-mode-surface'"));
check('checkout modal uses the wide surface', modal.includes('size="wide"'));
check('checkout modal renders on the glass tone', modal.includes('tone="glass"'));
check(
  'checkout is one surface with four steps, not a second dialog',
  modal.includes("'overview' | 'checkout' | 'invoice' | 'done'") && !modal.includes('size="md"'),
);
check('checkout creates the order through the orders route', modal.includes("fetch('/api/marketplace/orders/'"));
check('checkout pays through the pay route', modal.includes('/pay/'));
check(
  'checkout sends only slug and tier when creating the order — the price is the server’s',
  modal.includes('JSON.stringify({ productSlug: product.slug, tier: tier.tier })') &&
    !modal.includes('priceUsd:') &&
    !modal.includes('amountUsd: price'),
);
check(
  'checkout handles auth, rate-limit and generic failures',
  modal.includes("orderResponse.status === 401") &&
    modal.includes("orderResponse.status === 429") &&
    modal.includes('genericError'),
);
check(
  'checkout offers a login link when the session is missing',
  modal.includes('/login?next=/marketplace/') && modal.includes('loginCta'),
);
check(
  'checkout renders every tier through one component',
  modal.includes('function OverviewTierCard') && modal.includes('orderedTiers(product.tiers)'),
);
check(
  'checkout puts the payment block on the right and the summary on the left',
  modal.includes('md:w-[55%]') && modal.includes('md:w-[45%]') && modal.includes('md:flex-row'),
);
check(
  'checkout does not add a second glass surface inside the modal',
  !modal.includes('GlassPanel') && !modal.includes('backdrop-blur'),
);
check(
  'checkout label comes from the dictionary, not a literal',
  modal.includes('copy.checkout.pay') && !stripComments(modal).includes('Оплатить'),
);
check('summary prints the plan limits', summary.includes('tierLimitRows') && summary.includes('copy.limits.runs'));
check('payment selector is a radio group', methods.includes('role="radiogroup"') && methods.includes('role="radio"'));
check('promo field never validates codes locally', promoField.includes('onApply') && !promoField.includes('DENTAL50'));
check('totals hide the discount row without a discount', totals.includes('discountUsd > 0'));
check('bank panel shows the order reference', bankPanel.includes('invoice.reference'));
check('crypto panel renders the server QR', cryptoPanel.includes('invoice.qr') && cryptoPanel.includes('copy.qrAlt'));

check('my agents is a client component', myAgents.includes("'use client'"));
check('my agents reads entitlements', myAgents.includes("fetch('/api/marketplace/entitlements/'"));
check('my agents shows a quota progress bar', myAgents.includes('role="progressbar"'));
check(
  'my agents formats usage and expiry from the shared helpers',
  myAgents.includes('usageRatio(') && myAgents.includes('formatDate(') && myAgents.includes('daysLeft('),
);
check(
  'my agents launches through the run dialog',
  myAgents.includes('AxRunDialog') && myAgents.includes('onRun={setRunAgent}'),
);

check(
  'shared surface supports the glass tone',
  surface.includes("tone?: DevModeSurfaceTone") && surface.includes("tone === 'glass'") && surface.includes('glass-panel'),
);

// Никаких сырых строк и запрещённых приёмов: подписи — только из словаря,
// цвет — только токенами, тема — без `dark:`.
for (const [file, src] of [
  ['catalog-browser.tsx', browser],
  ['product-card.tsx', card],
  ['checkout-modal.tsx', modal],
  ['checkout-summary.tsx', summary],
  ['payment-method-selector.tsx', methods],
  ['promo-code-field.tsx', promoField],
  ['order-totals.tsx', totals],
  ['bank-invoice-panel.tsx', bankPanel],
  ['crypto-invoice-panel.tsx', cryptoPanel],
  ['my-agents.tsx', myAgents],
  ['marketplace-hero.tsx', hero],
  ['marketplace-hero-search.tsx', heroSearch],
  ['catalog-fallback.tsx', catalogFallback],
  ['marketplace-sections.tsx', read('components/marketplace/marketplace-sections.tsx')],
  ['request-form.tsx', read('components/marketplace/request-form.tsx')],
  ['featured-agents.tsx', read('components/marketplace/featured-agents.tsx')],
] as const) {
  const code = stripComments(src);
  check(`${file} has no Cyrillic literals outside comments`, !/[\u0400-\u04FF]/.test(code));
  check(`${file} uses agentos tokens only (no hex, no dark:)`, !/#[0-9a-fA-F]{3,8}/.test(code) && !code.includes('dark:'));
}

/* --------------------------------- API ------------------------------------ */

const catalogRoute = read('app/api/marketplace/catalog/route.ts');
const entitlementsRoute = read('app/api/marketplace/entitlements/route.ts');

check('catalog route is public and cacheable', catalogRoute.includes("s-maxage=60"));
check('catalog route returns the creation date for the NEW badge', catalogRoute.includes('createdAt: product.createdAt'));
check(
  'catalog route returns the full tier limits',
  ['runsPerMonth', 'safetyRunsPerDay', 'maxPagesPerRun', 'maxOutputTokens', 'artifacts', 'modes'].every((field) =>
    catalogRoute.includes(`${field}: tier.limits.${field}`),
  ),
);
check(
  'entitlements route attaches the monthly usage',
  entitlementsRoute.includes('usedRunsThisMonth') && entitlementsRoute.includes('usage: usage ?'),
);
check(
  'entitlements route takes the limit from the tier',
  entitlementsRoute.includes('limitRuns: tier.limits.runsPerMonth'),
);

const usageSrc = read('lib/marketplace/usage.ts');
check('usage counter reads agent_runs for the account and product', usageSrc.includes(".from('agent_runs')") &&
  usageSrc.includes(".eq('account_id', accountId)") && usageSrc.includes(".eq('product_id', productId)"));
check('usage counter is fail-open (null, not throw)', usageSrc.includes('return null'));

/* -------------------------------- страницы -------------------------------- */

for (const file of ['app/marketplace/page.tsx', 'app/en/marketplace/page.tsx']) {
  const src = read(file);
  check(`${file} renders the catalog`, src.includes('<CatalogBrowser') || src.includes('CatalogBrowser'));
  check(`${file} keeps the centred hero`, src.includes('MarketplaceHero'));
  check(
    `${file} wraps the URL-reading islands in Suspense`,
    src.includes("<Suspense fallback={<CatalogFallback") && src.includes('<CatalogFallback'),
  );
  check(`${file} keeps the how-it-works steps`, src.includes('<MarketplaceSteps'));
  check(`${file} drops the waitlist section`, !src.includes('MarketplaceWaitlist'));
  check(`${file} is indexable`, !src.includes('index: false'));
}

check('obsolete smoke-test landing is deleted', !exists('components/marketplace/landing.tsx'));
check('obsolete catalog hero is deleted', !exists('components/marketplace/catalog-hero.tsx'));

const agentsPage = 'app/dashboard/agents/page.tsx';
check('dashboard agents page exists', exists(agentsPage));
check(
  'dashboard agents page is gated and noindex',
  read(agentsPage).includes('<AuthGate>') &&
    read(agentsPage).includes('index: false') &&
    read(agentsPage).includes('<MyAgentsPage />'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
