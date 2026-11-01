// Партнёрские начисления: ставка по продукту, валюта выплаты, идемпотентность.
//
// Тест держит то, что нельзя проверять глазами в ревью, но легко сломать
// правкой ставки или курса:
//  - сетка 20/15/10 в биллинге совпадает с витриной (`lib/partner-tiers.ts`);
//  - платёж в лари приводится к долларам, а не считается долларом;
//  - платёж без продукта по-прежнему даёт 20% (старые договорённости);
//  - миграция 064 существует, попадает в бэкфилл «Сторожа миграций» и содержит
//    unique-индекс по `payment_id` — без него двойной вебхук платит дважды;
//  - крипто-вебхук создаёт начисление так же, как админская активация.
import { readFileSync } from 'node:fs';

import { COMMISSION_RATE, commissionAmount } from '../lib/affiliate.ts';
import {
  PARTNER_PRODUCTS,
  PARTNER_PRODUCT_LABEL,
  PARTNER_PRODUCT_RATE,
  commissionRateForProduct,
  isPartnerProduct,
  partnerProductOrNull,
} from '../lib/partners/products.ts';
import {
  DEFAULT_GEL_PER_USD,
  PAYOUT_CURRENCY,
  gelPerUsd,
  roundMoney,
  toPayoutUsd,
} from '../lib/partners/money.ts';
import { PARTNER_TRACKS } from '../lib/partner-tiers.ts';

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
 * Витрина (`lib/partner-tiers.ts`) и биллинг (`lib/partners/products.ts`) — два
 * разных файла про одни и те же деньги. Расхождение между ними означало бы, что
 * лендинг обещает не ту выплату, которую посчитает `createCommissionForPayment`.
 */
const trackRate = (id: 'clientflow' | 'agentos' | 'enterprise') =>
  PARTNER_TRACKS.find((track) => track.id === id)?.tiers[0].rate;
check('billing rate matches the landing: Client Flow', trackRate('clientflow') === PARTNER_PRODUCT_RATE.client_flow);
check('billing rate matches the landing: Agent OS', trackRate('agentos') === PARTNER_PRODUCT_RATE.agent_os);
check('billing rate matches the landing: Custom Architecture', trackRate('enterprise') === PARTNER_PRODUCT_RATE.custom_architecture);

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
 * Обещания лендинга: $200 за setup Client Flow, $20/мес за подписку, $750 за
 * пилот Agent OS, $10,000 за Custom Architecture. Считаем тем же кодом, что и
 * биллинг, — от суммы в USD и ставки продукта.
 */
const payoutFor = (amountUsd: number, product: keyof typeof PARTNER_PRODUCT_RATE) =>
  commissionAmount(amountUsd, PARTNER_PRODUCT_RATE[product]);

check('Client Flow setup: $1,000 × 20% = $200', payoutFor(1000, 'client_flow') === 200);
check('Client Flow subscription: $100 × 20% = $20', payoutFor(100, 'client_flow') === 20);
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

/* ----------------------------- 5. Проводка -------------------------------- */

const serverSrc = read('lib/partners/server.ts');
check('commission engine links the payment', serverSrc.includes('payment_id: paymentId'));
check('commission engine dedupes by payment', serverSrc.includes('supabaseCommissionByPaymentId'));
check('commission engine resolves the rate by product', serverSrc.includes('commissionRateForProduct'));
check('commission engine converts the currency', serverSrc.includes('toPayoutUsd'));
check('commission engine survives a missing migration', serverSrc.includes('commissionsHaveLedgerColumns') && serverSrc.includes('isMissingColumnError'));

const cryptoSrc = read('lib/payments/activate.ts');
check('crypto webhook creates a partner commission', cryptoSrc.includes('createCommissionForPayment'));
check('crypto webhook passes payment id (idempotency)', /paymentId,?\s*$/m.test(cryptoSrc) || cryptoSrc.includes('paymentId,'));
check('crypto webhook logs the commission to the audit trail', cryptoSrc.includes('partnerCommission'));

const planSrc = read('app/api/admin/accounts/plan/route.ts');
check('admin activation accepts a product', planSrc.includes('product: z.enum(PARTNER_PRODUCTS)'));
check('admin activation passes product and payment id', planSrc.includes('product: product ?? null') && planSrc.includes('paymentId: payment.id'));
check(
  'product ids in the API match the billing list',
  PARTNER_PRODUCTS.every((product) => planSrc.includes(product) || planSrc.includes('PARTNER_PRODUCTS')),
);

const dashboardSrc = read('components/partners/partner-dashboard.tsx');
check('dashboard derives rates from the billing module', dashboardSrc.includes('PARTNER_PRODUCT_RATE'));
check('dashboard no longer promises a flat 20%', !dashboardSrc.includes('начисляется {COMMISSION_RATE}%'));

const clientSrc = read('lib/admin/client.ts');
check('admin client accepts a product', clientSrc.includes('product?: PartnerProduct'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
