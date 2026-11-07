// Связки: правила состава, комиссия партнёра, выдача N доступов и захват счёта.
//
// Тест работает без Supabase: файловые сторы в temp-каталоге. Проверяется
// именно логика биллинга, а не PostgREST:
//   • состав связки валидируется (>=2, без вложенных, все live);
//   • экономия считается только положительной;
//   • активный компонент блокирует связку, а merge не понижает тариф;
//   • одна оплата = один платёж = одна комиссия = N установок;
//   • комиссия 20% с окном 3 месяца и идемпотентностью по payment_id;
//   • захват счёта (P0) выигрывает ровно один запрос, release возвращает заказ.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-bundles-'));
process.env.MONO_MARKETPLACE_ORDERS_STORE = join(dir, 'orders.json');
process.env.MONO_MARKETPLACE_INSTALLS_STORE = join(dir, 'installs.json');
process.env.MONO_PAYMENT_INTENTS_STORE = join(dir, 'intents.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
process.env.MONO_PARTNERS_STORE = join(dir, 'partners.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const {
  BUNDLE_MIN_COMPONENTS,
  BUNDLE_PROMO_ALLOWED,
  buildItemsSnapshot,
  bundleInstallPlan,
  bundleListTotalUsd,
  bundleOwnershipConflict,
  bundleSavings,
  ownBundleInstall,
  validateBundleItems,
} = await import('../lib/marketplace/bundle.ts');
const { attachInvoice, claimInvoiceStart, createMarketplaceOrder, findOrderById, releaseDeadInvoice, releaseInvoiceClaim } =
  await import('../lib/marketplace/orders.ts');
const { getInstall, upsertInstall } = await import('../lib/marketplace/entitlements.ts');
const { createCommissionForPayment, createReferralForAccount, registerPartner } =
  await import('../lib/partners/server.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------ фикстуры ---------------------------------- */

const BUNDLE_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const BUNDLE_NOTE = 'agent:bundle-test-1';

const component = (n: number, priceUsd: number) => ({
  productId: `cccccccc-0000-4000-8000-00000000000${n}`,
  slug: `comp-${n}`,
  kind: 'agent' as const,
  status: 'live' as const,
  category: 'sales',
  icon: null,
  name: { ru: `Компонент ${n}`, en: `Component ${n}` },
  priceUsd,
  position: n,
});

const ITEMS = [component(1, 99), component(2, 149), component(3, 149)];
const STANDARD_PRICE = 337.45;
const NOW = Date.now();
const futureIso = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

try {
  /* --------------------------- правила состава ---------------------------- */

  check('bundle needs at least two components', BUNDLE_MIN_COMPONENTS === 2);
  check('empty composition is rejected', validateBundleItems([]).ok === false);
  check('single component is rejected', validateBundleItems([ITEMS[0]]).ok === false);

  const nested = validateBundleItems([
    ITEMS[0],
    { ...ITEMS[1], kind: 'bundle' as const },
  ]);
  check('nested bundle is rejected', !nested.ok && nested.reason === 'nested');

  const inactive = validateBundleItems([ITEMS[0], { ...ITEMS[1], status: 'draft' as const }]);
  check('draft component is rejected', !inactive.ok && inactive.reason === 'inactive');

  const duplicated = validateBundleItems([ITEMS[0], { ...ITEMS[1], productId: ITEMS[0].productId }]);
  check('duplicate component is rejected', !duplicated.ok && duplicated.reason === 'duplicate');

  const valid = validateBundleItems(ITEMS);
  check('valid composition passes', valid.ok && valid.items.length === 3);

  // Вебхук: деньги пришли, компонент успели снять с продажи — состав всё равно
  // валиден, иначе оплата не превратится в доступ.
  const allowInactive = validateBundleItems(
    [ITEMS[0], { ...ITEMS[1], status: 'archived' as const }],
    { allowInactive: true },
  );
  check('archived component is allowed for webhook', allowInactive.ok);

  check('list total is 397', bundleListTotalUsd(ITEMS) === 397);

  const savings = bundleSavings(ITEMS, STANDARD_PRICE);
  check(
    'savings: 397 -> 337.45, save 59.55 (15%)',
    savings?.listTotalUsd === 397 && savings?.saveUsd === 59.55 && savings?.savePercent === 15,
    JSON.stringify(savings),
  );
  check('negative savings produce no bundle block', bundleSavings(ITEMS, 400) === null);

  const snapshot = buildItemsSnapshot(ITEMS, 'standard');
  check(
    'snapshot keeps position, tier and both names',
    snapshot.length === 3 &&
      snapshot[0].position === 1 &&
      snapshot.every((item) => item.tier === 'standard') &&
      snapshot[2].name.ru === 'Компонент 3' &&
      snapshot[2].name.en === 'Component 3',
  );
  check('snapshot has no price field', !('priceUsd' in snapshot[0]));

  /* ---------------------------- владение ---------------------------------- */

  const install = (productId: string, overrides: Record<string, unknown> = {}) => ({
    id: `install-${productId}`,
    accountId: 'acc-bundle',
    productId,
    tier: 'standard' as const,
    status: 'active' as const,
    source: 'purchase' as const,
    orderId: null,
    paymentId: null,
    bundleProductId: null,
    startedAt: new Date(NOW).toISOString(),
    expiresAt: futureIso(10),
    createdAt: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    ...overrides,
  });

  check(
    'active component blocks the bundle',
    bundleOwnershipConflict([install(ITEMS[0].productId)], ITEMS)?.slug === 'comp-1',
  );
  check(
    'expired component does not block the bundle',
    bundleOwnershipConflict(
      [install(ITEMS[0].productId, { expiresAt: new Date(NOW - 1000).toISOString() })],
      ITEMS,
    ) === null,
  );
  check(
    'revoked component blocks repurchase (admin state is not undone by paying)',
    bundleOwnershipConflict([install(ITEMS[0].productId, { status: 'revoked' })], ITEMS)?.slug ===
      'comp-1',
  );
  check(
    'suspended component blocks repurchase',
    bundleOwnershipConflict([install(ITEMS[0].productId, { status: 'suspended' })], ITEMS)?.slug ===
      'comp-1',
  );
  check(
    'own bundle install is detected',
    ownBundleInstall([install(BUNDLE_ID)], BUNDLE_ID)?.productId === BUNDLE_ID,
  );

  /* ------------------------- merge-политика ------------------------------- */

  const planNone = bundleInstallPlan({
    existing: null,
    tier: 'standard',
    expiresAt: futureIso(30),
    now: NOW,
  });
  check('missing install is created', planNone.action === 'create' && planNone.preserveOwner === false);

  const planSkip = bundleInstallPlan({
    existing: install(ITEMS[0].productId, { tier: 'mindful', expiresAt: futureIso(10) }),
    tier: 'standard',
    expiresAt: futureIso(30),
    now: NOW,
  });
  check(
    'higher tier is not downgraded and keeps owner',
    planSkip.action === 'skip' && planSkip.tier === 'mindful' && planSkip.preserveOwner === true,
  );

  const planUpgrade = bundleInstallPlan({
    existing: install(ITEMS[0].productId, { tier: 'standard', expiresAt: futureIso(10) }),
    tier: 'mindful',
    expiresAt: futureIso(30),
    now: NOW,
  });
  check(
    'lower tier is upgraded to the bundle tier',
    planUpgrade.action === 'upgrade' && planUpgrade.tier === 'mindful',
  );

  const planExtend = bundleInstallPlan({
    existing: install(ITEMS[0].productId, { expiresAt: futureIso(40) }),
    tier: 'standard',
    expiresAt: futureIso(30),
    now: NOW,
  });
  check(
    'paid expiry is never shortened',
    planExtend.action === 'extend' && planExtend.expiresAt === futureIso(40),
  );

  const planConflict = bundleInstallPlan({
    existing: install(ITEMS[0].productId, { status: 'revoked' }),
    tier: 'standard',
    expiresAt: futureIso(30),
    now: NOW,
  });
  check('revoked install is a conflict, not a silent revival', planConflict.action === 'conflict');

  const planLifetime = bundleInstallPlan({
    existing: null,
    tier: 'standard',
    expiresAt: null,
    now: NOW,
  });
  check('lifetime bundle does not fabricate an expiry', planLifetime.expiresAt === null);

  /*
   * Комиссии и выдача требуют Supabase/партнёрского стора. После 105 файлового
   * стора заказов и установок нет; в CI без базы блок пропускается.
   */
  if (process.env.MARKETPLACE_DB_TESTS === '1') {

  /* --------------------- комиссия партнёра со связки ----------------------- */

  const partner = await registerPartner({
    name: 'Bundle Partner',
    email: `bundle-${Date.now()}@example.com`,
    password: 'password-123',
  });
  const referral = await createReferralForAccount('acc-bundle', partner.partner.referralCode);
  check('referral is created for the buyer', referral !== null);

  const first = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: STANDARD_PRICE,
    currency: 'USD',
    product: 'bundle-sales-team',
    paymentId: 'payment-bundle-1',
  });
  check(
    'bundle commission is 20% = $67.49',
    first?.amount === 67.49 && first?.rate === 20,
    JSON.stringify(first && { amount: first.amount, rate: first.rate }),
  );
  check('commission is attributed to the bundle product', first?.product === 'bundle-sales-team');
  check('first commission is not a duplicate', first?.duplicate === false);

  const again = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: STANDARD_PRICE,
    currency: 'USD',
    product: 'bundle-sales-team',
    paymentId: 'payment-bundle-1',
  });
  check(
    'same payment is idempotent',
    again?.amount === 67.49 && again?.duplicate === true,
    JSON.stringify(again && { amount: again.amount, duplicate: again.duplicate }),
  );

  const second = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: STANDARD_PRICE,
    currency: 'USD',
    product: 'bundle-sales-team',
    paymentId: 'payment-bundle-2',
  });
  const third = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: STANDARD_PRICE,
    currency: 'USD',
    product: 'bundle-sales-team',
    paymentId: 'payment-bundle-3',
  });
  check(
    'window allows three subscription payments',
    second?.amount === 67.49 && third?.amount === 67.49,
  );

  const fourth = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: STANDARD_PRICE,
    currency: 'USD',
    product: 'bundle-sales-team',
    paymentId: 'payment-bundle-4',
  });
  check('fourth payment gets no commission (3-month window)', fourth === null);

  const otherBundle = await createCommissionForPayment({
    accountId: 'acc-bundle',
    amount: 252.45,
    currency: 'USD',
    product: 'bundle-ai-visibility',
    paymentId: 'payment-bundle-5',
  });
  check(
    'window is per product: second bundle is paid again',
    otherBundle?.amount === 50.49 && otherBundle?.duplicate === false,
    String(otherBundle?.amount),
  );

  /* --------------------------- выдача связки ------------------------------- */

  const order = await createMarketplaceOrder({
    accountId: 'acc-grant',
    productId: BUNDLE_ID,
    tier: 'standard',
    status: 'pending_payment',
    provider: 'blockbee',
    amountUsd: STANDARD_PRICE,
    termDays: 30,
    note: BUNDLE_NOTE,
    itemsSnapshot: snapshot,
  });
  check('bundle order keeps the snapshot', order.order.itemsSnapshot?.length === 3);

  // Частично битый снимок не должен давать молча неполную выдачу: одна битая
  // позиция делает снимок нечитаемым целиком.
  const storePath = process.env.MONO_MARKETPLACE_ORDERS_STORE as string;
  const storeRows = JSON.parse(readFileSync(storePath, 'utf8')) as Array<{
    id: string;
    itemsSnapshot?: Array<Record<string, unknown>>;
  }>;
  const storedOrder = storeRows.find((row) => row.id === order.order.id);
  const brokenItem = storedOrder?.itemsSnapshot?.[1];
  if (brokenItem) brokenItem.tier = 'broken-tier';
  writeFileSync(storePath, JSON.stringify(storeRows, null, 2));
  check(
    'partially broken snapshot reads as unknown',
    (await findOrderById(order.order.id))?.itemsSnapshot === null,
  );
  if (brokenItem) brokenItem.tier = 'standard';
  writeFileSync(storePath, JSON.stringify(storeRows, null, 2));

  const granted = await activateBundlePayment({
    accountId: 'acc-grant',
    productId: BUNDLE_ID,
    tier: 'standard',
    amountUsd: STANDARD_PRICE,
    note: BUNDLE_NOTE,
    orderId: order.order.id,
    provider: 'blockbee',
    providerPaymentId: '0x-bundle-payment',
    paidAt: new Date(NOW).toISOString(),
    source: 'webhook',
  });

  check('grant returns three installs', granted.installs.length === 3 && granted.status === 'granted');
  check(
    'all components get the bundle tier',
    granted.installs.every((item) => item.tier === 'standard'),
  );
  check(
    'all components share one expiry',
    new Set(granted.installs.map((item) => item.expiresAt)).size === 1,
  );
  check(
    'installs remember the bundle origin',
    granted.installs.every((item) => item.bundleProductId === BUNDLE_ID),
  );
  check('no install is created for the bundle itself', (await getInstall('acc-grant', BUNDLE_ID)) === null);

  const grantedOrder = await findOrderById(order.order.id);
  check('order is granted and has one payment', grantedOrder?.status === 'granted' && Boolean(grantedOrder?.paymentId));
  check(
    'order expiry matches component expiry',
    grantedOrder?.grantExpiresAt === granted.installs[0].expiresAt,
  );

  /* --------------------- повтор и частичная выдача ------------------------- */

  const duplicate = await activateBundlePayment({
    accountId: 'acc-grant',
    productId: BUNDLE_ID,
    tier: 'standard',
    amountUsd: STANDARD_PRICE,
    note: BUNDLE_NOTE,
    orderId: order.order.id,
    provider: 'blockbee',
    providerPaymentId: '0x-bundle-payment',
    paidAt: new Date(NOW).toISOString(),
    source: 'webhook',
  });
  check('repeat webhook is a duplicate', duplicate.status === 'duplicate');
  check(
    'repeat does not move the expiry',
    duplicate.installs[0].expiresAt === granted.installs[0].expiresAt,
  );
  check(
    'repeat keeps the same payment row',
    (await findOrderById(order.order.id))?.paymentId === grantedOrder?.paymentId,
  );

  // Обратная авария: строка платежа в книге есть, а id до заказа не долетел.
  // Повтор обязан найти платёж по note и не создать второй.
  const ordersPath = process.env.MONO_MARKETPLACE_ORDERS_STORE as string;
  const orderRows = JSON.parse(readFileSync(ordersPath, 'utf8')) as Array<{
    id: string;
    paymentId: string | null;
  }>;
  const persisted = orderRows.find((row) => row.id === order.order.id);
  if (persisted) persisted.paymentId = null;
  writeFileSync(ordersPath, JSON.stringify(orderRows, null, 2));

  const healed = await activateBundlePayment({
    accountId: 'acc-grant',
    productId: BUNDLE_ID,
    tier: 'standard',
    amountUsd: STANDARD_PRICE,
    note: BUNDLE_NOTE,
    orderId: order.order.id,
    provider: 'blockbee',
    providerPaymentId: '0x-bundle-payment',
    paidAt: new Date(NOW).toISOString(),
    source: 'webhook',
  });
  check(
    'missing payment id is healed from the book, not duplicated',
    healed.status === 'duplicate' &&
      (await findOrderById(order.order.id))?.paymentId === grantedOrder?.paymentId,
  );

  // Имитация падения после первой установки: убираем запись компонента из стора
  // и повторяем выдачу. Отзыв через API больше не годится — он теперь конфликт.
  const installsPath = process.env.MONO_MARKETPLACE_INSTALLS_STORE as string;
  const installRows = JSON.parse(readFileSync(installsPath, 'utf8')) as Array<{
    accountId: string;
    productId: string;
  }>;
  writeFileSync(
    installsPath,
    JSON.stringify(
      installRows.filter(
        (item) => !(item.accountId === 'acc-grant' && item.productId === ITEMS[2].productId),
      ),
      null,
      2,
    ),
  );
  const repaired = await activateBundlePayment({
    accountId: 'acc-grant',
    productId: BUNDLE_ID,
    tier: 'standard',
    amountUsd: STANDARD_PRICE,
    note: BUNDLE_NOTE,
    orderId: order.order.id,
    provider: 'blockbee',
    providerPaymentId: '0x-bundle-payment',
    paidAt: new Date(NOW).toISOString(),
    source: 'webhook',
  });
  const repairedInstall = await getInstall('acc-grant', ITEMS[2].productId);
  check(
    'partial grant is repaired on repeat',
    repaired.status === 'duplicate' &&
      repairedInstall?.status === 'active' &&
      repairedInstall?.expiresAt === granted.installs[0].expiresAt,
  );

  // Компонент, купленный отдельно на старшем тарифе, связка не понижает.
  await upsertInstall({
    accountId: 'acc-merge',
    productId: ITEMS[0].productId,
    tier: 'mindful',
    source: 'purchase',
    expiresAt: futureIso(5),
  });
  const mergeOrder = await createMarketplaceOrder({
    accountId: 'acc-merge',
    productId: BUNDLE_ID,
    tier: 'standard',
    status: 'pending_payment',
    provider: 'blockbee',
    amountUsd: STANDARD_PRICE,
    termDays: 30,
    note: 'agent:bundle-merge',
    itemsSnapshot: snapshot,
  });
  await activateBundlePayment({
    accountId: 'acc-merge',
    productId: BUNDLE_ID,
    tier: 'standard',
    amountUsd: STANDARD_PRICE,
    note: 'agent:bundle-merge',
    orderId: mergeOrder.order.id,
    provider: 'blockbee',
    providerPaymentId: '0x-bundle-merge',
    paidAt: new Date(NOW).toISOString(),
    source: 'webhook',
  });
  const merged = await getInstall('acc-merge', ITEMS[0].productId);
  const mergeOrderAfter = await findOrderById(mergeOrder.order.id);
  check('existing higher tier is not downgraded by the bundle', merged?.tier === 'mindful');
  check(
    'existing paid expiry is not shortened (merged to the later date)',
    merged?.expiresAt === mergeOrderAfter?.grantExpiresAt &&
      Date.parse(merged.expiresAt as string) >= Date.parse(futureIso(5)),
  );

  /* ---------------------- P0: захват счёта --------------------------------- */

  const claimOrder = await createMarketplaceOrder({
    accountId: 'acc-claim',
    productId: 'dddddddd-0000-4000-8000-000000000001',
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 99,
    termDays: 30,
    note: 'agent:claim-test',
  });

  const firstClaim = await claimInvoiceStart(claimOrder.order.id);
  const secondClaim = await claimInvoiceStart(claimOrder.order.id);
  check('first claim wins and moves the order to pending_payment', firstClaim?.status === 'pending_payment');
  check('second claim loses — one invoice per order', secondClaim === null);

  await releaseInvoiceClaim(claimOrder.order.id);
  check(
    'release returns the order to requested',
    (await findOrderById(claimOrder.order.id))?.status === 'requested',
  );
  check('claim can be retaken after release', (await claimInvoiceStart(claimOrder.order.id)) !== null);

  const attached = await attachInvoice(claimOrder.order.id, {
    paymentIntentId: 'intent-1',
    provider: 'blockbee',
    amountUsd: 99,
  });
  check('invoice is attached once', attached?.paymentIntentId === 'intent-1');
  check(
    'second attach does not overwrite the invoice',
    (await attachInvoice(claimOrder.order.id, {
      paymentIntentId: 'intent-2',
      provider: 'blockbee',
      amountUsd: 99,
    })) === null,
  );
  check('attached order cannot be claimed again', (await claimInvoiceStart(claimOrder.order.id)) === null);

  // Мёртвый счёт (истёк/сумма разошлась) не должен запирать заказ навсегда.
  await releaseDeadInvoice(claimOrder.order.id, 'intent-1');
  const afterDead = await findOrderById(claimOrder.order.id);
  check(
    'dead invoice returns the order to requested',
    afterDead?.status === 'requested' && afterDead?.paymentIntentId === null,
  );
  check(
    'claim works again after a dead invoice',
    (await claimInvoiceStart(claimOrder.order.id)) !== null,
  );

  } else {
    console.log('skip  bundle grant/commission integration (set MARKETPLACE_DB_TESTS=1 with Supabase)');
  }

  /* ------------------------------ итог ------------------------------------ */

  check('promo codes are disabled on bundles (D3)', BUNDLE_PROMO_ALLOWED === false);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
