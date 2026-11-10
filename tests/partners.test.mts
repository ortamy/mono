// Партнёрская программа маркетплейса: универсальная страница, каталог по
// категориям, калькулятор дохода и паритет RU/EN.
//
// Тест держит то, что легко сломать правкой текста или продукта:
//  - в копирайте нет ни одного имени продукта: страница продаёт каталог, а не
//    Client Flow / Agent OS;
//  - ставки и суммы берутся из `PARTNER_POLICY`/`PARTNER_OFFERS`, а не вписаны
//    руками; каталог и калькулятор читают один массив;
//  - английская копия английская, без штампов и без кириллицы, а RU/EN совпадают
//    по структуре;
//  - калькулятор — нативный `<select>` с `<optgroup>`, ползунок и 12 столбиков
//    на дивах, без chart-библиотек;
//  - обе страницы собраны из общего лендинга, /en/partners существует, шапка и
//    подвал с lang="en" на месте;
//  - старые SaaS-тарифы и лестница продуктов не вернулись;
//  - локаль, sitemap, подвал и docs знают про пару /partners ↔ /en/partners.
import { existsSync, readFileSync } from 'node:fs';

import { PARTNER_COPY } from '../components/partners/partner-copy.ts';
import {
  PARTNER_OFFERS,
  PARTNER_POLICY,
  formatUsd,
  partnerEarning,
  partnerOffersByCategory,
} from '../lib/partners/offers.ts';
import { switchLocalePath } from '../lib/locale.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

const CYRILLIC = /[\u0400-\u04FF]/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const EN_BUZZWORDS = ['seamless', 'cutting-edge', 'empower', 'leverage'];
const PRODUCT_NAMES = /\b(Client Flow|Agent OS|Custom Architecture)\b/i;
const words = (value: string) => value.trim().split(/\s+/).length;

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

/**
 * Форма словаря без значений: одинаковые ключи и длины массивов в RU и EN.
 * Так перевод не может «потерять» пункт правил или вопрос FAQ.
 */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shape(child)]));
  }
  return typeof value;
}

const ru = PARTNER_COPY.ru;
const en = PARTNER_COPY.en;
const copySource = read('components/partners/partner-copy.ts');
const landingSource = read('components/partners/partner-landing.tsx');
const calculatorSource = read('components/partners/commission-calculator.tsx');
const ruPage = read('app/partners/page.tsx');
const enPage = read('app/en/partners/page.tsx');
const pricingSource = read('components/pricing/agent-os-pricing.tsx');

/* --------------------------- 1. Универсальность --------------------------- */

check('RU hero keeps the approved title', ru.hero.title === 'Одна ссылка. Весь каталог AI-агентов.', ru.hero.title);
check('EN hero makes the same promise', en.hero.title === 'One link. The whole AI-agent catalogue.', en.hero.title);
check(
  'no product names in the copy source',
  !PRODUCT_NAMES.test(copySource),
  copySource.match(PRODUCT_NAMES)?.[0] ?? '',
);
check(
  'no product names in the rendered RU strings',
  !PRODUCT_NAMES.test(JSON.stringify(ru)),
  JSON.stringify(ru).match(PRODUCT_NAMES)?.[0] ?? '',
);
check(
  'no product names in the rendered EN strings',
  !PRODUCT_NAMES.test(JSON.stringify(en)),
  JSON.stringify(en).match(PRODUCT_NAMES)?.[0] ?? '',
);
check(
  'no product names in the UI components',
  !PRODUCT_NAMES.test(landingSource) && !PRODUCT_NAMES.test(calculatorSource),
);
check(
  'the landing no longer imports the old product table',
  !landingSource.includes('partner-tiers') && !landingSource.includes('PARTNER_TRACKS'),
);
check('the legacy tier table is gone', !exists('lib/partner-tiers.ts'));
check(
  'the copy counts the offers instead of naming them',
  ru.hero.bullets.some((bullet) => bullet.includes(String(PARTNER_OFFERS.length))),
  ru.hero.bullets.join(' / '),
);

/* ------------------------- 2. Ставки и условия ---------------------------- */

check(
  'policy is 20% one-time / 25% subscription for 3 months',
  PARTNER_POLICY['one-time'].rate === 20 &&
    PARTNER_POLICY.subscription.rate === 25 &&
    PARTNER_POLICY.subscription.months === 3,
);
check(
  'RU hero promises both rates and the window',
  ru.hero.lead.includes('20% с разовых услуг') &&
    ru.hero.lead.includes('25% с подписок') &&
    ru.hero.lead.includes('3 месяца'),
  ru.hero.lead,
);
check(
  'EN hero promises both rates and the window',
  en.hero.lead.includes('20% on one-time services') &&
    en.hero.lead.includes('25% on subscriptions') &&
    en.hero.lead.includes('3 months'),
  en.hero.lead,
);
check(
  'terms show the rates as big numbers',
  ru.terms.oneTime.rate === '20%' &&
    ru.terms.subscription.rate === '25%' &&
    en.terms.oneTime.rate === '20%' &&
    en.terms.subscription.rate === '25%',
);
check(
  'terms explain the 3-month window',
  ru.terms.subscription.note.includes('3 месяца') && en.terms.subscription.note.includes('3 months'),
  ru.terms.subscription.note,
);
check(
  'terms example uses the biggest offer',
  ru.terms.example.includes('$10,000') && ru.terms.example.includes('$2,000'),
  ru.terms.example,
);
check(
  'attribution window is derived from the cookie constant',
  ru.terms.window.text.includes('30 дней') && en.terms.window.text.includes('30 days'),
  ru.terms.window.text,
);
check(
  'the program rules repeat the policy, not the product list',
  ru.terms.rules.some((rule) => rule.includes('20%')) &&
    ru.terms.rules.some((rule) => rule.includes('25%')) &&
    ru.terms.rules.every((rule) => !PRODUCT_NAMES.test(rule)),
);

/* ------------------------- 3. Каталог по категориям ----------------------- */

const groups = partnerOffersByCategory();
check(
  'catalog groups cover every offer',
  groups.reduce((sum, group) => sum + group.offers.length, 0) === PARTNER_OFFERS.length,
  String(groups.reduce((sum, group) => sum + group.offers.length, 0)),
);
check('catalog has no empty categories', groups.every((group) => group.offers.length > 0));
check(
  'every category has a label in both languages',
  groups.every((group) => Boolean(ru.catalog.categories[group.category]) && Boolean(en.catalog.categories[group.category])),
  groups.map((group) => group.category).join(','),
);
check(
  'category labels are complete and identical in RU/EN',
  Object.keys(ru.catalog.categories).length === 8 &&
    JSON.stringify(Object.keys(ru.catalog.categories)) === JSON.stringify(Object.keys(en.catalog.categories)),
);

const aeo = PARTNER_OFFERS.find((offer) => offer.id === 'aeo-auditor');
const support = PARTNER_OFFERS.find((offer) => offer.id === 'support-quality');
const enterprise = PARTNER_OFFERS.find((offer) => offer.id === 'enterprise');
if (!aeo || !support || !enterprise) throw new Error('offers are missing');

check(
  'price labels are localized',
  ru.catalog.priceLabel(aeo) === '$49 разово' &&
    en.catalog.priceLabel(aeo) === '$49 one-time' &&
    ru.catalog.priceLabel(support) === '$99/мес' &&
    en.catalog.priceLabel(support) === '$99/mo',
  `${ru.catalog.priceLabel(aeo)} / ${ru.catalog.priceLabel(support)}`,
);
check(
  'payout labels come from the policy',
  ru.catalog.payoutLabel(aeo) === 'вам $9.80' &&
    ru.catalog.payoutLabel(support) === 'вам $24.75/мес' &&
    en.catalog.payoutLabel(aeo) === 'you get $9.80',
  `${ru.catalog.payoutLabel(aeo)} / ${ru.catalog.payoutLabel(support)}`,
);
check('enterprise price label says "from"', ru.catalog.priceLabel(enterprise) === 'от $10,000');
check(
  'the growth note counts the catalogue',
  ru.catalog.growth.includes(String(PARTNER_OFFERS.length)),
  ru.catalog.growth,
);
check(
  'the landing renders categories from the shared helper',
  landingSource.includes('partnerOffersByCategory()') && landingSource.includes('groups.map'),
);
check(
  'the landing renders name, price and payout from the offer',
  landingSource.includes('offerName(offer, lang)') &&
    landingSource.includes('copy.catalog.priceLabel(offer)') &&
    landingSource.includes('copy.catalog.payoutLabel(offer)'),
);

/* --------------------------- 4. Калькулятор ------------------------------- */

check(
  'calculator uses a native select with optgroups',
  calculatorSource.includes('<select') && calculatorSource.includes('<optgroup'),
  'no Radix Select: only @radix-ui/react-dialog is installed',
);
check(
  'calculator uses a range slider for the client count',
  calculatorSource.includes('type="range"') && calculatorSource.includes('MAX_CLIENTS'),
);
check(
  'calculator computes the flow from the shared model',
  calculatorSource.includes('revenuePlan(') && calculatorSource.includes('partnerEarning('),
);
check(
  'calculator keeps the three KPIs',
  calculatorSource.includes('copy.calculator.firstMonth') &&
    calculatorSource.includes('copy.calculator.steady') &&
    calculatorSource.includes('copy.calculator.year'),
);
check(
  'the chart is a div bar row with an aria label',
  calculatorSource.includes('role="img"') &&
    calculatorSource.includes('chartAria') &&
    calculatorSource.includes('plan.months.map'),
);
check('results are announced politely', calculatorSource.includes('aria-live="polite"'));
check(
  'calculator labels every option through the copy dictionary',
  calculatorSource.includes('offerName(groupOffer, lang)') &&
    calculatorSource.includes('copy.catalog.categories'),
);
check(
  'formatUsd groups thousands and keeps cents',
  formatUsd(2000) === '$2,000' && formatUsd(39.8, { cents: true }) === '$39.80' && formatUsd(24.75, { cents: true }) === '$24.75',
);
check(
  'the RU math note shows the exact subscription arithmetic',
  ru.calculator.math({
    price: '$99',
    rate: 25,
    payout: '$24.75',
    clients: 5,
    months: 3,
    steady: '$371.25',
  }) === '$99 × 25% = $24.75/мес с клиента · 3 месяца окна · 5 клиентов в месяц = $371.25/мес',
);
check(
  'the RU math note drops the window for one-time services',
  ru.calculator.math({
    price: '$199',
    rate: 20,
    payout: '$39.80',
    clients: 5,
    months: 0,
    steady: '$199',
  }) === '$199 × 20% = $39.80 с клиента · 5 клиентов в месяц = $199/мес',
);
check(
  'steady hint explains the window',
  ru.calculator.steadyHint(3).includes('3 месяцев') &&
    ru.calculator.steadyHint(0).includes('один раз') &&
    ru.calculator.steadyHint(null).includes('пока клиент платит'),
);

/* ------------------------ 5. Копирайт и паритет --------------------------- */

check('RU and EN copy have the same shape', JSON.stringify(shape(ru)) === JSON.stringify(shape(en)));
check('RU copy is Russian', cyrillicIn(ru) !== null);
check('EN copy has no Cyrillic', cyrillicIn(en) === null, cyrillicIn(en) ?? '');
check(
  'EN copy has no banned buzzwords',
  EN_BUZZWORDS.every((word) => !JSON.stringify(en).toLowerCase().includes(word)),
  EN_BUZZWORDS.filter((word) => JSON.stringify(en).toLowerCase().includes(word)).join(', '),
);
check('RU copy has no emoji', !EMOJI.test(JSON.stringify(ru)));
check('EN copy has no emoji', !EMOJI.test(JSON.stringify(en)));
check(
  'hero CTAs fit the two-word limit',
  words(ru.hero.primaryCta) <= 2 &&
    words(en.hero.primaryCta) <= 2 &&
    words(ru.hero.secondaryCta) <= 2 &&
    words(en.hero.secondaryCta) <= 2,
  `${ru.hero.primaryCta} / ${en.hero.primaryCta}`,
);
check(
  'register submit fits the two-word limit',
  words(ru.register.submit) <= 2 && words(en.register.submit) <= 2,
);
check(
  'the audience targets digital agencies and SEO specialists',
  ru.audience.items.map((item) => item.title).join(' ') ===
    'Digital-агентствам SEO-специалистам Консультантам и интеграторам',
  ru.audience.items.map((item) => item.title).join(' '),
);
check(
  'the EN audience targets digital agencies and SEO specialists',
  en.audience.items.map((item) => item.title).join(' ') ===
    'Digital agencies SEO specialists Consultants and integrators',
  en.audience.items.map((item) => item.title).join(' '),
);

/* -------------------------- 6. Страницы и UI ------------------------------ */

check('RU page exists', exists('app/partners/page.tsx'));
check('EN page exists', exists('app/en/partners/page.tsx'));
check('shared landing exists', exists('components/partners/partner-landing.tsx'));
check('shared copy exists', exists('components/partners/partner-copy.ts'));

check('RU page renders the shared landing', ruPage.includes('<PartnerLanding lang="ru" />'));
check('EN page renders the shared landing', enPage.includes('<PartnerLanding lang="en" />'));
check(
  'both pages declare the ru/en hreflang pair',
  [ruPage, enPage].every(
    (source) =>
      /languages\s*:\s*\{[^}]*\bru\s*:\s*['"]\/partners['"]/.test(source) &&
      /[^}]*\ben\s*:\s*['"]\/en\/partners['"]/.test(source),
  ),
);
check('EN page keeps the shared header', enPage.includes('<SiteHeader'));
check('EN page keeps the English footer', enPage.includes('<SiteFooter lang="en"'));
check('EN page wraps the body in lang="en"', /\blang="en"/.test(enPage));
check('EN page declares an /en canonical path', /path\s*:\s*'\/en\/partners'/.test(enPage));
check(
  'landing owns the main landmark and the join anchor',
  landingSource.includes('id="main-content"') && landingSource.includes('id="join"'),
);
check(
  'landing passes the locale to the client components',
  landingSource.includes('<CommissionCalculator lang={lang} />') &&
    landingSource.includes('<PartnerRegisterForm lang={lang} />'),
);

/* ------------------- 6a. Партнёрский блок на /pricing -------------------- */

check(
  'pricing sells the partner programme under the Agent OS card',
  pricingSource.includes('partner-program-title') &&
    pricingSource.includes('Зарабатывайте на AEO') &&
    pricingSource.includes('20%') &&
    pricingSource.indexOf('<OsPurchaseCard />') < pricingSource.indexOf('partner-program-title'),
);
check(
  'pricing partner CTA points at the RU and EN partner landings',
  pricingSource.includes("partnerHref: '/partners'") &&
    pricingSource.includes("partnerHref: '/en/partners'") &&
    pricingSource.includes('partnerCta'),
);

/* ------------------------- 7. Токены и темы (RULES) ----------------------- */

for (const [name, source] of [
  ['landing', landingSource],
  ['calculator', calculatorSource],
  ['copy', copySource],
  ['pages', ruPage + enPage],
] as Array<[string, string]>) {
  check(`${name}: no HEX colours`, !/#[0-9a-fA-F]{3,8}/.test(source));
  check(`${name}: no dark: classes`, !source.includes('dark:'));
  check(`${name}: no text-white on ink`, !source.includes('text-white'));
}

/* --------------------- 8. Навигация, локаль, sitemap ---------------------- */

check('locale switch keeps /partners on the English twin', switchLocalePath('/partners/', 'en') === '/en/partners/', switchLocalePath('/partners/', 'en'));
check('locale switch handles /partners without a trailing slash', switchLocalePath('/partners', 'en') === '/en/partners/', switchLocalePath('/partners', 'en'));
check('locale switch returns from /en/partners to /partners', switchLocalePath('/en/partners/', 'ru') === '/partners/', switchLocalePath('/en/partners/', 'ru'));
check('locale route list includes /partners/', read('lib/locale.ts').includes("'/partners/'"));
check('sitemap pairs /partners with /en/partners', read('app/sitemap.ts').includes("ru: '/partners', en: '/en/partners'"));
check('EN footer links the partner programme', read('components/site-footer.tsx').includes("href: '/en/partners'"));
check('EN page registry includes the new page', read('tests/en-pages.test.mts').includes("'app/en/partners/page.tsx'"));

/* ------------------------------ 9. Документация -------------------------- */

const programDoc = read('docs/01-product/PARTNER_PROGRAM.md');
check(
  'partner docs describe the universal policy',
  programDoc.includes('20%') && programDoc.includes('25%') && programDoc.includes('3 месяца'),
);
check('partner docs point at the offers module', programDoc.includes('lib/partners/offers.ts'));
check('partner docs name the EN twin', programDoc.includes('/en/partners'));
check('components registry documents the shared landing', read('docs/ui/COMPONENTS.md').includes('components/partners/partner-landing.tsx'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
