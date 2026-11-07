// Marketplace checkout: скидка считается на сервере, ручной счёт создаётся,
// счета не переиспользуются между разными заказами.
//
// Тест работает без Supabase и без сети: файловые сторы в temp-каталоге,
// BlockBee не вызывается (крипто-ветка проверяется на отказе METHOD_CONFLICT —
// до обращения к провайдеру). Так проверяется именно логика checkout-а.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-checkout-'));
process.env.MONO_MARKETPLACE_ORDERS_STORE = join(dir, 'orders.json');
process.env.MONO_MARKETPLACE_INSTALLS_STORE = join(dir, 'installs.json');
process.env.MONO_PAYMENT_INTENTS_STORE = join(dir, 'intents.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
process.env.PAYMENTS_WEBHOOK_NONCE_SECRET = 'test-checkout-secret';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.BLOCKBEE_API_KEY;
delete process.env.MARKETPLACE_BANK_RECIPIENT;
delete process.env.MARKETPLACE_BANK_IBAN;
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;

const { CheckoutError, previewPromo, quoteAgentPayment, startAgentCheckout } = await import(
  '../lib/marketplace/checkout.ts'
);
const { normalizePromoCode, resolvePromo } = await import('../lib/marketplace/promos.ts');
const { listCatalog } = await import('../lib/marketplace/catalog.ts');
const { createMarketplaceOrder, findOrderById } = await import('../lib/marketplace/orders.ts');
const { createPaymentIntent, findIntentById, findReusableIntent } = await import(
  '../lib/payments/intents.ts'
);
const { createPaymentToken } = await import('../lib/payments/blockbee.ts');
const { formatUsdCents } = await import('../lib/marketplace/catalog-ui.ts');
const { marketplaceCopy } = await import('../components/marketplace/copy.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  /* ------------------------------- промокод -------------------------------- */

  check('promo code is normalized', normalizePromoCode('  dental50 ') === 'DENTAL50');
  check('empty promo code is rejected', normalizePromoCode(undefined) === '');

  const half = resolvePromo({ code: 'DENTAL50', priceUsd: 99, tier: 'standard' });
  check(
    'DENTAL50 takes 50% off',
    half.ok && half.percent === 50 && half.discountUsd === 49.5 && half.amountUsd === 49.5,
    half.ok ? `${half.discountUsd}` : half.reason,
  );

  const unknown = resolvePromo({ code: 'NOPE', priceUsd: 99, tier: 'standard' });
  check('unknown promo code is rejected', !unknown.ok && unknown.reason === 'unknown');

  const direct = quoteAgentPayment({ priceUsd: 99, tier: 'standard', promoCode: 'DENTAL50' });
  check(
    'quote applies the promo on the server',
    direct.ok && direct.quote.amountUsd === 49.5 && direct.quote.discountUsd === 49.5,
  );

  const noPromo = quoteAgentPayment({ priceUsd: 99, tier: 'standard' });
  check(
    'quote without promo keeps the catalog price',
    noPromo.ok && noPromo.quote.amountUsd === 99 && noPromo.quote.promoCode === null,
  );

  const badQuote = quoteAgentPayment({ priceUsd: 99, tier: 'standard', promoCode: 'NOPE' });
  check('quote rejects an unknown promo', !badQuote.ok && badQuote.reason === 'unknown');

  check('money is formatted with cents', formatUsdCents(49.5) === '$49.50');

  /* -------------------------------- каталог --------------------------------- */

  const catalog = await listCatalog({ includeDraft: true, includeInactive: true });
  const productA = catalog.find((item) => item.slug === 'ax-designer') ?? null;
  const productB = catalog.find((item) => item.slug === 'support-quality') ?? null;
  check('seed catalog has AX product', productA !== null);
  check('seed catalog has a second product', productB !== null);

  /*
   * Интеграционная часть требует Supabase: после 105 файлового стора заказов
   * больше нет (fail closed). В CI без базы она пропускается; прогон с базой —
   * MARKETPLACE_DB_TESTS=1.
   */
  if (process.env.MARKETPLACE_DB_TESTS === '1') {
  const accountId = 'acc-checkout';
  const createdA = await createMarketplaceOrder({
    accountId,
    productId: productA?.id ?? '',
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 99,
    termDays: 30,
  });
  const createdB = await createMarketplaceOrder({
    accountId,
    productId: productB?.id ?? '',
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 99,
    termDays: 30,
  });
  check('two different products make two different orders', createdA.order.id !== createdB.order.id);

  const preview = await previewPromo({
    accountId,
    productSlug: 'ax-designer',
    tier: 'standard',
    code: 'dental50',
  });
  check(
    'promo preview is computed by the server',
    preview.ok && preview.discountUsd === 49.5 && preview.amountUsd === 49.5,
  );

  /* ------------------------- ручной счёт и скидка --------------------------- */

  const invoice = await startAgentCheckout({
    accountId,
    orderId: createdA.order.id,
    method: 'manual',
    promoCode: 'DENTAL50',
  });

  check('manual invoice is created', invoice.method === 'manual' && Boolean(invoice.bank));
  check('manual invoice uses the discounted amount', invoice.amountUsd === 49.5);
  check('manual invoice stores the discount', invoice.discountUsd === 49.5);
  check('manual invoice stores the promo code', invoice.promoCode === 'DENTAL50');
  check(
    'manual invoice carries the order reference',
    Boolean(invoice.bank?.reference.startsWith('MKT-')),
    invoice.bank?.reference ?? '',
  );

  const storedA = await findOrderById(createdA.order.id);
  check('order is pending payment', storedA?.status === 'pending_payment');
  check('order provider is manual', storedA?.provider === 'manual');
  check('order amount is discounted', storedA?.amountUsd === 49.5);
  check('order stores the discount', storedA?.discountUsd === 49.5);
  check('order stores the promo code', storedA?.promoCode === 'DENTAL50');
  check(
    'order stores the bank reference',
    storedA?.providerPaymentId === invoice.bank?.reference,
  );

  const repeat = await startAgentCheckout({
    accountId,
    orderId: createdA.order.id,
    method: 'manual',
    promoCode: 'DENTAL50',
  });
  check(
    'repeated pay returns the same manual invoice',
    repeat.bank?.reference === invoice.bank?.reference && repeat.amountUsd === invoice.amountUsd,
  );

  const invoiceB = await startAgentCheckout({
    accountId,
    orderId: createdB.order.id,
    method: 'manual',
  });
  check(
    'a different order gets a different reference',
    invoiceB.bank?.reference !== invoice.bank?.reference,
  );

  let rejected: CheckoutError | null = null;
  try {
    await startAgentCheckout({
      accountId,
      orderId: createdB.order.id,
      method: 'blockbee',
    });
  } catch (error) {
    rejected = error instanceof CheckoutError ? error : null;
  }
  check(
    'switching to crypto after a manual invoice is refused',
    rejected?.code === 'METHOD_CONFLICT' && rejected.status === 409,
    rejected?.code ?? 'no error',
  );

  let wrongPromo: CheckoutError | null = null;
  const productC = catalog.find((item) => item.slug === 'content-agent') ?? null;
  const freshOrder = await createMarketplaceOrder({
    accountId,
    productId: productC?.id ?? '',
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 79,
    termDays: 30,
  });
  try {
    await startAgentCheckout({
      accountId,
      orderId: freshOrder.order.id,
      method: 'manual',
      promoCode: 'NOPE',
    });
  } catch (error) {
    wrongPromo = error instanceof CheckoutError ? error : null;
  }
  check(
    'unknown promo is rejected at pay time',
    wrongPromo?.code === 'PROMO_REJECTED' && wrongPromo.status === 422,
    wrongPromo?.code ?? 'no error',
  );

  let foreign: CheckoutError | null = null;
  try {
    await startAgentCheckout({
      accountId: 'another-account',
      orderId: createdA.order.id,
      method: 'manual',
    });
  } catch (error) {
    foreign = error instanceof CheckoutError ? error : null;
  }
  check(
    'another account cannot pay someone else’s order',
    foreign?.code === 'ORDER_NOT_FOUND' && foreign.status === 404,
    foreign?.code ?? 'no error',
  );

  /* ------------------- интенты не переиспользуются между заказами ----------- */

  const tokenA = createPaymentToken({
    accountId,
    planId: 'agent',
    productId: productA?.id ?? '',
    tier: 'standard',
    orderId: createdA.order.id,
    amountUsd: 49.5,
  });
  const tokenB = createPaymentToken({
    accountId,
    planId: 'agent',
    productId: productB?.id ?? '',
    tier: 'standard',
    orderId: createdB.order.id,
    amountUsd: 99,
  });

  const intentA = await createPaymentIntent({
    token: tokenA,
    accountId,
    planId: 'agent',
    productId: productA?.id ?? '',
    tier: 'standard',
    coin: 'trc20_usdt',
    addressIn: 'TAddressA1111111111111111111111111',
    amountUsd: 49.5,
  });
  const intentB = await createPaymentIntent({
    token: tokenB,
    accountId,
    planId: 'agent',
    productId: productB?.id ?? '',
    tier: 'standard',
    coin: 'trc20_usdt',
    addressIn: 'TAddressB2222222222222222222222222',
    amountUsd: 99,
  });

  const foundA = await findIntentById(intentA.id);
  const foundB = await findIntentById(intentB.id);
  check('intent is found by id', foundA?.id === intentA.id && foundB?.id === intentB.id);
  check(
    'different orders keep different addresses',
    foundA?.addressIn !== foundB?.addressIn,
    `${foundA?.addressIn} / ${foundB?.addressIn}`,
  );
  check(
    'agent intents are never reused across orders',
    (await findReusableIntent(accountId, 'agent', 25 * 60 * 1000, {
      productId: productA?.id,
      tier: 'standard',
    })) === null,
  );

  } else {
    console.log('skip  store integration (set MARKETPLACE_DB_TESTS=1 with Supabase)');
  }

  /* ------------------------------ словарь/файлы ----------------------------- */

  const ru = marketplaceCopy('ru');
  const en = marketplaceCopy('en');
  check('checkout CTA is «Оплатить»', ru.checkout.pay === 'Оплатить');
  check('checkout CTA is one word in EN', en.checkout.pay === 'Pay');
  check(
    'the three-word label never returns',
    !JSON.stringify(ru).includes('Перейти к оплате') && !JSON.stringify(en).includes('Proceed to pay'),
  );
  check(
    'checkout dictionary has all money labels',
    Boolean(ru.checkout.subtotal && ru.checkout.total && ru.checkout.promoApply),
  );

  const payRoute = read('app/api/marketplace/orders/[id]/pay/route.ts');
  check('pay route delegates to checkout lib', payRoute.includes('startAgentCheckout'));
  check('pay route takes only method and promo', payRoute.includes('method: z.enum') && payRoute.includes('promoCode'));
  check('pay route rejects unknown body fields', payRoute.includes('.strict()'));
  check('pay route requires a session', payRoute.includes('accountByToken'));

  const promoRoute = read('app/api/marketplace/promo/route.ts');
  check('promo route is server-validated', promoRoute.includes('previewPromo'));
  check('promo route requires a session', promoRoute.includes('accountByToken'));

  const modal = read('components/marketplace/checkout-modal.tsx');
  check('modal takes the CTA label from the dictionary', modal.includes('copy.checkout.pay'));
  check(
    'modal is one glass surface with four steps',
    modal.includes('size="wide"') &&
      modal.includes('tone="glass"') &&
      modal.includes("'overview' | 'checkout' | 'invoice' | 'done'"),
  );

  const promoLib = read('lib/marketplace/promos.ts');
  check('DENTAL50 lives on the server', promoLib.includes("code: 'DENTAL50'") && promoLib.includes('percent: 50'));
  check(
    'promo rules stay out of the client modal',
    !modal.includes('DENTAL50') && !read('components/marketplace/promo-code-field.tsx').includes('DENTAL50'),
  );

  const migration = read('supabase/migrations/087_marketplace_promo.sql');
  check(
    'migration stores promo and discount',
    migration.includes('promo_code') && migration.includes('discount_usd'),
  );
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
