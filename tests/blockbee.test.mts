// Криптоплатежи BlockBee: контракт чистых функций, подпись вебхука и наличие
// файлов интеграции. Тест не ходит в сеть и в БД: провайдер подменяется
// сгенерированной парой ключей, поэтому проверяется именно логика.
import { generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  ACCEPTED_TICKERS,
  BlockBeeError,
  DEFAULT_BLOCKBEE_PUBLIC_KEY,
  PAYMENT_TOKEN_TTL_MS,
  TRC20_USDT,
  assertProviderSuccess,
  blockbeeApiBase,
  blockbeeConfirmations,
  blockbeeConfigured,
  blockbeeInfoSettled,
  blockbeePublicKey,
  blockbeeTicker,
  createPaymentToken,
  isAcceptedTicker,
  isDomainVerificationError,
  isTronAddress,
  parseBlockbeeNotification,
  parsePaymentToken,
  verifyBlockbeeSignature,
} from '../lib/payments/blockbee.ts';
import {
  AMOUNT_TOLERANCE,
  CRYPTO_PAYMENT_PLANS,
  cryptoPlanById,
  isAmountSufficient,
  parseCryptoPlanId,
  usdToStable,
} from '../lib/payments/plans.ts';
import { paymentNote } from '../lib/payments/activate.ts';
import { closeIntent, findReusableIntent, INTENT_TTL_MINUTES } from '../lib/payments/intents.ts';
import { paymentQrDataUri } from '../lib/payments/qr.ts';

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

/* ------------------------------- окружение --------------------------------- */

process.env.BLOCKBEE_API_KEY = 'test-api-key';
process.env.PAYMENTS_WEBHOOK_NONCE_SECRET = 'test-nonce-secret';
delete process.env.BLOCKBEE_API_BASE_URL;
delete process.env.BLOCKBEE_PUBLIC_KEY;
delete process.env.BLOCKBEE_TICKER;
delete process.env.BLOCKBEE_CONFIRMATIONS;
delete process.env.BLOCKBEE_ADDRESS_OUT;

const SECRET = 'test-nonce-secret';

/* --------------------------------- тарифы ---------------------------------- */

check('каталог содержит три тарифа', CRYPTO_PAYMENT_PLANS.length === 3);
check(
  'цены совпадают с витриной',
  CRYPTO_PAYMENT_PLANS.map((plan) => plan.amount).join(',') === '49,99,199',
  CRYPTO_PAYMENT_PLANS.map((plan) => `${plan.id}=${plan.amount}`).join(' '),
);
check('id тарифов канонические', CRYPTO_PAYMENT_PLANS.every((plan) => ['start', 'growth', 'enterprise'].includes(plan.id)));
check('валюта счёта — USD', CRYPTO_PAYMENT_PLANS.every((plan) => plan.currency === 'USD'));

check('алиас starter → start', parseCryptoPlanId('starter') === 'start');
check('алиас premium → enterprise', parseCryptoPlanId('premium') === 'enterprise');
check('регистр и пробелы не мешают', parseCryptoPlanId('  GROWTH ') === 'growth');
check('неизвестный тариф отвергнут', parseCryptoPlanId('vip') === null);
check('не строка отвергнута', parseCryptoPlanId(42) === null && parseCryptoPlanId(null) === null);
check('cryptoPlanById отдаёт цену', cryptoPlanById('start')?.amount === 49);
check('cryptoPlanById на мусор — null', cryptoPlanById('nope') === null);

check('стейблкоин считается 1:1', usdToStable(49) === 49 && usdToStable(49.005) === 49.01);
check('допуск по сумме — 95%', AMOUNT_TOLERANCE === 0.95);
check('полная сумма проходит', isAmountSufficient(49, 49));
check('ровно 95% проходит', isAmountSufficient(47.55, 49));
check('недоплата не проходит', !isAmountSufficient(40, 49));
check('нулевая цена — не проходит', !isAmountSufficient(10, 0));
check('NaN не проходит', !isAmountSufficient(Number.NaN, 49));

/* --------------------------- токен счёта (HMAC) ---------------------------- */

const token = createPaymentToken({ accountId: 'acc-1', planId: 'start', issuedAt: 1_700_000_000_000 }, SECRET);
const claims = parsePaymentToken(token, SECRET, 1_700_000_000_000 + 1000);
check('токен проходит круговой разбор', claims?.accountId === 'acc-1' && claims?.planId === 'start');
check('токен содержит подпись', /^[A-Za-z0-9_-]+\.[0-9a-f]{32}$/.test(token));
check('чужой секрет не принимается', parsePaymentToken(token, 'other-secret', 1_700_000_000_000) === null);
check('просроченный токен отвергнут', parsePaymentToken(token, SECRET, 1_700_000_000_000 + PAYMENT_TOKEN_TTL_MS + 1) === null);
check('токен из будущего отвергнут', parsePaymentToken(token, SECRET, 1_700_000_000_000 - 120_000) === null);
check('битая подпись отвергнута', parsePaymentToken(`${token.slice(0, -1)}0`, SECRET, 1_700_000_000_000) === null);
check('подмена payload ломает подпись', (() => {
  const [encoded, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ a: 'victim', p: 'enterprise', t: 1_700_000_000_000 })).toString('base64url');
  return parsePaymentToken(`${forged}.${signature}`, SECRET, 1_700_000_000_000) === null && encoded.length > 0;
})());
check('мусор вместо токена отвергнут', parsePaymentToken('', SECRET) === null && parsePaymentToken('abc', SECRET) === null);
check('без секрета токен не принимается', parsePaymentToken(token, '', 1_700_000_000_000) === null);
check('создание токена без секрета бросает', (() => {
  try {
    createPaymentToken({ accountId: 'x', planId: 'start' }, '');
    return false;
  } catch (error) {
    return error instanceof BlockBeeError;
  }
})());

/* ------------------------------ подпись вебхука ---------------------------- */

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const testPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();

const signWith = (payload: string, key = privateKey): string => {
  const signer = createSign('RSA-SHA256');
  signer.update(payload, 'utf8');
  signer.end();
  return signer.sign(key).toString('base64');
};

const signedUrl = 'https://mono.ge/api/payments/blockbee/callback/?t=abc&uuid=u1&address_in=T1&value_coin=49';
check(
  'подпись GET-URL проверяется',
  verifyBlockbeeSignature({ payload: signedUrl, signatureBase64: signWith(signedUrl), publicKeyPem: testPublicKey }),
);
check(
  'изменённый URL не проходит',
  !verifyBlockbeeSignature({
    payload: `${signedUrl}&value_coin=500`,
    signatureBase64: signWith(signedUrl),
    publicKeyPem: testPublicKey,
  }),
);
check(
  'пустая подпись не проходит',
  !verifyBlockbeeSignature({ payload: signedUrl, signatureBase64: '', publicKeyPem: testPublicKey }),
);
check(
  'подпись чужим ключом не проходит',
  (() => {
    const { privateKey: otherKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const foreign = signWith(signedUrl, otherKey);
    return !verifyBlockbeeSignature({ payload: signedUrl, signatureBase64: foreign, publicKeyPem: testPublicKey });
  })(),
);
check(
  'битый base64 не бросает исключение',
  !verifyBlockbeeSignature({ payload: signedUrl, signatureBase64: '!!!not-base64!!!', publicKeyPem: testPublicKey }),
);
check(
  'битый PEM не бросает исключение',
  !verifyBlockbeeSignature({ payload: signedUrl, signatureBase64: signWith(signedUrl), publicKeyPem: 'not a pem' }),
);
check('в коде зашит публичный ключ BlockBee', DEFAULT_BLOCKBEE_PUBLIC_KEY.includes('BEGIN PUBLIC KEY'));
check('публичный ключ по умолчанию — зашитый', blockbeePublicKey() === DEFAULT_BLOCKBEE_PUBLIC_KEY);
check(
  'env перекрывает публичный ключ',
  (() => {
    process.env.BLOCKBEE_PUBLIC_KEY = testPublicKey;
    // blockbeePublicKey() обрезает пробелы: PEM из env приходит с переводом строки.
    const result = blockbeePublicKey() === testPublicKey.trim();
    delete process.env.BLOCKBEE_PUBLIC_KEY;
    return result;
  })(),
);
check(
  'POST-подпись по сырому телу проверяется',
  (() => {
    const body = 'uuid=u1&address_in=T1&value_coin=49&pending=0';
    return verifyBlockbeeSignature({ payload: body, signatureBase64: signWith(body), publicKeyPem: testPublicKey });
  })(),
);

/* ------------------------------- конфигурация ------------------------------ */

check('база API по умолчанию — prod', blockbeeApiBase() === 'https://api.blockbee.io');
check(
  'mock на localhost разрешён по http',
  (() => {
    process.env.BLOCKBEE_API_BASE_URL = 'http://127.0.0.1:4545';
    const result = blockbeeApiBase() === 'http://127.0.0.1:4545';
    delete process.env.BLOCKBEE_API_BASE_URL;
    return result;
  })(),
);
check(
  'кривая база API откатывается на prod',
  (() => {
    process.env.BLOCKBEE_API_BASE_URL = 'http://evil.example';
    const result = blockbeeApiBase() === 'https://api.blockbee.io';
    delete process.env.BLOCKBEE_API_BASE_URL;
    return result;
  })(),
);
check('конфигурация собрана (ключ + секрет)', blockbeeConfigured());
check(
  'без ключа конфигурация неполная',
  (() => {
    const saved = process.env.BLOCKBEE_API_KEY;
    delete process.env.BLOCKBEE_API_KEY;
    delete process.env.PAYMENTS_WEBHOOK_NONCE_SECRET;
    const result = blockbeeConfigured() === false;
    process.env.BLOCKBEE_API_KEY = saved;
    process.env.PAYMENTS_WEBHOOK_NONCE_SECRET = SECRET;
    return result;
  })(),
);
check('подтверждений по умолчанию 3', blockbeeConfirmations() === 3);
check(
  'подтверждения не уходят выше 30',
  (() => {
    process.env.BLOCKBEE_CONFIRMATIONS = '500';
    const result = blockbeeConfirmations() === 30;
    delete process.env.BLOCKBEE_CONFIRMATIONS;
    return result;
  })(),
);
check(
  'мусор в подтверждениях — дефолт',
  (() => {
    process.env.BLOCKBEE_CONFIRMATIONS = 'abc';
    const result = blockbeeConfirmations() === 3;
    delete process.env.BLOCKBEE_CONFIRMATIONS;
    return result;
  })(),
);
check('тикер по умолчанию — USDT TRC20', blockbeeTicker() === TRC20_USDT);
check(
  'USDC принимается из env',
  (() => {
    process.env.BLOCKBEE_TICKER = 'trc20_usdc';
    const result = blockbeeTicker() === 'trc20_usdc';
    delete process.env.BLOCKBEE_TICKER;
    return result;
  })(),
);
check(
  'чужой тикер из env игнорируется',
  (() => {
    process.env.BLOCKBEE_TICKER = 'erc20_dai';
    const result = blockbeeTicker() === TRC20_USDT;
    delete process.env.BLOCKBEE_TICKER;
    return result;
  })(),
);
check('белый список тикеров — TRC20', ACCEPTED_TICKERS.join(',') === 'trc20_usdt,trc20_usdc');
check('isAcceptedTicker пропускает USDT', isAcceptedTicker('trc20_usdt'));
check('isAcceptedTicker отвергает EVM', !isAcceptedTicker('erc20_usdt'));
check('isAcceptedTicker отвергает мусор', !isAcceptedTicker(null) && !isAcceptedTicker(5));

/* --------------------------------- адреса ---------------------------------- */

check('валидный TRON-адрес принимается', isTronAddress('TXtest1111111111111111111111111111'));
check('EVM-адрес отвергается', !isTronAddress('0x1234567890abcdef1234567890abcdef12345678'));
check('короткий адрес отвергается', !isTronAddress('TXtest'));
check('адрес с недопустимым символом отвергается', !isTronAddress('TXtest111111111111111111111111111O'));
check('пустая строка отвергается', !isTronAddress('') && !isTronAddress(null));

/* -------------------------------- вебхук ----------------------------------- */

const notifyParams = new URLSearchParams({
  uuid: 'dbfcb40e-5a6b-4305-9fa2-b0fbda6e3ff2',
  address_in: 'TXtest1111111111111111111111111111',
  address_out: 'TXout11111111111111111111111111111',
  txid_in: 'a2174ffd39289100709f2a07b129cdbba69df2e22e5be1830221dab1fd4e332c',
  coin: 'trc20_usdt',
  price: '1',
  pending: '0',
  confirmations: '3',
  value_coin: '49',
  value_forwarded_coin: '48.51',
  fee_coin: '0.49',
});

const notification = parseBlockbeeNotification(notifyParams);
check('вебхук разобран', notification !== null);
check('uuid сохранён', notification?.uuid === 'dbfcb40e-5a6b-4305-9fa2-b0fbda6e3ff2');
check('тикер приведён к нижнему регистру', notification?.coin === 'trc20_usdt');
check('pending=0 читается как подтверждённый', notification?.pending === false);
check('сумма до комиссии разобрана', notification?.valueCoin === 49);
check('сумма после комиссии разобрана', notification?.valueForwardedCoin === 48.51);
check('комиссия разобрана', notification?.feeCoin === 0.49);

check(
  'pending=1 распознаётся как мемпул',
  parseBlockbeeNotification(new URLSearchParams({ ...Object.fromEntries(notifyParams), pending: '1' }))?.pending === true,
);
check(
  'вебхук без txid отвергнут',
  parseBlockbeeNotification(new URLSearchParams({ uuid: 'u', address_in: 'T1' })) === null,
);
check(
  'вебхук без address_in отвергнут',
  parseBlockbeeNotification(new URLSearchParams({ uuid: 'u', txid_in: 'tx' })) === null,
);
check('пустой вебхук отвергнут', parseBlockbeeNotification(new URLSearchParams()) === null);

/* ------------------------- статус от провайдера (/info) --------------------- */

check('пустой ответ info — не оплачено', blockbeeInfoSettled(null).settled === false);
check('pending=1 в info — не оплачено', blockbeeInfoSettled({ pending: 1, value_coin: 49 }).settled === false);
check('pending="0" и txid — оплачено', blockbeeInfoSettled({ pending: '0', txid_in: 'tx', value_coin: '49' }).settled === true);
check('value_coin строкой разобран', blockbeeInfoSettled({ txid_in: 'tx', value_coin: '49.5' }).valueCoin === 49.5);
check('пустой объект — не оплачено', blockbeeInfoSettled({}).settled === false);

/* ----------------------------- заметка платежа ----------------------------- */

const note = paymentNote('blockbee', 'TXtest1111111111111111111111111111');
check('заметка содержит провайдера', note === 'BlockBee payment TXtest1111111111111111111111111111');
check('заметка стабильна', paymentNote('blockbee', 'TXtest1111111111111111111111111111') === note);
check('заметка различается по адресу', paymentNote('blockbee', 'TXother') !== note);
check('заметка не длиннее 200 символов', paymentNote('blockbee', 'T'.repeat(500)).length <= 200);
check('заметка для Confirmo отдельная', paymentNote('confirmo', 'inv-1') === 'Confirmo payment inv-1');

/* ---------------------------------- QR ------------------------------------- */

const qr = await paymentQrDataUri('TXtest1111111111111111111111111111');
check('QR — data-URI SVG', qr.startsWith('data:image/svg+xml;base64,'));
check('QR не пустой', qr.length > 500, `длина ${qr.length}`);
check('без адреса QR пустой', (await paymentQrDataUri('')) === '');

/* --------------------------- интенты и сроки ------------------------------- */

check('срок жизни счёта — 30 минут', INTENT_TTL_MINUTES === 30);
check(
  'переиспользование счёта экспортировано',
  typeof findReusableIntent === 'function',
);
check(
  'переиспользование неизвестного аккаунта — null',
  (await findReusableIntent('00000000-0000-0000-0000-000000000000', 'start', 60_000)) === null,
);
check('закрытие неизвестного интента не бросает', (async () => {
  try {
    await closeIntent('00000000-0000-0000-0000-000000000000', 'expired');
    return true;
  } catch {
    return false;
  }
}));

/* ------------------------- мягкие ошибки провайдера ------------------------ */

check(
  'успешный ответ проходит как есть',
  assertProviderSuccess({ status: 'success', address_in: 'T1' }).address_in === 'T1',
);
check(
  'status="error" становится исключением',
  (() => {
    try {
      assertProviderSuccess({ status: 'error', error: 'Domain \'x\' is not verified' });
      return false;
    } catch (error) {
      return error instanceof BlockBeeError;
    }
  })(),
);
check(
  'текст провайдера доходит до вызывающей стороны',
  (() => {
    try {
      assertProviderSuccess({ status: 'error', error: 'Domain \'mono.example\' is not verified for this profile.' });
      return false;
    } catch (error) {
      return error instanceof Error && error.message.includes('is not verified');
    }
  })(),
);
check(
  'ERROR в верхнем регистре тоже ошибка',
  (() => {
    try {
      assertProviderSuccess({ status: 'ERROR', error: 'boom' });
      return false;
    } catch {
      return true;
    }
  })(),
);
check(
  'ошибка без описания не превращается в пустую',
  (() => {
    try {
      assertProviderSuccess({ status: 'error' });
      return false;
    } catch (error) {
      return error instanceof Error && error.message.length > 10;
    }
  })(),
);
check(
  'ключ вырезается из текста ошибки провайдера',
  (() => {
    try {
      assertProviderSuccess({ status: 'error', error: 'bad apikey test-api-key here' });
      return false;
    } catch (error) {
      return error instanceof Error && !error.message.includes('test-api-key') && error.message.includes('ключ скрыт');
    }
  })(),
);
check(
  'неподтверждённый домен распознаётся',
  isDomainVerificationError(
    new BlockBeeError("Domain 'mono-79im.onrender.com' is not verified for this profile. Verify it in the BlockBee Dashboard."),
  ),
);
check(
  'отказ по IP распознаётся как доменный',
  isDomainVerificationError(new BlockBeeError('IP address URLs are not allowed. Use a verified domain.')),
);
check(
  'обычная ошибка не считается доменной',
  !isDomainVerificationError(new BlockBeeError('BlockBee вернул не JSON')),
);
check('null не считается доменной ошибкой', !isDomainVerificationError(null));

/* --------------------------- файлы интеграции ------------------------------ */

const envExample = readMaybe('../.env.example');
check('env: BLOCKBEE_API_KEY описан', envExample.includes('BLOCKBEE_API_KEY'));
check('env: BLOCKBEE_ADDRESS_OUT описан', envExample.includes('BLOCKBEE_ADDRESS_OUT'));
check('env: BLOCKBEE_PUBLIC_KEY описан', envExample.includes('BLOCKBEE_PUBLIC_KEY'));
check('env: секрет токена описан', envExample.includes('PAYMENTS_WEBHOOK_NONCE_SECRET'));
check('env: ключи не публичные', !envExample.includes('NEXT_PUBLIC_BLOCKBEE'));

const createRoute = readMaybe('../app/api/payments/blockbee/create/route.ts');
check('роут create существует', createRoute.length > 0);
check('create проверяет сессию', createRoute.includes('accountByToken'));
check('create не берёт accountId из тела', !/accountId\s*:/.test(createRoute.split('bodySchema')[1] || ''));
check('create ограничивает частоту', createRoute.includes('checkRateLimit'));
check('create переиспользует открытый счёт', createRoute.includes('findReusableIntent'));
check('переиспользование не тратит лимит', createRoute.indexOf('findReusableIntent') < createRoute.indexOf('checkRateLimit'));
check('429 сообщает время ожидания', createRoute.includes('retryAfter / 60'));
check('create отвечает 503 без ключа', createRoute.includes('NOT_CONFIGURED'));
check('create отдаёт QR', createRoute.includes('paymentQrDataUri'));

const callbackRoute = readMaybe('../app/api/payments/blockbee/callback/route.ts');
check('роут callback существует', callbackRoute.length > 0);
check('callback проверяет подпись', callbackRoute.includes('verifyBlockbeeSignature'));
check('callback отвечает *ok*', callbackRoute.includes("'*ok*'"));
check('callback поддерживает GET и POST', callbackRoute.includes('export async function GET') && callbackRoute.includes('export async function POST'));
check('callback сверяет сумму', callbackRoute.includes('isAmountSufficient'));
check('callback не активирует при недоплате', callbackRoute.includes('underpaid'));
check('callback перепроверяет статус у провайдера', callbackRoute.includes('fetchBlockbeePaymentInfo'));
check(
  'callback пишет через единый fulfillPaidSku',
  callbackRoute.includes('fulfillPaidSku') && callbackRoute.includes('resolveSkuForClaims'),
);

const cronRoute = readMaybe('../app/api/cron/payments-reconcile/route.ts');
check('cron-сверка существует', cronRoute.length > 0);
check('cron-сверка защищена секретом', cronRoute.includes('CRON_SECRET') && cronRoute.includes('timingSafeEqual'));
check('cron-сверка читает открытые счета', cronRoute.includes('listOpenIntents'));
check(
  'cron-сверка активирует через тот же fulfillPaidSku',
  cronRoute.includes('fulfillPaidSku') && cronRoute.includes('resolveSkuForClaims'),
);

const migration = readMaybe('../supabase/migrations/017_payment_intents.sql');
check('миграция создаёт payment_intents', migration.includes('create table if not exists public.payment_intents'));
check('миграция включает RLS', migration.includes('enable row level security'));
check('миграция добавляет unique-индекс на payments.note', migration.includes('payments_note_unique'));
check('миграция расширяет payments', migration.includes('add column if not exists provider'));

const checkout = readMaybe('../components/dashboard/crypto-checkout.tsx');
check('модалка оплаты существует', checkout.length > 0);
check('модалка зовёт create', checkout.includes('/api/payments/blockbee/create'));
check('модалка не доверяет браузеру статус', checkout.includes('/api/account/me'));
check('модалка берёт каталог тарифов из plans.ts', checkout.includes('CRYPTO_PAYMENT_PLANS'));
check('в модалке переключатель всех тарифов', checkout.includes('role="radiogroup"') && checkout.includes('role="radio"'));
check('смена тарифа перезапрашивает счёт', checkout.includes('setSelectedId') && checkout.includes('setInvoice(null)'));
check(
  'модалка не шире экрана и с прокруткой',
  checkout.includes('max-h-[calc(100dvh-2rem)]') && checkout.includes('overflow-y-auto'),
);
check('QR ограничен высотой экрана', checkout.includes('38dvh'));

const paymentsStore = readMaybe('../lib/admin/payments.ts');
check('книга платежей пишет provider', paymentsStore.includes('provider_payment_id'));
check('книга платежей пишет value_forwarded', paymentsStore.includes('value_forwarded'));
check('книга платежей умеет искать по note', paymentsStore.includes('export async function findPaymentByNote'));

const activateModule = readMaybe('../lib/payments/activate.ts');
check('активация передаёт провайдера в платёж', activateModule.includes('providerPaymentId: input.providerPaymentId'));
check('активация передаёт пересланную сумму', activateModule.includes('forwardedUsd'));

const reconcileWorkflow = readMaybe('../.github/workflows/payments-reconcile.yml');
check('cron-сверка стоит в расписании', reconcileWorkflow.includes('schedule:'));
check('workflow дергает роут сверки', reconcileWorkflow.includes('/api/cron/payments-reconcile/'));
check('workflow передаёт секрет', reconcileWorkflow.includes('x-cron-secret'));

const buildStatic = readMaybe('../scripts/build-static.mjs');
check('статический экспорт уводит /api/payments', buildStatic.includes("'payments'"));

const verifyRoute = readMaybe('../app/api/verify/blockbee/route.ts');
check('роут подтверждения домена существует', verifyRoute.length > 0);
check('домен-роут читает токен из env', verifyRoute.includes('BLOCKBEE_DOMAIN_VERIFICATION'));
check('домен-роут отвечает текстом', verifyRoute.includes('text/plain'));

const nextConfig = readMaybe('../next.config.mjs');
check('rewrite для .well-known объявлен', nextConfig.includes('/.well-known/blockbee-verification.txt'));
check('rewrite ведёт на роут подтверждения', nextConfig.includes('/api/verify/blockbee'));
check('статический экспорт уводит /api/verify', buildStatic.includes("'verify'"));

const envExampleFull = readMaybe('../.env.example');
check('env: токен подтверждения домена описан', envExampleFull.includes('BLOCKBEE_DOMAIN_VERIFICATION'));

/* ---------------------------------- итог ----------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
