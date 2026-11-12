// Agent Marketplace: РѕРїР»Р°С‚Р°, РїРµСЂРµРёСЃРїРѕР»СЊР·РѕРІР°РЅРёРµ СЃС‡РµС‚РѕРІ, РІС‹РґР°С‡Р° РґРѕСЃС‚СѓРїР° Рё РєР°С‚Р°Р»РѕРі.
//
// РўРµСЃС‚ СЂР°Р±РѕС‚Р°РµС‚ Р±РµР· Supabase: С„Р°Р№Р»РѕРІС‹Рµ СЃС‚РѕСЂС‹ РІ temp-РєР°С‚Р°Р»РѕРіРµ. Р­С‚Рѕ РїСЂРѕРІРµСЂСЏРµС‚
// РёРјРµРЅРЅРѕ Р»РѕРіРёРєСѓ, Р° РЅРµ PostgREST:
//   вЂў Р°РіРµРЅС‚СЃРєРёР№ SKU РЅРµР»СЊР·СЏ РїРµСЂРµРёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ РєР°Рє В«С‚РѕС‚ Р¶Рµ planВ»;
//   вЂў С‚РѕРєРµРЅ Р°РіРµРЅС‚СЃРєРѕРіРѕ СЃС‡С‘С‚Р° РѕР±СЏР·Р°РЅ РЅРµСЃС‚Рё productId + tier;
//   вЂў РїРѕРІС‚РѕСЂРЅС‹Р№ grant РЅРµ РїСЂРѕРґР»РµРІР°РµС‚ СЃСЂРѕРє РІС‚РѕСЂРѕР№ СЂР°Р·;
//   вЂў РїСЂРѕРґР»РµРЅРёРµ/Р°РїРіСЂРµР№Рґ/РѕС‚Р·С‹РІ СѓСЃС‚Р°РЅРѕРІРєРё РІРµРґСѓС‚ СЃРµР±СЏ РїСЂРµРґСЃРєР°Р·СѓРµРјРѕ;
//   вЂў РєР°С‚Р°Р»РѕРі РЅРµ РѕС‚РґР°С‘С‚ draft/inactive РїСѓР±Р»РёС‡РЅРѕ.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-marketplace-'));
process.env.MONO_MARKETPLACE_ORDERS_STORE = join(dir, 'orders.json');
process.env.MONO_MARKETPLACE_INSTALLS_STORE = join(dir, 'installs.json');
process.env.MONO_PAYMENT_INTENTS_STORE = join(dir, 'intents.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { createPaymentToken, parsePaymentToken } = await import('../lib/payments/blockbee.ts');
const { parsePaymentSku, paymentSkuLabel } = await import('../lib/payments/sku.ts');
const { listCatalog } = await import('../lib/marketplace/catalog.ts');
const { createMarketplaceOrder, findOrderById } = await import('../lib/marketplace/orders.ts');
const { grantMarketplaceOrder, revokeMarketplaceInstall } = await import(
  '../lib/marketplace/activate.ts'
);
const { getInstall } = await import('../lib/marketplace/entitlements.ts');
const { resolveAgentPaymentSku } = await import('../lib/marketplace/payments.ts');
const { normalizeLimits } = await import('../lib/marketplace/capabilities.ts');
const { paymentKindOf } = await import('../lib/admin/types.ts');
const { adminOrderFromRow, summarizeAdminOrders } = await import('../lib/admin/orders.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const SECRET = 'test-marketplace-secret';
const NOW = 1_700_000_000_000;

try {
  /* ------------------------------- SKU/С‚РѕРєРµРЅ -------------------------------- */

  check('parsePaymentSku accepts agent sentinel', parsePaymentSku('agent') === 'agent');
  check('paymentSkuLabel names agent', paymentSkuLabel('agent') === 'Agent');
  check('paymentKindOf classifies agent', paymentKindOf('agent') === 'agent');
  check('paymentKindOf classifies addon', paymentKindOf('mindful') === 'addon');
  check('paymentKindOf classifies plan', paymentKindOf('growth') === 'plan');

  /* --------------------- РђРґРјРёРЅРєР°: РєРЅРёРіР° Р·Р°РєР°Р·РѕРІ `orders` --------------------- */

  const orderRow = {
    id: 'order-1',
    account_id: 'acc-1',
    kind: 'agent',
    sku_id: 'ax-designer',
    product_id: 'product-1',
    tier: 'standard',
    status: 'paid',
    amount_usd: '99.00',
    discount_usd: '9.01',
    currency: 'USD',
    provider: 'blockbee',
    provider_ref: '0xabc',
    provider_invoice_url: null,
    provider_invoice_expires_at: null,
    promo_code: 'ax10',
    grant_expires_at: '2026-12-12T00:00:00.000Z',
    note: '',
    requested_at: '2026-11-12T00:00:00.000Z',
    paid_at: '2026-11-12T00:01:00.000Z',
    granted_at: null,
    closed_at: null,
    created_at: '2026-11-12T00:00:00.000Z',
    updated_at: '2026-11-12T00:01:00.000Z',
  };

  const paidOrder = adminOrderFromRow(orderRow);
  check(
    'admin order row keeps money, status and gateway',
    paidOrder?.amountUsd === 99 &&
      paidOrder.discountUsd === 9.01 &&
      paidOrder.status === 'paid' &&
      paidOrder.provider === 'blockbee' &&
      paidOrder.providerRef === '0xabc',
  );
  check('admin order row rejects an unknown status', adminOrderFromRow({ ...orderRow, status: 'weird' }) === null);

  const requestedOrder = adminOrderFromRow({
    ...orderRow,
    id: 'order-2',
    status: 'requested',
    amount_usd: '49.00',
    paid_at: null,
  });
  const adminSummary = summarizeAdminOrders([paidOrder!, requestedOrder!]);
  check(
    'admin orders summary counts paid money apart from open requests',
    adminSummary.paidUsd === 99 &&
      adminSummary.paidCount === 1 &&
      adminSummary.openCount === 1 &&
      adminSummary.byStatus.requested === 1 &&
      adminSummary.byStatus.paid === 1,
  );

  // Р’РєР»Р°РґРєР° В«РџР»Р°С‚РµР¶РёВ» РѕР±СЏР·Р°РЅР° С‡РёС‚Р°С‚СЊ `orders`, Р° РЅРµ СѓРґР°Р»С‘РЅРЅС‹Рµ С‚Р°Р±Р»РёС†С‹: РёРјРµРЅРЅРѕ
  // СЌС‚РѕС‚ РєРѕРЅС‚СЂР°РєС‚ Р»РѕРјР°Р»СЃСЏ РїРѕСЃР»Рµ Р‘РѕР»СЊС€РѕРіРѕ РІР·СЂС‹РІР°.
  const paymentsRoute = readFileSync(join(process.cwd(), 'app/api/admin/payments/route.ts'), 'utf8');
  check(
    'admin payments route reads the orders ledger',
    paymentsRoute.includes('listAdminOrders') &&
      !paymentsRoute.includes("from('payments')") &&
      !paymentsRoute.includes("from('payment_intents')"),
  );
  const paymentsPanel = readFileSync(join(process.cwd(), 'components/admin/payments-panel.tsx'), 'utf8');
  check(
    'payments panel shows orders and has no crypto intents block',
    paymentsPanel.includes('fetchAdminOrders') &&
      paymentsPanel.includes('amountUsd') &&
      !paymentsPanel.includes('IntentsPanel') &&
      !existsSync(join(process.cwd(), 'components/admin/intents-panel.tsx')),
  );

  // Книга выручки (стадия «Платежи» в воронке и бизнес-метрики агента) тоже
  // обязана читать `orders`: запрос к удалённой `payments` валил весь блок
  // метрик, а не только счётчик платежей. Проверяем именно функцию чтения —
  // легаси-запись пока остаётся в файле.
  const revenueBook = readFileSync(join(process.cwd(), 'lib/admin/payments.ts'), 'utf8');
  const readStart = revenueBook.indexOf('export async function listPayments');
  const readEnd = revenueBook.indexOf('export async function findRecentDuplicatePayment');
  const readFn = readStart >= 0 && readEnd > readStart ? revenueBook.slice(readStart, readEnd) : '';
  check(
    'revenue book reads the orders ledger with paid statuses',
    readFn.includes(".from('orders')") &&
      readFn.includes('PAID_STATUSES') &&
      !readFn.includes(".from('payments')"),
  );

  const catalogAll = await listCatalog({ includeDraft: true, includeInactive: true });
  const product = catalogAll.find((item) => item.slug === 'ax-designer') ?? null;
  check('seed catalog has AX product', product !== null);
  check('seed catalog has three tiers', product?.tiers.length === 3, String(product?.tiers.length));
  check(
    'standard tier has 5 runs/month',
    product?.tiers.find((tier) => tier.tier === 'standard')?.limits.runsPerMonth === 5,
  );
  check(
    'mindful tier has a finite run cap after stage 3',
    product?.tiers.find((tier) => tier.tier === 'mindful')?.limits.runsPerMonth === 10,
  );
  check(
    'mindful tier is priced at standard x 3.5',
    product?.tiers.find((tier) => tier.tier === 'mindful')?.priceUsd === 346.5,
  );
  const publicCatalog = await listCatalog();
  check(
    'public catalog only returns live products',
    publicCatalog.every((item) => item.status === 'live'),
    publicCatalog.map((item) => `${item.slug}:${item.status}`).join(','),
  );
  check(
    'public catalog only includes active tiers',
    publicCatalog.every((item) => item.tiers.every((tier) => tier.isActive)),
  );
  /*
   * РђРЅРѕРЅСЃ В«РђРіРµРЅС‚Р°-РёСЃСЃР»РµРґРѕРІР°С‚РµР»СЏ Р±РѕР»РµР№В» (РјРёРіСЂР°С†РёСЏ 109, `data/marketplace.ts`):
   * РєР»РёРµРЅС‚ РЅРµ РґРѕР»Р¶РµРЅ РІРёРґРµС‚СЊ С‡РµСЂРЅРѕРІРёРє, Р°РґРјРёРЅРєР° вЂ” РґРѕР»Р¶РЅР°. Р­С‚Рѕ СЂРѕРІРЅРѕ С‚Р° РіСЂР°РЅРёС†Р°,
   * РєРѕС‚РѕСЂСѓСЋ Р»РµРіРєРѕ СЃР»РѕРјР°С‚СЊ РѕРґРЅРѕР№ СЃС‚СЂРѕРєРѕР№ `includeDraft` РІ РїСѓР±Р»РёС‡РЅРѕРј СЂРѕСѓС‚Рµ.
   */
  check(
    'draft customer-insights is hidden from the public catalog',
    publicCatalog.every((item) => item.slug !== 'customer-insights'),
    publicCatalog.map((item) => item.slug).join(','),
  );
  check(
    'draft customer-insights is visible to the admin catalog',
    catalogAll.some((item) => item.slug === 'customer-insights' && item.status === 'draft'),
  );
  /*
   * Eval Agent (миграция 113) — тот же контракт: черновик есть в админском
   * каталоге, но не в публичном. Отдельная проверка нужна потому, что у
   * карточки нет тарифов: публичный каталог отсекает её дважды — по статусу и
   * по `tiers.length > 0`, и регресс в любом из фильтров виден здесь.
   */
  check(
    'draft eval-agent is hidden from the public catalog',
    publicCatalog.every((item) => item.slug !== 'eval-agent'),
    publicCatalog.map((item) => item.slug).join(','),
  );
  check(
    'draft eval-agent is visible to the admin catalog',
    catalogAll.some((item) => item.slug === 'eval-agent' && item.status === 'draft'),
  );
  check('normalizeLimits keeps explicit null', normalizeLimits({ runsPerMonth: null }).runsPerMonth === null);
  check('normalizeLimits fails closed on missing', normalizeLimits({}).runsPerMonth === 0);

  const productId = product?.id ?? '';
  const agentToken = createPaymentToken(
    {
      accountId: 'acc-1',
      planId: 'agent',
      productId,
      tier: 'super-smart',
      orderId: 'order-1',
      amountUsd: 99,
      issuedAt: NOW,
    },
    SECRET,
  );
  const agentClaims = parsePaymentToken(agentToken, SECRET, NOW + 1_000);
  check(
    'agent token roundtrip keeps product/tier/order/amount',
    agentClaims?.productId === productId &&
      agentClaims?.tier === 'super-smart' &&
      agentClaims?.orderId === 'order-1' &&
      agentClaims?.amountUsd === 99,
  );

  const legacyToken = createPaymentToken({ accountId: 'acc-1', planId: 'start', issuedAt: NOW }, SECRET);
  const legacyClaims = parsePaymentToken(legacyToken, SECRET, NOW + 1_000);
  check(
    'legacy token still parses without product fields',
    legacyClaims?.planId === 'start' &&
      legacyClaims?.productId === null &&
      legacyClaims?.tier === null,
  );

  const brokenAgentToken = createPaymentToken(
    { accountId: 'acc-1', planId: 'agent', issuedAt: NOW },
    SECRET,
  );
  check(
    'agent token without product/tier is rejected',
    parsePaymentToken(brokenAgentToken, SECRET, NOW + 1_000) === null,
  );

  /* --------------------------- РїРµСЂРµРёСЃРїРѕР»СЊР·РѕРІР°РЅРёРµ ---------------------------- */
  // РЎС‚Р°СЂС‹Р№ `payment_intents` СѓРґР°Р»С‘РЅ РІ 105: СЃС‡С‘С‚ Р¶РёРІС‘С‚ РІ `orders`.

  /* ------------------------------- РІС‹РґР°С‡Р° ---------------------------------- */

  /*
   * Р’С‹РґР°С‡Р° РїРѕСЃР»Рµ 106 РїРёС€РµС‚ РІ Supabase (`orders`/`entitlements`), С„Р°Р№Р»РѕРІРѕРіРѕ
   * СЃС‚РѕСЂР° Р±РѕР»СЊС€Рµ РЅРµС‚. Р‘РµР· Р±Р°Р·С‹ Р±Р»РѕРє РїСЂРѕРїСѓСЃРєР°РµС‚СЃСЏ; СЃ Р±Р°Р·РѕР№ вЂ”
   * MARKETPLACE_DB_TESTS=1.
   */
  if (process.env.MARKETPLACE_DB_TESTS === '1') {
  const first = await createMarketplaceOrder({
    accountId: 'acc-1',
    productId,
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 0,
    termDays: 30,
    note: 'req-1',
  });
  const firstGrant = await grantMarketplaceOrder({
    orderId: first.order.id,
    actor: 'admin:test',
    recordPayment: false,
  });
  const firstExpiry = firstGrant.install.expiresAt;
  check('first grant creates active install', firstGrant.install.status === 'active');
  check('first grant sets expiry', typeof firstExpiry === 'string' && firstExpiry.length > 0);

  const duplicateGrant = await grantMarketplaceOrder({
    orderId: first.order.id,
    actor: 'admin:test',
    recordPayment: false,
  });
  check('repeat grant is duplicate', duplicateGrant.status === 'duplicate');
  check(
    'repeat grant does not extend expiry',
    duplicateGrant.install.expiresAt === firstExpiry,
    `${duplicateGrant.install.expiresAt} vs ${firstExpiry}`,
  );

  const renewalOrder = await createMarketplaceOrder({
    accountId: 'acc-1',
    productId,
    tier: 'standard',
    status: 'requested',
    provider: 'manual',
    amountUsd: 0,
    termDays: 30,
    note: 'req-2',
  });
  const renewal = await grantMarketplaceOrder({
    orderId: renewalOrder.order.id,
    actor: 'admin:test',
    recordPayment: false,
  });
  check(
    'renewal extends from current expiry',
    renewal.install.expiresAt !== null &&
      firstExpiry !== null &&
      Date.parse(renewal.install.expiresAt) > Date.parse(firstExpiry),
  );

  const upgradeOrder = await createMarketplaceOrder({
    accountId: 'acc-1',
    productId,
    tier: 'super-smart',
    status: 'requested',
    provider: 'manual',
    amountUsd: 0,
    termDays: 30,
    note: 'req-3',
  });
  const upgraded = await grantMarketplaceOrder({
    orderId: upgradeOrder.order.id,
    actor: 'admin:test',
    recordPayment: false,
  });
  check('upgrade changes tier', upgraded.install.tier === 'super-smart');
  check('upgrade keeps one install row', (await getInstall('acc-1', productId))?.tier === 'super-smart');

  const lowerOrder = await createMarketplaceOrder({
    accountId: 'acc-1',
    productId,
    tier: 'mindful',
    status: 'requested',
    provider: 'manual',
    amountUsd: 0,
    termDays: 30,
    note: 'req-4',
  });
  const lowerGrant = await grantMarketplaceOrder({
    orderId: lowerOrder.order.id,
    actor: 'admin:test',
    recordPayment: false,
  });
  check('lower payment does not downgrade access', lowerGrant.install.tier === 'super-smart');

  /* --------------------------- РѕРїР»Р°С‚Р° РІРµР±С…СѓРєРѕРј ------------------------------ */

  const webhookOrder = await createMarketplaceOrder({
    accountId: 'acc-2',
    productId,
    tier: 'mindful',
    status: 'pending_payment',
    provider: 'blockbee',
    amountUsd: 25,
    termDays: 30,
    note: 'blockbee:T_TEST',
  });
  const paid = await grantMarketplaceOrder({
    orderId: webhookOrder.order.id,
    actor: 'webhook:test',
    recordPayment: true,
    paidAt: new Date().toISOString(),
    system: true,
  });
  check('webhook activation grants mindful', paid.install.tier === 'mindful');
  const paidExpiry = paid.install.expiresAt;

  const paidAgain = await grantMarketplaceOrder({
    orderId: webhookOrder.order.id,
    actor: 'webhook:test',
    recordPayment: true,
    paidAt: new Date().toISOString(),
    system: true,
  });
  check('repeat webhook is duplicate', paidAgain.status === 'duplicate');
  check(
    'repeat webhook does not extend expiry',
    paidAgain.install.expiresAt === paidExpiry,
    `${paidAgain.install.expiresAt} vs ${paidExpiry}`,
  );

  const storedOrder = await findOrderById(paid.order.id);
  check('webhook order is granted', storedOrder?.status === 'granted');
  check('webhook order keeps paid_at', typeof storedOrder?.paidAt === 'string');

  /* ---------------------------- РѕС‚Р·С‹РІ РґРѕСЃС‚СѓРїР° ------------------------------- */

  const revoked = await revokeMarketplaceInstall({
    accountId: 'acc-1',
    productId,
    actor: 'admin:test',
    reason: 'test',
  });
  check('revoke sets status revoked', revoked?.status === 'revoked');
  check('revoked install is no longer active', (await getInstall('acc-1', productId))?.status === 'revoked');

  } else {
    console.log('skip  order grant integration (set MARKETPLACE_DB_TESTS=1 with Supabase)');
  }

  /* ------------------------- РіРµР№С‚РёРЅРі Р·Р°РїСѓСЃРєР° (Phase 4) --------------------- */

  const { gateMarketplaceRun } = await import('../lib/marketplace/run-gate.ts');
  const { canProduceArtifact, canUseAgentMode } = await import('../lib/marketplace/capabilities.ts');
  type Entitlement = import('../lib/marketplace/types.ts').MarketplaceEntitlement;

  /**
   * Entitlement СЃРѕР±РёСЂР°РµС‚СЃСЏ РёР· С„Р°РєС‚РёС‡РµСЃРєРѕРіРѕ СЃРёРґ-РєР°С‚Р°Р»РѕРіР°, Р° РЅРµ РёР· РєРѕРЅСЃС‚Р°РЅС‚:
   * С‚РµСЃС‚ РѕР±СЏР·Р°РЅ Р»РѕРІРёС‚СЊ СЂР°СЃС…РѕР¶РґРµРЅРёРµ РјРµР¶РґСѓ `083_marketplace_seed_ax.sql` Рё
   * РїСЂР°РІРёР»Р°РјРё РіРµР№С‚Р°.
   */
  function entitlementForTier(tier: 'standard' | 'mindful' | 'super-smart') {
    const offer = product?.tiers.find((row) => row.tier === tier) ?? null;
    if (!product || !offer) return null;
    return {
      product,
      tier: offer,
      install: {
        id: 'install-test',
        accountId: 'acc-1',
        productId,
        tier: offer.tier,
        status: 'active',
        source: 'manual_grant',
        orderId: null,
        paymentId: null,
        startedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      limits: normalizeLimits(offer.limits),
    } as unknown as Entitlement;
  }

  const standardEntitlement = entitlementForTier('standard');
  const mindfulEntitlement = entitlementForTier('mindful');

  check(
    'seed standard produces jsonld but not llms.txt',
    canProduceArtifact('standard', 'jsonld') &&
      !canProduceArtifact('standard', 'llms_txt') &&
      !canUseAgentMode('standard', 'acceptance'),
  );
  check(
    'seed mindful produces llms.txt and acceptance',
    canProduceArtifact('mindful', 'llms_txt') &&
      !canProduceArtifact('mindful', 'jsonld') &&
      canUseAgentMode('mindful', 'acceptance'),
  );
  check(
    'seed super-smart produces the whole pack',
    canProduceArtifact('super-smart', 'jsonld') &&
      canProduceArtifact('super-smart', 'capability_manifest'),
  );

  const noEntitlement = gateMarketplaceRun({ entitlement: null, usedRuns: 0, mode: 'contract' });
  check(
    'run without entitlement is 403',
    noEntitlement.ok === false && noEntitlement.status === 403,
  );

  const standardGate = standardEntitlement
    ? gateMarketplaceRun({ entitlement: standardEntitlement, usedRuns: 0, mode: 'contract' })
    : null;
  check('standard contract run is allowed', standardGate?.ok === true);

  const standardQuota = standardEntitlement
    ? gateMarketplaceRun({ entitlement: standardEntitlement, usedRuns: 5, mode: 'contract' })
    : null;
  check(
    'standard runsPerMonth blocks the run with 429',
    standardQuota?.ok === false && standardQuota.status === 429,
  );

  const standardAcceptance = standardEntitlement
    ? gateMarketplaceRun({ entitlement: standardEntitlement, usedRuns: 0, mode: 'acceptance' })
    : null;
  check(
    'standard acceptance is denied by tier',
    standardAcceptance?.ok === false && standardAcceptance.code === 'mode-not-allowed',
  );

  const mindfulAcceptance = mindfulEntitlement
    ? gateMarketplaceRun({ entitlement: mindfulEntitlement, usedRuns: 0, mode: 'acceptance' })
    : null;
  check('mindful acceptance is allowed with unlimited runs', mindfulAcceptance?.ok === true);

  /* ------------------------------ РєР°С‚Р°Р»РѕРі ---------------------------------- */

  check(
    'priced standard plan is buyable via checkout',
    (await resolveAgentPaymentSku(productId, 'standard'))?.amount === 99 &&
      (await resolveAgentPaymentSku(productId, 'standard'))?.termDays === 30,
  );
  check(
    'unpriced plan cannot be bought via checkout',
    (await resolveAgentPaymentSku(productId, 'super-smart')) === null,
  );
  check(
    'paid invoice resolves even when product unavailable',
    (await resolveAgentPaymentSku(productId, 'standard', { allowUnavailable: true }))?.termDays === 30,
  );
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
