// Гостевой AEO-чекаут: каталог услуг, токен без accountId, публичный токен,
// суммы и наличие файлов интеграции. Тест не ходит в сеть и в БД.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { leadGenCopy } from '../data/lead-gen.ts';
import {
  BlockBeeError,
  createPaymentToken,
  parsePaymentToken,
} from '../lib/payments/blockbee.ts';
import {
  CHECKOUT_TTL_MINUTES,
  createCheckoutToken,
  hashCheckoutToken,
  maskEmail,
} from '../lib/payments/checkout.ts';
import { isAmountSufficient } from '../lib/payments/plans.ts';
import {
  AEO_SERVICE_PLANS,
  aeoServicePlanById,
  isAeoServicePlanId,
} from '../lib/payments/service-plans.ts';
import { parsePaymentSku, paymentSkuLabel, resolvePaymentSku } from '../lib/payments/sku.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const readMaybe = (rel: string) => {
  try {
    return read(rel);
  } catch {
    return '';
  }
};

process.env.PAYMENTS_WEBHOOK_NONCE_SECRET = 'test-checkout-secret';
const SECRET = 'test-checkout-secret';

/* --------------------------------- каталог --------------------------------- */

check('каталог AEO содержит три услуги', AEO_SERVICE_PLANS.length === 3);
check(
  'цены услуг — $199, $499 и $49',
  AEO_SERVICE_PLANS.map((plan) => plan.amount).join(',') === '199,499,49',
  AEO_SERVICE_PLANS.map((plan) => `${plan.id}=${plan.amount}`).join(' '),
);
check('валюта услуг — USD', AEO_SERVICE_PLANS.every((plan) => plan.currency === 'USD'));
check('id услуг канонические', AEO_SERVICE_PLANS.every((plan) => plan.id.startsWith('aeo_')));
check('isAeoServicePlanId пропускает стартер', isAeoServicePlanId('aeo_starter'));
check('isAeoServicePlanId пропускает конкурента', isAeoServicePlanId('aeo_competitor'));
check('isAeoServicePlanId отвергает подписку', !isAeoServicePlanId('starter'));
check('aeoServicePlanById отдаёт Pro', aeoServicePlanById('aeo_pro')?.amount === 499);
check('aeoServicePlanById отдаёт конкурента за $49', aeoServicePlanById('aeo_competitor')?.amount === 49);
check('aeoServicePlanById на мусор — null', aeoServicePlanById('vip') === null);

// Цены на витрине (/ai-search) и в серверном каталоге не должны разъезжаться.
const ruTiers = leadGenCopy('ru').pricing.tiers;
const enTiers = leadGenCopy('en').pricing.tiers;
const priceOf = (tiers: typeof ruTiers, hrefPart: string) =>
  tiers.find((tier) => tier.href.includes(hrefPart))?.price;
check('витрина RU: Starter $199', priceOf(ruTiers, 'plan=starter') === '$199');
check('витрина RU: Pro $499', priceOf(ruTiers, 'plan=pro') === '$499');
check('витрина EN: Starter $199', priceOf(enTiers, 'plan=starter') === '$199');
check('витрина EN: Pro $499', priceOf(enTiers, 'plan=pro') === '$499');
check(
  'серверный каталог совпадает с витриной',
  aeoServicePlanById('aeo_starter')?.amount === Number(priceOf(ruTiers, 'plan=starter')?.replace(/\D/g, '')) &&
    aeoServicePlanById('aeo_pro')?.amount === Number(priceOf(ruTiers, 'plan=pro')?.replace(/\D/g, '')),
);

/* ----------------------------------- SKU ----------------------------------- */

check('parsePaymentSku знает aeo_starter', parsePaymentSku('aeo_starter') === 'aeo_starter');
check('parsePaymentSku знает aeo_pro', parsePaymentSku('  AEO_PRO ') === 'aeo_pro');
check(
  'parsePaymentSku знает aeo_competitor',
  parsePaymentSku('aeo_competitor') === 'aeo_competitor',
);
check(
  'алиас starter остаётся подпиской $49',
  parsePaymentSku('starter') === 'start' && resolvePaymentSku('starter')?.amount === 49,
);
const starterSku = resolvePaymentSku('aeo_starter');
const proSku = resolvePaymentSku('aeo_pro');
const competitorSku = resolvePaymentSku('aeo_competitor');
check('aeo_starter резолвится в service', starterSku?.kind === 'service');
check('aeo_starter стоит $199', starterSku?.amount === 199);
check('aeo_pro стоит $499', proSku?.kind === 'service' && proSku.amount === 499);
check(
  'aeo_competitor стоит $49',
  competitorSku?.kind === 'service' && competitorSku.amount === 49,
);
check('подпись SKU для админки', paymentSkuLabel('aeo_pro') === 'Pro');
check('подпись SKU конкурента', paymentSkuLabel('aeo_competitor') === 'Competitor');

/* -------------------------------- токен счёта ------------------------------ */

const guestToken = createPaymentToken(
  {
    accountId: null,
    planId: 'aeo_starter',
    checkoutId: 'sess-1',
    issuedAt: 1_700_000_000_000,
    amountUsd: 199,
  },
  SECRET,
);
const guestClaims = parsePaymentToken(guestToken, SECRET, 1_700_000_000_000 + 1000);
check('гостевой токен разбирается', guestClaims !== null);
check('у гостевого токена нет accountId', guestClaims?.accountId === null);
check('checkoutId доезжает до вебхука', guestClaims?.checkoutId === 'sess-1');
check('сумма подписана в токене', guestClaims?.amountUsd === 199);
check('SKU в токене — услуга', guestClaims?.planId === 'aeo_starter');

const accountToken = createPaymentToken(
  { accountId: 'acc-1', planId: 'start', issuedAt: 1_700_000_000_000 },
  SECRET,
);
const accountClaims = parsePaymentToken(accountToken, SECRET, 1_700_000_000_000 + 1000);
check(
  'старый подписочный токен не сломан',
  accountClaims?.accountId === 'acc-1' && accountClaims?.checkoutId === null,
);

check(
  'токен без accountId и checkoutId не создаётся',
  (() => {
    try {
      createPaymentToken({ accountId: null, planId: 'aeo_starter' }, SECRET);
      return false;
    } catch (error) {
      return error instanceof BlockBeeError;
    }
  })(),
);
check(
  'AEO-токен без checkoutId не создаётся',
  (() => {
    try {
      createPaymentToken({ accountId: 'acc-1', planId: 'aeo_pro' }, SECRET);
      return false;
    } catch (error) {
      return error instanceof BlockBeeError;
    }
  })(),
);
check(
  'конкурентный токен без checkoutId не создаётся',
  (() => {
    try {
      createPaymentToken({ accountId: 'acc-1', planId: 'aeo_competitor' }, SECRET);
      return false;
    } catch (error) {
      return error instanceof BlockBeeError;
    }
  })(),
);

/**
 * Валидная подпись, но нет checkoutId: такой токен мог бы собрать старый код
 * или ручной скрипт. Разбор обязан его отвергнуть, иначе вебхук не найдёт заявку.
 */
function forgeToken(payload: Record<string, unknown>, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded, 'utf8').digest('hex').slice(0, 32);
  return `${encoded}.${signature}`;
}
check(
  'AEO-токен без checkoutId отвергается при разборе',
  parsePaymentToken(
    forgeToken({ a: 'acc-1', p: 'aeo_pro', t: 1_700_000_000_000 }, SECRET),
    SECRET,
    1_700_000_000_000,
  ) === null,
);

/* ------------------------------ публичный токен ---------------------------- */

const checkoutToken = createCheckoutToken();
check('публичный токен с префиксом ct_', checkoutToken.token.startsWith('ct_'));
check('хеш токена — sha256', /^[0-9a-f]{64}$/.test(checkoutToken.hash));
check('хеш детерминирован', hashCheckoutToken(checkoutToken.token) === checkoutToken.hash);
check('разные токены — разные хеши', createCheckoutToken().hash !== checkoutToken.hash);
check('TTL счёта — 30 минут', CHECKOUT_TTL_MINUTES === 30);

check('маска email скрывает локальную часть', maskEmail('client@example.com') === 'c***@example.com');
check('маска не ломается на мусоре', maskEmail('no-at') === '***');

/* ---------------------------------- суммы ---------------------------------- */

check('полная сумма услуги проходит', isAmountSufficient(199, 199));
check('95% услуги проходит', isAmountSufficient(189.05, 199));
check('$1 за услугу не проходит', !isAmountSufficient(1, 199));
check('NaN не проходит', !isAmountSufficient(Number.NaN, 499));

/* ---------------------------- файлы интеграции ----------------------------- */

const migration = readMaybe('../supabase/migrations/095_aeo_checkout.sql');
check('миграция создаёт aeo_checkout_sessions', migration.includes('create table if not exists public.aeo_checkout_sessions'));
check('миграция расширяет SKU интентов', migration.includes("'aeo_starter', 'aeo_pro'"));
check('миграция добавляет checkout_id', migration.includes('checkout_id uuid'));
check('миграция включает RLS', migration.includes('enable row level security'));

const startRoute = readMaybe('../app/api/payments/checkout/start/route.ts');
check('роут start существует', startRoute.length > 0);
check('start создаёт адрес BlockBee', startRoute.includes('createBlockbeeAddress'));
check('start пишет сессию до ответа', startRoute.indexOf('createCheckoutSession') < startRoute.indexOf('checkoutToken,'));
check('start ограничивает частоту', startRoute.includes('checkRateLimit'));
const bodySchemaBlock = (startRoute.split('const bodySchema')[1] || '').split('});')[0];
check('start не берёт accountId из тела', !/accountId\s*:/.test(bodySchemaBlock));
check('start отдаёт QR', startRoute.includes('paymentQrDataUri'));
check('start уведомляет админа', startRoute.includes('notifyCheckoutStarted'));
check('start не отдаёт адрес без записи', startRoute.includes('expireCheckout'));
check(
  'start принимает контекст конкурента',
  startRoute.includes('competitorUrl') && startRoute.includes('auditSessionId'),
);
check(
  'start отклоняет конкурента без URL',
  startRoute.includes('BAD_COMPETITOR_URL') && startRoute.includes('MISSING_FIELDS'),
);

const statusRoute = readMaybe('../app/api/payments/checkout/status/route.ts');
check('роут status существует', statusRoute.length > 0);
check('status ищет по публичному токену', statusRoute.includes('findCheckoutByPublicToken'));
check('status лениво истекает счёт', statusRoute.includes('expireCheckout'));
check('status не кэшируется', statusRoute.includes("cache-control', 'no-store'"));

const cancelRoute = readMaybe('../app/api/payments/checkout/cancel/route.ts');
check('роут cancel существует', cancelRoute.length > 0);
check('cancel ищет сессию по публичному токену', cancelRoute.includes('findCheckoutByPublicToken'));
check('cancel делает CAS через expireCheckout', cancelRoute.includes('expireCheckout'));
check(
  'cancel не отменяет оплаченный/недоплаченный счёт',
  cancelRoute.includes("session.status === 'paid'") &&
    cancelRoute.includes("session.status === 'underpaid'") &&
    cancelRoute.includes('NOT_CANCELLABLE'),
);
check('cancel возвращает 400 для неотменяемого счёта', cancelRoute.includes('NOT_CANCELLABLE') && cancelRoute.includes('400'));
check('cancel идемпотентен для expired', cancelRoute.includes("session.status === 'expired'"));
check('cancel ограничивает частоту', cancelRoute.includes('checkRateLimit'));

const callbackRoute = readMaybe('../app/api/payments/blockbee/callback/route.ts');
check('вебхук обрабатывает гостевой счёт', callbackRoute.includes('settleGuestCheckout'));
check('вебхук помечает мемпул', callbackRoute.includes('markCheckoutPending'));
check('вебхук уведомляет об оплате', callbackRoute.includes('notifyCheckoutPaid'));
check('вебхук уведомляет о недоплате', callbackRoute.includes('notifyCheckoutUnderpaid'));
check(
  'вебхук запускает скан конкурента после оплаты',
  callbackRoute.includes('generateCompetitorReport') &&
    callbackRoute.includes("planId === 'aeo_competitor'"),
);

/* --------------------------- конкурентный апселл --------------------------- */

const competitorMigration = readMaybe('../supabase/migrations/099_aeo_competitor_reports.sql');
check(
  'миграция создаёт aeo_competitor_reports',
  competitorMigration.includes('create table if not exists public.aeo_competitor_reports'),
);
check(
  'миграция расширяет SKU сессии конкурентом',
  competitorMigration.includes("'aeo_starter', 'aeo_pro', 'aeo_competitor'"),
);
check(
  'миграция держит UNIQUE-кэш по сессии и URL',
  competitorMigration.includes('unique (checkout_id, competitor_url)'),
);
check(
  'миграция добавляет контекст конкурента в сессию',
  competitorMigration.includes('competitor_url') && competitorMigration.includes('audit_session_id'),
);

const competitorRoute = readMaybe('../app/api/competitor-report/route.ts');
check('роут competitor-report существует', competitorRoute.length > 0);
check(
  'competitor-report ищет сессию по публичному токену',
  competitorRoute.includes('findCheckoutByPublicToken'),
);
check(
  'competitor-report не отдаёт отчёт без оплаты',
  competitorRoute.includes('NOT_PAID') && competitorRoute.includes('409'),
);
check(
  'competitor-report чинит зависший скан',
  competitorRoute.includes('generateCompetitorReport') && competitorRoute.includes('isScanClaimable'),
);

const competitorScan = readMaybe('../lib/competitor/scan.ts');
check('скан конкурента использует общий аудитор', competitorScan.includes('runAeoAudit'));
check('сравнение считает дельту', competitorScan.includes('delta'));
check('скан не бросает ошибку в вебхук', competitorScan.includes('failCompetitorReport'));

const notifyModule = readMaybe('../lib/payments/checkout-notify.ts');
check('уведомления идут в Telegram', notifyModule.includes('sendTelegram'));
check('в уведомлениях экранируется HTML', notifyModule.includes('escapeHtml'));

const createRoute = readMaybe('../app/api/payments/blockbee/create/route.ts');
check('подписочный create не продаёт AEO', createRoute.includes("sku.kind === 'service'"));

const fulfillModule = readMaybe('../lib/payments/fulfill.ts');
check('fulfill не активирует услугу как тариф', fulfillModule.includes("sku.kind === 'service'"));

/* ---------------------------------- итог ----------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
