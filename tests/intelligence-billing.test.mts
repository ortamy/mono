// C1: self-serve оплата аддона интеллекта.
//
// Проверяем не только счастливый путь, но и границы, которые легко сломать:
// цену из env, повторный вебхук, продление и апгрейд, а также запрет понизить
// активный уровень оплатой младшего.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'mono-intelligence-billing-'));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

// Файловые сторы и отсутствие Supabase: тест не должен трогать боевую базу.
process.env.MONO_ACCOUNT_STORE = join(dir, 'accounts.json');
process.env.MONO_INTELLIGENCE_PURCHASES_STORE = join(dir, 'purchases.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_KEY = '';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.TELEGRAM_CHAT_ID = '';
process.env.PAYMENTS_WEBHOOK_NONCE_SECRET = 'test-billing-secret';
process.env.INTELLIGENCE_MINDFUL_PRICE_USD = '29';
process.env.INTELLIGENCE_SUPER_SMART_PRICE_USD = '79';
process.env.INTELLIGENCE_ADDON_DAYS = '30';

const addons = await import('../lib/payments/addons.ts');
const { createPaymentToken, parsePaymentToken } = await import('../lib/payments/blockbee.ts');
const { resolvePaymentSku, paymentSkuLabel } = await import('../lib/payments/sku.ts');
const { registerAccount, accountById } = await import('../lib/accounts/server.ts');
const { activateIntelligenceAddon, canBuyAddon } = await import(
  '../lib/payments/intelligence-activate.ts'
);
const { findPurchaseByNote, createPendingPurchase, claimPurchaseExpiry } = await import(
  '../lib/payments/intelligence-purchases.ts'
);
const { listPayments } = await import('../lib/admin/payments.ts');

const DAY_MS = 24 * 60 * 60 * 1000;
// Срок проверяется реальными часами `publicAccount`, поэтому фиксируем «сейчас»
// около текущего времени, а не в прошлом.
const now = Date.now();

/* ── 1. Каталог и SKU ─────────────────────────────────────────────────────── */

const catalog = addons.addonProducts();
check('both add-on levels are configured', catalog.length === 2);
check('mindful price comes from env', catalog.find((item) => item.id === 'mindful')?.amount === 29);
check(
  'super smart price comes from env',
  catalog.find((item) => item.id === 'super-smart')?.amount === 79,
);
check('one period is 30 days', catalog.every((item) => item.termDays === 30));
check(
  'empty term env falls back to 30 days',
  addons.addonTermDays({ ...process.env, INTELLIGENCE_ADDON_DAYS: '' }) === 30,
);
check(
  'garbage term env falls back to 30 days',
  addons.addonTermDays({ ...process.env, INTELLIGENCE_ADDON_DAYS: 'soon' }) === 30,
);

const savedMindfulPrice = process.env.INTELLIGENCE_MINDFUL_PRICE_USD;
delete process.env.INTELLIGENCE_MINDFUL_PRICE_USD;
check('missing price removes the level from the catalog', addons.addonProduct('mindful') === null);
process.env.INTELLIGENCE_MINDFUL_PRICE_USD = savedMindfulPrice;

const mindfulSku = resolvePaymentSku('mindful');
const planSku = resolvePaymentSku('start');
check('add-on resolves as an add-on SKU', mindfulSku?.kind === 'addon' && mindfulSku.id === 'mindful');
check('subscription still resolves as a plan', planSku?.kind === 'plan' && planSku.id === 'start');
check('unknown SKU is rejected', resolvePaymentSku('mindful-plus') === null);
check('admin label knows the add-on', paymentSkuLabel('super-smart') === 'Super Smart');

const token = createPaymentToken(
  { accountId: 'acc-1', planId: 'mindful', issuedAt: now },
  'test-billing-secret',
);
const claims = parsePaymentToken(token, 'test-billing-secret', now + 1000);
check('add-on survives the account token', claims?.planId === 'mindful' && claims.accountId === 'acc-1');

/* ── 2. Кому можно продавать ──────────────────────────────────────────────── */

const account = (overrides: Record<string, unknown>) =>
  ({
    intelligenceLevel: 'standard',
    intelligenceLevelPurchased: null,
    intelligenceExpiresAt: null,
    ...overrides,
  }) as never;

check(
  'standard account can buy mindful',
  canBuyAddon(account({}), 'mindful', now).allowed,
);
check(
  'an active paid level can be renewed',
  canBuyAddon(
    account({
      intelligenceLevel: 'mindful',
      intelligenceLevelPurchased: 'mindful',
      intelligenceExpiresAt: new Date(now + 10 * DAY_MS).toISOString(),
    }),
    'mindful',
    now,
  ).renewal === true,
);
check(
  'a lower level cannot be bought over super smart',
  canBuyAddon(account({ intelligenceLevel: 'super-smart' }), 'mindful', now).reason === 'lower-active',
);
check(
  'a level already included in the tier is not sold again',
  canBuyAddon(account({ intelligenceLevel: 'mindful' }), 'mindful', now).reason === 'included-in-tier',
);
check(
  'an indefinite manual level is not sold again',
  canBuyAddon(
    account({
      intelligenceLevel: 'mindful',
      intelligenceLevelPurchased: 'mindful',
      intelligenceExpiresAt: null,
    }),
    'mindful',
    now,
  ).reason === 'already-active',
);

/* ── 3. Выдача, повтор вебхука, продление и апгрейд ───────────────────────── */

const registered = await registerAccount({
  email: `billing-${Date.now()}@example.com`,
  password: 'password-123',
  clinicName: 'Billing Dental',
});
const accountId = registered.account.id;
const mindful = addons.addonProduct('mindful');
const superSmart = addons.addonProduct('super-smart');

if (!mindful || !superSmart) {
  check('products available for activation', false);
} else {
  const first = await activateIntelligenceAddon({
    accountId,
    product: mindful,
    provider: 'blockbee',
    providerPaymentId: 'uuid-1',
    amountUsd: 29,
    paidAt: new Date(now).toISOString(),
    note: 'address-1',
    now,
  });
  check('first purchase activates', first.status === 'activated' && !first.downgradeIgnored);
  check('term is exactly 30 days', first.expiresAt === new Date(now + 30 * DAY_MS).toISOString());

  const firstAccount = await accountById(accountId);
  check('effective level becomes mindful', firstAccount?.intelligenceLevel === 'mindful');
  check('purchased level is stored', firstAccount?.intelligenceLevelPurchased === 'mindful');
  check('plan is not touched', firstAccount?.plan === 'free');
  check('expiry is stored', firstAccount?.intelligenceExpiresAt === first.expiresAt);

  const duplicate = await activateIntelligenceAddon({
    accountId,
    product: mindful,
    provider: 'blockbee',
    providerPaymentId: 'uuid-1b',
    amountUsd: 29,
    paidAt: new Date(now + 1000).toISOString(),
    note: 'address-1',
    now: now + 1000,
  });
  check('the same invoice is a duplicate', duplicate.status === 'duplicate');
  check('the duplicate does not extend the term', duplicate.expiresAt === first.expiresAt);
  check('duplicate creates one purchase row', (await findPurchaseByNote('address-1'))?.status === 'granted');

  const renewal = await activateIntelligenceAddon({
    accountId,
    product: mindful,
    provider: 'blockbee',
    providerPaymentId: 'uuid-2',
    amountUsd: 29,
    paidAt: new Date(now + 2 * DAY_MS).toISOString(),
    note: 'address-2',
    now: now + 2 * DAY_MS,
  });
  check('renewal adds a period to the current term', renewal.expiresAt === new Date(now + 60 * DAY_MS).toISOString());

  const upgrade = await activateIntelligenceAddon({
    accountId,
    product: superSmart,
    provider: 'blockbee',
    providerPaymentId: 'uuid-3',
    amountUsd: 79,
    paidAt: new Date(now + 3 * DAY_MS).toISOString(),
    note: 'address-3',
    now: now + 3 * DAY_MS,
  });
  check('upgrade activates immediately', upgrade.status === 'activated');
  check('upgrade starts a new term', upgrade.expiresAt === new Date(now + 33 * DAY_MS).toISOString());
  const upgraded = await accountById(accountId);
  check('upgrade stores super smart', upgraded?.intelligenceLevelPurchased === 'super-smart');

  // Имитация падения после выдачи уровня, но до `markPurchaseGranted`:
  // намерение срока уже записано, аккаунт уже с этим сроком. Повтор обязан
  // взять сохранённую дату, а не прибавить ещё один период.
  const retryPending = await createPendingPurchase({
    accountId,
    level: 'super-smart',
    amountUsd: 79,
    provider: 'blockbee',
    providerPaymentId: 'uuid-retry',
    note: 'address-retry',
  });
  await claimPurchaseExpiry(retryPending.purchase.id, new Date(now + 70 * DAY_MS).toISOString());
  const retried = await activateIntelligenceAddon({
    accountId,
    product: superSmart,
    provider: 'blockbee',
    providerPaymentId: 'uuid-retry',
    amountUsd: 79,
    paidAt: new Date(now + 3 * DAY_MS).toISOString(),
    note: 'address-retry',
    now: now + 3 * DAY_MS,
  });
  check(
    'a retry after a crash keeps the claimed expiry',
    retried.expiresAt === new Date(now + 70 * DAY_MS).toISOString(),
  );

  const down = await activateIntelligenceAddon({
    accountId,
    product: mindful,
    provider: 'blockbee',
    providerPaymentId: 'uuid-4',
    amountUsd: 29,
    paidAt: new Date(now + 4 * DAY_MS).toISOString(),
    note: 'address-4',
    now: now + 4 * DAY_MS,
  });
  check('a lower payment is accepted but ignored', down.status === 'activated' && down.downgradeIgnored);
  const afterDown = await accountById(accountId);
  check('a lower payment never downgrades', afterDown?.intelligenceLevel === 'super-smart');
  check(
    'a lower payment does not move the term',
    afterDown?.intelligenceExpiresAt === new Date(now + 70 * DAY_MS).toISOString(),
  );

  const payments = await listPayments({ limit: 50 });
  check('money reaches the revenue book', payments.payments.length === 5);
  check(
    'add-on payment is labelled by its SKU',
    payments.payments.some((payment) => payment.plan === 'mindful' && payment.amount === 29),
  );
}

/* ── 4. Источники: миграция, роут, витрина ────────────────────────────────── */

const migration = read('supabase/migrations/072_intelligence_billing.sql');
const ledger = read('supabase/migrations/042_migration_guardian.sql');
const offerRoute = read('app/api/dashboard/intelligence/offer/route.ts');
const createRoute = read('app/api/payments/blockbee/create/route.ts');
const checkout = read('components/dashboard/crypto-checkout.tsx');
const settings = read('components/dashboard/settings-panel.tsx');
const envExample = read('.env.example');

check('migration 072 creates the purchase ledger', migration.includes('create table if not exists public.intelligence_purchases'));
check('migration 072 allows add-on payments', migration.includes("'mindful', 'super-smart'"));
check('migration 072 records itself', migration.includes("values ('072', '072_intelligence_billing')"));
check('ledger knows 072', ledger.includes("('072', '072_intelligence_billing')"));
check('offer reads the account from the session', offerRoute.includes('accountByToken') && !offerRoute.includes('accountId'));
check('offer returns the expiry baseline for renewal', offerRoute.includes('expiresAt: account.intelligenceExpiresAt'));
check('create route gates add-on purchases', createRoute.includes('canBuyAddon'));
check('checkout sends the add-on SKU', checkout.includes('planId: addonLevel ?? selectedId'));
check(
  'renewal waits for the expiry to move',
  checkout.includes('addonRenewal') && checkout.includes('after > before'),
);
check('settings render the add-on checkout', settings.includes('<IntelligenceCheckout />'));
check(
  'env documents both prices',
  envExample.includes('INTELLIGENCE_MINDFUL_PRICE_USD') &&
    envExample.includes('INTELLIGENCE_SUPER_SMART_PRICE_USD'),
);

rmSync(dir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
