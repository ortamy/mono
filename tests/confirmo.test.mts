// Unit/contract-тесты интеграции Confirmo: подпись вебхука, reference, каталог
// тарифов и тело запроса на счёт. Без реальных ключей и без сети наружу: HTTP
// подменяется локальным stub-сервером на 127.0.0.1 (CONFIRMO_API_BASE_URL).
//
// Запуск: npx tsx tests/confirmo.test.mts (входит в `npm test`).
// `.env.local` не читается: все CONFIRMO_* переменные выставляются здесь и
// удаляются в конце.

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const TEST_KEY = 'unit-test-key';
const TEST_SECRET = 'unit-test-secret';

process.env.CONFIRMO_API_KEY = TEST_KEY;
process.env.CONFIRMO_WEBHOOK_SECRET = TEST_SECRET;
process.env.CONFIRMO_SETTLEMENT_CURRENCY = 'USDT';
delete process.env.CONFIRMO_API_BASE_URL;

const {
  ConfirmoError,
  confirmoConfigured,
  confirmoWebhookConfigured,
  createConfirmoInvoice,
  encodeInvoiceReference,
  parseConfirmoInvoice,
  parseInvoiceReference,
  verifyWebhookSignature,
} = await import('../lib/payments/confirmo.ts');
const { CRYPTO_PAYMENT_PLANS, cryptoPlanById, parseCryptoPlanId } = await import(
  '../lib/payments/plans.ts'
);
const { WIDGET_PLANS } = await import('../data/agent-packages.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const UUID = '11111111-1111-4111-8111-111111111111';
const PLAN_IDS = ['start', 'growth', 'enterprise'] as const;

/* -------------------------------------------------------------------------- */
/* Подпись вебхука                                                            */
/* -------------------------------------------------------------------------- */

const sign = (body: string, secret: string) =>
  createHash('sha256').update(`${body}${secret}`, 'utf8').digest('hex');

const webhookBody = JSON.stringify({ id: 'invSIG1', status: 'paid', reference: 'x' });

check('signature: correct lowercase hex accepted', verifyWebhookSignature(webhookBody, sign(webhookBody, TEST_SECRET)));
check(
  'signature: uppercase hex accepted',
  verifyWebhookSignature(webhookBody, sign(webhookBody, TEST_SECRET).toUpperCase()),
);
const wrongSig = `${sign(webhookBody, TEST_SECRET).slice(0, 63)}${sign(webhookBody, TEST_SECRET).endsWith('a') ? 'b' : 'a'}`;
check('signature: wrong hex rejected', !verifyWebhookSignature(webhookBody, wrongSig));
check(
  'signature: tampered body rejected',
  !verifyWebhookSignature(`${webhookBody} `, sign(webhookBody, TEST_SECRET)),
);
check('signature: missing (null) rejected', !verifyWebhookSignature(webhookBody, null));
check('signature: missing (empty) rejected', !verifyWebhookSignature(webhookBody, ''));
check('signature: short garbage rejected', !verifyWebhookSignature(webhookBody, 'deadbeef'));
check(
  'signature: non-hex rejected',
  !verifyWebhookSignature(webhookBody, 'z'.repeat(64)),
);

// Fail-closed: без секрета проверить нечем, даже «правильная» подпись не проходит.
const previousSecret = process.env.CONFIRMO_WEBHOOK_SECRET;
delete process.env.CONFIRMO_WEBHOOK_SECRET;
check('signature: empty secret rejects even a matching hash', !verifyWebhookSignature(webhookBody, sign(webhookBody, '')));
check('signature: confirmoWebhookConfigured() false without secret', !confirmoWebhookConfigured());
process.env.CONFIRMO_WEBHOOK_SECRET = previousSecret;
check('signature: confirmoWebhookConfigured() true with secret', confirmoWebhookConfigured());

// Не-ASCII тело: подпись считается по UTF-8 байтам, иначе кириллица/эмодзи в
// reference ломали бы проверку на любой нелатинской полезной нагрузке.
const unicodeBody = JSON.stringify({ id: 'invSIG2', status: 'paid', note: 'Клиника «Ромашка» 💸' });
const unicodeSig = sign(unicodeBody, TEST_SECRET);
check('signature: UTF-8 body (Cyrillic + emoji) accepted', verifyWebhookSignature(unicodeBody, unicodeSig));
const latin1Sig = createHash('sha256')
  .update(Buffer.from(`${unicodeBody}${TEST_SECRET}`, 'latin1'))
  .digest('hex');
check('signature: latin1 digest of same body rejected', !verifyWebhookSignature(unicodeBody, latin1Sig));

/* -------------------------------------------------------------------------- */
/* Reference счёта                                                            */
/* -------------------------------------------------------------------------- */

for (const plan of PLAN_IDS) {
  const reference = encodeInvoiceReference(UUID, plan);
  const parsed = parseInvoiceReference(reference);
  check(
    `reference: round-trip ${plan}`,
    reference === `mono:${UUID}:${plan}:v1` && parsed?.accountId === UUID && parsed?.plan === plan,
    reference,
  );
}

const upperReference = `mono:${UUID.toUpperCase()}:start:v1`;
check(
  'reference: uppercase account id normalized to lowercase',
  parseInvoiceReference(upperReference)?.accountId === UUID,
);

check('reference: wrong namespace rejected', !parseInvoiceReference(`stripe:${UUID}:start:v1`));
check('reference: non-UUID account id rejected', !parseInvoiceReference('mono:not-a-uuid:start:v1'));
check('reference: unknown plan rejected', !parseInvoiceReference(`mono:${UUID}:free:v1`));
check('reference: unknown version rejected', !parseInvoiceReference(`mono:${UUID}:start:v2`));
check('reference: extra segment rejected', !parseInvoiceReference(`mono:${UUID}:start:v1:extra`));
check('reference: missing version rejected', !parseInvoiceReference(`mono:${UUID}:start`));
check('reference: empty reference rejected', !parseInvoiceReference(''));
check('reference: null reference rejected', !parseInvoiceReference(null));
check('reference: 513+ chars rejected', !parseInvoiceReference(`${`mono:${UUID}:start:v1`}${'x'.repeat(513)}`));

let encodeRejected = false;
try {
  encodeInvoiceReference('not-a-uuid', 'start');
} catch (error) {
  encodeRejected = error instanceof ConfirmoError;
}
check('reference: encode rejects non-UUID account id', encodeRejected);

/* -------------------------------------------------------------------------- */
/* Разбор id тарифа                                                           */
/* -------------------------------------------------------------------------- */

for (const plan of PLAN_IDS) check(`plan id: ${plan} accepted`, parseCryptoPlanId(plan) === plan);
check('plan id: alias starter -> start', parseCryptoPlanId('starter') === 'start');
check('plan id: alias premium -> enterprise', parseCryptoPlanId('premium') === 'enterprise');
check('plan id: trims and lowercases', parseCryptoPlanId('  Growth ' ) === 'growth');
check('plan id: free rejected', parseCryptoPlanId('free') === null);
check('plan id: empty rejected', parseCryptoPlanId('') === null);
check('plan id: garbage rejected', parseCryptoPlanId('garbage') === null);
check('plan id: non-string rejected', parseCryptoPlanId(42) === null);

/* -------------------------------------------------------------------------- */
/* Каталог: суммы совпадают с витриной                                        */
/* -------------------------------------------------------------------------- */

check(
  'plans: catalog has exactly start/growth/enterprise',
  CRYPTO_PAYMENT_PLANS.map((plan) => plan.id).join(',') === 'start,growth,enterprise',
  CRYPTO_PAYMENT_PLANS.map((plan) => plan.id).join(','),
);
check(
  'plans: amounts are 49/99/199',
  CRYPTO_PAYMENT_PLANS.map((plan) => plan.amount).join(',') === '49,99,199',
  CRYPTO_PAYMENT_PLANS.map((plan) => plan.amount).join(','),
);
check(
  'plans: amounts are numbers, not strings',
  CRYPTO_PAYMENT_PLANS.every((plan) => typeof plan.amount === 'number'),
);
check(
  'plans: prices match WIDGET_PLANS ($49/$99/$199)',
  CRYPTO_PAYMENT_PLANS.every((plan) => {
    const source = WIDGET_PLANS.find((item) => item.id === plan.id);
    return source?.price === `$${plan.amount}`;
  }),
);
check('plans: all in USD', CRYPTO_PAYMENT_PLANS.every((plan) => plan.currency === 'USD'));
check('plans: cryptoPlanById resolves alias starter', cryptoPlanById('starter')?.id === 'start');
check('plans: cryptoPlanById resolves alias premium', cryptoPlanById('premium')?.id === 'enterprise');
check('plans: cryptoPlanById(free) is null', cryptoPlanById('free') === null);

/* -------------------------------------------------------------------------- */
/* Тело запроса на счёт: локальный stub вместо confirmo.net                   */
/* -------------------------------------------------------------------------- */

interface CapturedRequest {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

type StubMode = 'ok' | 'javascript-url' | 'http-url' | 'unauthorized' | 'server-error';

const stub = {
  mode: 'ok' as StubMode,
  requests: [] as CapturedRequest[],
  get last(): CapturedRequest | null {
    return this.requests.length ? this.requests[this.requests.length - 1] : null;
  },
};

const stubServer = createServer((request: IncomingMessage, response: ServerResponse) => {
  let raw = '';
  request.setEncoding('utf8');
  request.on('data', (chunk: string) => {
    raw += chunk;
  });
  request.on('end', () => {
    stub.requests.push({ method: request.method || '', url: request.url || '', headers: request.headers, body: raw });

    const invoiceId = 'invUNIT123';
    let reference: unknown = null;
    try {
      reference = (JSON.parse(raw) as { reference?: unknown }).reference;
    } catch {
      reference = null;
    }

    const send = (status: number, payload: unknown, contentType = 'application/json') => {
      // connection: close — иначе keep-alive сокет undici не даёт серверу
      // закрыться, и процесс завершается аварийно (libuv assertion на Windows).
      response.writeHead(status, { 'content-type': contentType, connection: 'close' });
      response.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
    };

    if (request.url === '/api/v3/invoices' && request.method === 'POST') {
      if (request.headers.authorization !== `Bearer ${TEST_KEY}`) {
        send(401, { errors: [`invalid key ${TEST_KEY}`] });
        return;
      }
      if (stub.mode === 'unauthorized') {
        send(401, { errors: [`invalid key ${TEST_KEY}`] });
        return;
      }
      if (stub.mode === 'server-error') {
        send(500, '<html>upstream is down</html>', 'text/html');
        return;
      }

      const url =
        stub.mode === 'javascript-url'
          ? 'javascript:alert(1)'
          : stub.mode === 'http-url'
            ? 'http://confirmo.example/public/invoice/invUNIT123'
            : `https://confirmo.net/public/invoice/${invoiceId}`;

      send(201, { id: invoiceId, url, status: 'prepared', reference });
      return;
    }

    send(404, { errors: ['not found'] });
  });
});

await new Promise<void>((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
const stubPort = (stubServer.address() as AddressInfo).port;
process.env.CONFIRMO_API_BASE_URL = `http://127.0.0.1:${stubPort}`;

const invoiceInput = {
  amount: 49,
  reference: encodeInvoiceReference(UUID, 'start'),
  returnUrl: 'https://mono.example/dashboard/?paid=1',
  notifyUrl: 'https://mono.example/api/payments/confirmo/callback/',
  product: { name: 'Тариф «Старт» — AI-консьерж', description: 'Подписка' },
  customerEmail: 'qa@example.test',
};

try {
  const created = await createConfirmoInvoice(invoiceInput);
  const request = stub.last;
  let body: Record<string, any> = {};
  try {
    body = JSON.parse(request?.body || '{}') as Record<string, any>;
  } catch {
    body = {};
  }

  check('invoice: response id/url/status returned', created.id === 'invUNIT123' && created.url === 'https://confirmo.net/public/invoice/invUNIT123' && created.status === 'prepared');
  check(
    'invoice: POST /api/v3/invoices with Bearer key',
    request?.method === 'POST' && request?.url === '/api/v3/invoices' && request?.headers.authorization === `Bearer ${TEST_KEY}`,
  );
  check('invoice: invoice.currencyFrom is USD', body.invoice?.currencyFrom === 'USD');
  check('invoice: invoice.amount is numeric 49', body.invoice?.amount === 49 && typeof body.invoice?.amount === 'number');
  check('invoice: invoice.currencyTo left unset', body.invoice?.currencyTo === undefined);
  check('invoice: settlement.currency is USDT (default)', body.settlement?.currency === 'USDT');
  check('invoice: reference echoed in format mono:<accountId>:<plan>:v1', typeof body.reference === 'string' && body.reference === invoiceInput.reference);
  check(
    'invoice: notifyUrl/returnUrl present with trailing slash',
    body.notifyUrl === invoiceInput.notifyUrl && body.returnUrl === invoiceInput.returnUrl,
  );
  check(
    'invoice: url fields fit the 512-char provider limit',
    [body.reference, body.notifyUrl, body.returnUrl].every((value) => typeof value === 'string' && value.length <= 512),
  );
  check('invoice: product passed to checkout', body.product?.name === invoiceInput.product.name);
  check('invoice: API key never appears in request body', !(request?.body || '').includes(TEST_KEY));
  check('invoice: Confirmo response url is https', created.url.startsWith('https://'));

  // USDC выбирается только явно; неизвестная валюта не должна утекать в провайдера.
  process.env.CONFIRMO_SETTLEMENT_CURRENCY = 'USDC';
  await createConfirmoInvoice({ ...invoiceInput, amount: 99, reference: encodeInvoiceReference(UUID, 'growth') });
  check('invoice: settlement USDC when configured', JSON.parse(stub.last?.body || '{}').settlement?.currency === 'USDC');
  check('invoice: amount 99 exact for growth', JSON.parse(stub.last?.body || '{}').invoice?.amount === 99);

  process.env.CONFIRMO_SETTLEMENT_CURRENCY = 'DOGE';
  await createConfirmoInvoice(invoiceInput);
  check('invoice: unknown settlement currency falls back to USDT', JSON.parse(stub.last?.body || '{}').settlement?.currency === 'USDT');
  process.env.CONFIRMO_SETTLEMENT_CURRENCY = 'USDT';

  stub.mode = 'javascript-url';
  let jsRejected = '';
  try {
    await createConfirmoInvoice(invoiceInput);
  } catch (error) {
    jsRejected = error instanceof ConfirmoError ? 'confirmo' : 'other';
  }
  check('invoice: javascript: url rejected', jsRejected === 'confirmo');

  // Локальный mock — единственное послабление: http-ссылка допустима только
  // когда сама база API http-loopback (тест/локальная разработка).
  stub.mode = 'http-url';
  const httpInvoice = await createConfirmoInvoice(invoiceInput);
  check('invoice: http url accepted only under loopback mock base', httpInvoice.url.startsWith('http://'));

  stub.mode = 'unauthorized';
  let unauthorized: ConfirmoError | null = null;
  try {
    await createConfirmoInvoice(invoiceInput);
  } catch (error) {
    unauthorized = error instanceof ConfirmoError ? error : null;
  }
  check('invoice: 401 raises ConfirmoError(status 401)', unauthorized?.status === 401, String(unauthorized?.status));
  check('invoice: 401 is not transient', unauthorized?.transient === false);
  check('invoice: provider error message does not leak the key', Boolean(unauthorized) && !unauthorized!.message.includes(TEST_KEY), unauthorized?.message);

  stub.mode = 'server-error';
  let serverError: ConfirmoError | null = null;
  try {
    await createConfirmoInvoice(invoiceInput);
  } catch (error) {
    serverError = error instanceof ConfirmoError ? error : null;
  }
  check('invoice: 5xx raises transient ConfirmoError', serverError?.status === 500 && serverError?.transient === true);

  for (const badAmount of [0, -5, Number.NaN]) {
    let amountRejected = false;
    try {
      await createConfirmoInvoice({ ...invoiceInput, amount: badAmount });
    } catch (error) {
      amountRejected = error instanceof ConfirmoError;
    }
    check(`invoice: amount ${String(badAmount)} rejected without calling provider`, amountRejected);
  }
} finally {
  stubServer.closeAllConnections();
  await new Promise<void>((resolve) => stubServer.close(() => resolve()));
  delete process.env.CONFIRMO_API_BASE_URL;
}

/* -------------------------------------------------------------------------- */
/* Нормализация DTO счёта (её же использует вебхук)                           */
/* -------------------------------------------------------------------------- */

const parsedInvoice = parseConfirmoInvoice({
  id: ' invNORM ',
  status: 'PAID',
  url: 'https://confirmo.net/pay',
  reference: 'mono:ref',
  paid: true,
  paidSince: '2026-10-27T10:00:00.000Z',
  merchantAmount: { amount: '49.00', currency: 'usd' },
  settlementAmount: { amount: 48.7, currency: 'usdt' },
  unexpected: 'ignored',
});
check('dto: id trimmed', parsedInvoice.id === 'invNORM');
check('dto: status lowercased', parsedInvoice.status === 'paid');
check('dto: paid flag kept', parsedInvoice.paid === true);
check('dto: paidSince kept as string', parsedInvoice.paidSince === '2026-10-27T10:00:00.000Z');
check('dto: merchantAmount string parsed to number', parsedInvoice.merchantAmount.amount === 49 && parsedInvoice.merchantAmount.currency === 'USD');
check('dto: settlementAmount currency uppercased', parsedInvoice.settlementAmount.currency === 'USDT');
check('dto: unknown fields dropped', !('unexpected' in parsedInvoice));

/* -------------------------------------------------------------------------- */
/* Конфигурация                                                               */
/* -------------------------------------------------------------------------- */

check('config: confirmoConfigured() true with key', confirmoConfigured());
const previousKey = process.env.CONFIRMO_API_KEY;
delete process.env.CONFIRMO_API_KEY;
check('config: confirmoConfigured() false without key', !confirmoConfigured());
process.env.CONFIRMO_API_KEY = previousKey;

// Тест не должен оставлять за собой переменные окружения.
delete process.env.CONFIRMO_API_KEY;
delete process.env.CONFIRMO_WEBHOOK_SECRET;
delete process.env.CONFIRMO_SETTLEMENT_CURRENCY;
delete process.env.CONFIRMO_API_BASE_URL;

console.log(`\n${pass} passed, ${fail} failed`);
// exitCode, а не process.exit(): на Windows вызов process.exit() сразу после
// закрытия HTTP-сервера иногда роняет libuv с assertion в uv_async_send.
process.exitCode = fail ? 1 : 0;
