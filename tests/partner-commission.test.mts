// Партнёрские начисления: ставка по продукту, валюта выплаты, идемпотентность,
// окно подписки маркетплейса.
//
// Тест держит то, что нельзя проверять глазами в ревью, но легко сломать
// правкой ставки или курса:
//  - исторические 20/15/10 заморожены в биллинге: старые сделки нельзя
//    переоценить, даже если витрина их больше не продаёт;
//  - агенты маркетплейса платят по `PARTNER_POLICY` (20% разово, 25% × 3 мес), а
//    их названия и цены совпадают с карточками каталога — цифры не дублируются;
//  - связки — подписки с личной ставкой 20%: окно у них общее (3 мес), а
//    `rateOverride` меняет только процент, не условия окна;
//  - калькулятор (`revenuePlan`) считает поток, а не «средний MRR»;
//  - платёж в лари приводится к долларам, а не считается долларом;
//  - платёж без продукта по-прежнему даёт 20% (старые договорённости);
//  - миграция 064 существует, попадает в бэкфилл «Сторожа миграций» и содержит
//    unique-индекс по `payment_id` — без него двойной вебхук платит дважды;
//  - миграция 102 снимает закрытый список продуктов и добавляет окно подписки,
//    не переоценивая задним числом старые связки;
//  - крипто-вебхук создаёт начисление так же, как админская активация.
import { readFileSync } from 'node:fs';

import { COMMISSION_RATE, commissionAmount } from '../lib/affiliate.ts';
import {
  PARTNER_PRODUCTS,
  PARTNER_PRODUCT_LABEL,
  PARTNER_PRODUCT_RATE,
  commissionMonthsForProduct,
  commissionRateForProduct,
  isPartnerProduct,
  partnerProductOrNull,
} from '../lib/partners/products.ts';
import {
  PARTNER_OFFERS,
  PARTNER_POLICY,
  REFERRAL_COMMISSION_MONTHS,
  offerCommissionMonths,
  offerHref,
  offerModel,
  offerPrice,
  offerRate,
  partnerEarning,
  partnerModelRanges,
  partnerOfferById,
  partnerOffersByCategory,
  revenuePlan,
} from '../lib/partners/offers.ts';
import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import {
  DEFAULT_GEL_PER_USD,
  PAYOUT_CURRENCY,
  gelPerUsd,
  roundMoney,
  toPayoutUsd,
} from '../lib/partners/money.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* ------------------------ 1. Продукты и ставки ---------------------------- */

check(
  'products are the three programme tiers',
  PARTNER_PRODUCTS.join(',') === 'client_flow,agent_os,custom_architecture',
  PARTNER_PRODUCTS.join(','),
);
check(
  'rates are 20 / 15 / 10',
  PARTNER_PRODUCT_RATE.client_flow === 20 &&
    PARTNER_PRODUCT_RATE.agent_os === 15 &&
    PARTNER_PRODUCT_RATE.custom_architecture === 10,
);
check(
  'every product has a human label',
  PARTNER_PRODUCTS.every((product) => PARTNER_PRODUCT_LABEL[product].trim().length > 0),
);

check('known product accepted', isPartnerProduct('agent_os') && isPartnerProduct('client_flow'));
check('unknown product rejected', !isPartnerProduct('retainer') && !isPartnerProduct(null) && !isPartnerProduct(20));
check('partnerProductOrNull normalizes garbage', partnerProductOrNull('custom_architecture') === 'custom_architecture' && partnerProductOrNull('nope') === null);
check('rate without product falls back to 20%', commissionRateForProduct(null) === COMMISSION_RATE);
check('rate without product matches legacy constant', COMMISSION_RATE === 20);
check('rate for each product', PARTNER_PRODUCTS.every((product) => commissionRateForProduct(product) === PARTNER_PRODUCT_RATE[product]));

/**
 * Исторические ставки 20/15/10 заморожены в `PARTNER_PRODUCT_RATE` и проверяются
 * выше. Витрина давно не опирается на отдельную таблицу: страница продаёт
 * каталог и считает по `PARTNER_POLICY` (`lib/partners/offers.ts`), а старые
 * продукты остаются только в биллинге закрытых сделок.
 */

/* ------------------- 1.1. Агенты маркетплейса и политика ------------------ */

check(
  'policy: 20% on one-time services, 25% on subscriptions for 3 months',
  PARTNER_POLICY['one-time'].rate === 20 &&
    PARTNER_POLICY['one-time'].months === 0 &&
    PARTNER_POLICY.subscription.rate === 25 &&
    PARTNER_POLICY.subscription.months === 3,
  `${PARTNER_POLICY['one-time'].rate}/${PARTNER_POLICY.subscription.rate}`,
);
check('new referrals snapshot the 3-month window', REFERRAL_COMMISSION_MONTHS === 3, String(REFERRAL_COMMISSION_MONTHS));
check(
  'every offer id is a valid billing product',
  PARTNER_OFFERS.every((offer) => isPartnerProduct(offer.id)),
  PARTNER_OFFERS.filter((offer) => !isPartnerProduct(offer.id)).map((offer) => offer.id).join(','),
);
check(
  'every offer rate comes from the policy',
  PARTNER_OFFERS.every((offer) => commissionRateForProduct(offer.id) === offerRate(offer)),
);
check(
  'legacy products keep their frozen rates',
  commissionRateForProduct('agent_os') === 15 && commissionRateForProduct('custom_architecture') === 10,
);
check('unknown slug falls back to 20%', commissionRateForProduct('not-a-product') === COMMISSION_RATE);
check(
  'subscription products carry the 3-month window',
  commissionMonthsForProduct('support-quality') === 3,
  String(commissionMonthsForProduct('support-quality')),
);
check('one-time products have no window', commissionMonthsForProduct('legal-compliance') === null);
check(
  'legacy products keep lifetime rates without a window',
  commissionMonthsForProduct('client_flow') === null && commissionMonthsForProduct('agent_os') === null,
);

const offerById = (id: string) => {
  const found = PARTNER_OFFERS.find((offer) => offer.id === id);
  if (!found) throw new Error(`offer not found: ${id}`);
  return found;
};

check('audit pays 20% one-time ($199 → $39.80)', partnerEarning(offerById('legal-compliance')).oneTimeUsd === 39.8);
check('cheap audit stays honest ($49 → $9.80)', partnerEarning(offerById('aeo-auditor')).oneTimeUsd === 9.8);
check(
  'subscription pays 25% a month for three months ($99 → $24.75, $74.25 total)',
  partnerEarning(offerById('support-quality')).monthlyUsd === 24.75 &&
    partnerEarning(offerById('support-quality')).months === 3 &&
    partnerEarning(offerById('support-quality')).perClientUsd === 74.25,
);
check('enterprise pays $2,000 of a $10,000 contract', partnerEarning(offerById('enterprise')).oneTimeUsd === 2000);
check('enterprise is billed as a one-time payout', offerModel(offerById('enterprise')) === 'one-time');
check(
  'catalog offers link to the marketplace by slug',
  offerHref(offerById('aeo-auditor')) === '/marketplace/?q=aeo-auditor',
  offerHref(offerById('aeo-auditor')),
);
check('enterprise links to its own landing', offerHref(offerById('enterprise')) === '/enterprise/');

/**
 * Связки — подписки со ставкой 20% по решению владельца: это исключение из
 * политики 25%, поэтому процент задан `rateOverride`. Окно при этом берётся из
 * `PARTNER_POLICY.subscription.months`, а не из личной ставки, и остаётся общим —
 * три месяца. Иначе связка незаметно стала бы «пожизненной».
 */
const bundleAi = partnerOfferById('bundle-ai-visibility');
const bundleSales = partnerOfferById('bundle-sales-team');
if (!bundleAi || !bundleSales) throw new Error('bundle offers are missing');

check(
  'bundle AI visibility pays 20% a month for three months ($252.45 → $50.49, $151.47 total)',
  offerRate(bundleAi) === 20 &&
    offerCommissionMonths(bundleAi) === 3 &&
    partnerEarning(bundleAi).monthlyUsd === 50.49 &&
    partnerEarning(bundleAi).perClientUsd === 151.47,
  `${offerRate(bundleAi)}%/${offerCommissionMonths(bundleAi)}mo`,
);
check(
  'bundle sales team pays 20% a month for three months ($337.45 → $67.49, $202.47 total)',
  offerRate(bundleSales) === 20 &&
    offerCommissionMonths(bundleSales) === 3 &&
    partnerEarning(bundleSales).monthlyUsd === 67.49 &&
    partnerEarning(bundleSales).perClientUsd === 202.47,
  `${offerRate(bundleSales)}%/${offerCommissionMonths(bundleSales)}mo`,
);

/**
 * Названия и цены позиций — из карточки каталога. Расхождение значит, что
 * партнёрка обещает одну цену, а витрина продаёт другую.
 */
const seedBySlug = new Map(MARKETPLACE_SEED.map((item) => [item.slug, item]));
const catalogOffers = PARTNER_OFFERS.filter((offer) => seedBySlug.has(offer.id));
check('all catalog offers exist in the marketplace seed', catalogOffers.length === 10, String(catalogOffers.length));
check(
  'offer names match the catalog',
  catalogOffers.every((offer) => {
    const seed = seedBySlug.get(offer.id);
    return seed?.copy.ru.name === offer.name.ru && seed?.copy.en.name === offer.name.en;
  }),
  catalogOffers
    .filter((offer) => {
      const seed = seedBySlug.get(offer.id);
      return !(seed?.copy.ru.name === offer.name.ru && seed?.copy.en.name === offer.name.en);
    })
    .map((offer) => offer.id)
    .join(','),
);
check(
  'offer prices match the Standard catalog tier',
  catalogOffers.every((offer) => {
    const seed = seedBySlug.get(offer.id);
    const standard = seed?.tiers.find((tier) => tier.tier === 'standard');
    return standard?.priceUsd === offerPrice(offer);
  }),
  catalogOffers
    .filter((offer) => {
      const seed = seedBySlug.get(offer.id);
      return seed?.tiers.find((tier) => tier.tier === 'standard')?.priceUsd !== offerPrice(offer);
    })
    .map((offer) => offer.id)
    .join(','),
);

const groups = partnerOffersByCategory();
check('every offer belongs to a visible category', groups.reduce((sum, group) => sum + group.offers.length, 0) === PARTNER_OFFERS.length);
check('empty categories are not rendered', groups.every((group) => group.offers.length > 0));

const ranges = partnerModelRanges();
check('the ladder advertises two payment models', ranges.length === 2 && ranges[0].model === 'one-time' && ranges[1].model === 'subscription');
check(
  'one-time range is $9.80–$2,000',
  ranges[0].minUsd === 9.8 && ranges[0].maxUsd === 2000,
  `${ranges[0].minUsd}–${ranges[0].maxUsd}`,
);
check(
  'subscription range is $19.75–$67.49 a month',
  ranges[1].minUsd === 19.75 && ranges[1].maxUsd === 67.49,
  `${ranges[1].minUsd}–${ranges[1].maxUsd}`,
);

/* --------------------- 1.2. Калькулятор: денежный поток ------------------- */

const auditEarning = partnerEarning(offerById('legal-compliance'));
const auditPlan = revenuePlan(auditEarning, 5);
check('one-time income is flat', auditPlan.firstMonthUsd === 199 && auditPlan.steadyMonthlyUsd === 199);
check('five audits a month pay $2,388 a year', auditPlan.totalUsd === 2388, String(auditPlan.totalUsd));

const subEarning = partnerEarning(offerById('support-quality'));
const subPlan = revenuePlan(subEarning, 5);
check(
  'subscription ramps 1 → 2 → 3 cohorts',
  subPlan.months[0] === 123.75 && subPlan.months[1] === 247.5 && subPlan.months[2] === 371.25,
  subPlan.months.slice(0, 3).join(','),
);
check('subscription plateaus at the window', subPlan.steadyMonthlyUsd === 371.25 && subPlan.months[11] === 371.25);
check('subscription pays $4,083.75 over 12 months', subPlan.totalUsd === 4083.75, String(subPlan.totalUsd));

const lifetimePlan = revenuePlan({ oneTimeUsd: 0, monthlyUsd: 24.75, months: null }, 5);
check('lifetime window keeps growing', lifetimePlan.months[11] === 1485 && lifetimePlan.totalUsd === 9652.5);

check(
  'zero clients produce zero income',
  revenuePlan(subEarning, 0).totalUsd === 0 && revenuePlan(subEarning, Number.NaN).totalUsd === 0,
);

/* ---------------------------- 2. Валюта выплаты --------------------------- */

check('payout currency is USD', PAYOUT_CURRENCY === 'USD');
check('dollar payment stays dollar', toPayoutUsd(1000, 'USD').amount === 1000);
check('defaults to USD when currency is missing', toPayoutUsd(750).amount === 750);
check(
  'rounding is to cents',
  toPayoutUsd(33.333, 'USD').amount === 33.33 && roundMoney(6.666) === 6.67,
);

delete process.env.MONO_GEL_PER_USD;
check('default GEL rate is 2.70', gelPerUsd() === 2.7 && DEFAULT_GEL_PER_USD === 2.7);
check('270 GEL is 100 USD at the default rate', toPayoutUsd(270, 'GEL').amount === 100);
check('99 GEL is 36.67 USD, not 99', toPayoutUsd(99, 'GEL').amount === 36.67);

const gelPayout = toPayoutUsd(270, 'GEL');
check(
  'GEL payment keeps its source amount and currency',
  gelPayout.sourceAmount === 270 &&
    gelPayout.sourceCurrency === 'GEL' &&
    gelPayout.currency === 'USD' &&
    gelPayout.rate === 2.7,
);

process.env.MONO_GEL_PER_USD = '3';
check('env rate overrides the default', gelPerUsd() === 3 && toPayoutUsd(300, 'GEL').amount === 100);
process.env.MONO_GEL_PER_USD = '2,5';
check('comma decimal separator accepted', gelPerUsd() === 2.5);
process.env.MONO_GEL_PER_USD = '0';
check('zero rate falls back instead of dividing by zero', gelPerUsd() === DEFAULT_GEL_PER_USD);
process.env.MONO_GEL_PER_USD = 'abc';
check('garbage rate falls back', gelPerUsd() === DEFAULT_GEL_PER_USD);
delete process.env.MONO_GEL_PER_USD;

check('zero and negative payments produce no payout', toPayoutUsd(0, 'USD').amount === 0 && toPayoutUsd(-10, 'USD').amount === 0);

/* --------------------------- 3. Суммы начислений -------------------------- */

/**
 * Обещания лендинга: $200 за setup Client Flow, $60/мес за подписку, $750 за
 * пилот Agent OS, $10,000 за Custom Architecture. Считаем тем же кодом, что и
 * биллинг, — от суммы в USD и ставки продукта.
 */
const payoutFor = (amountUsd: number, product: keyof typeof PARTNER_PRODUCT_RATE) =>
  commissionAmount(amountUsd, PARTNER_PRODUCT_RATE[product]);

check('Client Flow setup: $1,000 × 20% = $200', payoutFor(1000, 'client_flow') === 200);
check('Client Flow subscription: $300 × 20% = $60', payoutFor(300, 'client_flow') === 60);
check('Agent OS pilot: $5,000 × 15% = $750', payoutFor(5000, 'agent_os') === 750);
check('Custom Architecture: $100,000 × 10% = $10,000', payoutFor(100_000, 'custom_architecture') === 10_000);

// Платёж в лари: сначала курс, потом ставка. 5 000 ₾ / 2.7 = $1,851.85, 15% = $277.78.
const gelContract = toPayoutUsd(5000, 'GEL').amount;
check('GEL contract is converted before the rate is applied', commissionAmount(gelContract, PARTNER_PRODUCT_RATE.agent_os) === 277.78);

/* ------------------------ 4. Схема и идемпотентность ---------------------- */

const migration = read('supabase/migrations/064_partner_commission_products.sql');
check('migration adds product', migration.includes('add column if not exists product'));
check('migration adds rate', migration.includes('add column if not exists rate'));
check('migration adds currency', migration.includes('add column if not exists currency'));
check('migration adds source_amount/source_currency', migration.includes('source_amount') && migration.includes('source_currency'));
check('migration adds payment_id', migration.includes('add column if not exists payment_id'));
check('payment_id is unique (idempotency)', /create unique index if not exists commissions_payment_id_key\s+on public\.commissions \(payment_id\)/.test(migration));
check('product has a closed list constraint', migration.includes("'client_flow', 'agent_os', 'custom_architecture'"));
check('migration is idempotent', migration.includes('if not exists') && migration.includes('do $$'));
check('migration writes itself to the ledger', migration.includes("values ('064', '064_partner_commission_products')"));

const ledger = read('supabase/migrations/042_migration_guardian.sql');
check('migration guardian backfills 064', ledger.includes("'064_partner_commission_products'"));

/**
 * 102: продукт начисления — slug маркетплейса, плюс окно подписки. Проверяем
 * ровно три вещи, которые нельзя «почти» сделать: снятие старого CHECK по
 * точному имени, nullable-колонка (иначе старым связкам обрежут пожизненные 20%)
 * и самозапись в журнал.
 */
const marketplaceMigration = read('supabase/migrations/102_partner_marketplace_commissions.sql');
check(
  '102 drops the closed product list by exact name',
  marketplaceMigration.includes('drop constraint if exists commissions_product_check'),
);
check(
  '102 accepts slug products',
  marketplaceMigration.includes("product ~ '^[a-z0-9][a-z0-9_-]{2,63}$'"),
);
check(
  '102 adds the subscription window as a nullable column',
  marketplaceMigration.includes('add column if not exists commission_months integer'),
);
check(
  '102 does not rewrite legacy referrals',
  !/update\s+public\.referrals/i.test(marketplaceMigration) &&
    !/commission_months\s+integer\s+not\s+null\s+default\s+3/i.test(marketplaceMigration),
);
check(
  '102 is idempotent and writes itself to the ledger',
  marketplaceMigration.includes('if not exists') &&
    marketplaceMigration.includes("values ('102', '102_partner_marketplace_commissions')"),
);
check(
  'migration guardian backfills 102',
  ledger.includes("'102_partner_marketplace_commissions'"),
);

/* ----------------------------- 5. Проводка -------------------------------- */

const serverSrc = read('lib/partners/server.ts');
check('commission engine links the payment', serverSrc.includes('payment_id: paymentId'));
check('commission engine dedupes by payment', serverSrc.includes('supabaseCommissionByPaymentId'));
check('commission engine resolves the rate by product', serverSrc.includes('commissionRateForProduct'));
check('commission engine converts the currency', serverSrc.includes('toPayoutUsd'));
check('commission engine survives a missing migration', serverSrc.includes('commissionsHaveLedgerColumns') && serverSrc.includes('isMissingColumnError'));
check(
  'commission engine applies the subscription window',
  serverSrc.includes('commissionMonthsForProduct') && serverSrc.includes('supabaseCommissionCount'),
);
check(
  'commission engine snapshots the window for new referrals',
  serverSrc.includes('REFERRAL_COMMISSION_MONTHS') && serverSrc.includes('commission_months'),
);

const cryptoSrc = read('lib/payments/activate.ts');
check('crypto webhook creates a partner commission', cryptoSrc.includes('createCommissionForPayment'));
check('crypto webhook passes payment id (idempotency)', /paymentId,?\s*$/m.test(cryptoSrc) || cryptoSrc.includes('paymentId,'));
check('crypto webhook logs the commission to the audit trail', cryptoSrc.includes('partnerCommission'));

// Маркетплейс: покупка агента/связки тоже должна приносить партнёру комиссию.
// До этой правки grantMarketplaceOrder писал payments, но не вызывал движок
// начислений: партнёрская программа на витрине была обещанием без выплаты.
const marketplaceActivateSrc = read('lib/marketplace/activate.ts');
check(
  'marketplace grant creates a partner commission',
  marketplaceActivateSrc.includes('createCommissionForPayment'),
);
check(
  'marketplace grant passes the payment id (idempotency)',
  marketplaceActivateSrc.includes('paymentId,'),
);
check(
  'marketplace grant passes the product slug',
  marketplaceActivateSrc.includes('product: input.productSlug'),
);
check(
  'marketplace grant logs the commission to the audit trail',
  marketplaceActivateSrc.includes('partnerCommission'),
);

const planSrc = read('app/api/admin/accounts/plan/route.ts');
check('admin activation validates the product against the billing list', planSrc.includes('refine(isPartnerProduct'));
check('admin activation labels products through the shared helper', planSrc.includes('partnerProductLabel('));
check('admin activation passes product and payment id', planSrc.includes('product: product ?? null') && planSrc.includes('paymentId: payment.id'));

const dialogSrc = read('components/admin/activate-plan-dialog.tsx');
check('admin dropdown offers every program product', dialogSrc.includes('PARTNER_PRODUCT_OPTIONS'));

const dashboardSrc = read('components/partners/partner-dashboard.tsx');
check('dashboard derives rates from the billing module', dashboardSrc.includes('commissionRateForProduct'));
check('dashboard no longer promises a flat 20%', !dashboardSrc.includes('начисляется {COMMISSION_RATE}%'));

const clientSrc = read('lib/admin/client.ts');
check('admin client accepts a product', clientSrc.includes('product?: PartnerProduct'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
