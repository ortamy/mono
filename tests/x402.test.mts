// x402 Phase 2: конфиг платежа, разбор челленджа, опубликованная спека.
// x402 Phase 3: журнал оплаты и Telegram-уведомление.
//
// Границы, которые тест сторожит:
//   1. без валидного X402_PAY_TO платёж выключен (fail-closed), адрес не
//      захардкожен ни в конфиге, ни в роуте;
//   2. 402 считается x402 только при валидном base64 PaymentRequired v2 с
//      непустым accepts[] (scheme/network/asset/payTo);
//   3. public/openapi.json документирует платный путь, 402 и заголовки;
//   4. цена и сеть по умолчанию — $1.00 USDC на Base mainnet;
//   5. в журнал идёт фактически сеттленная сумма из PAYMENT-RESPONSE, Bazaar
//      называется «заявлен», а не «проиндексирован», и уведомление уходит один
//      раз при успехе, не влияя на ответ клиенту.
import { readFileSync } from 'node:fs';

import { X402_DEFAULTS, x402Settings } from '../lib/x402/config.ts';
import { parseX402Challenge } from '../lib/x402/challenge.ts';
import {
  BAZAAR_EXTENSIONS,
  X402_RESOURCE_DESCRIPTION,
  X402_SERVICE_NAME,
  X402_SERVICE_TAGS,
} from '../lib/x402/bazaar.ts';
import {
  X402_SERVICE_ID,
  bazaarStatusFromRequest,
  logX402Payment,
  settlementLogRow,
  telegramPaymentMessage,
  type X402PaymentLogRow,
} from '../lib/x402/payments.ts';
import {
  isValidServiceName,
  sanitizeTags,
  validateAndExtract,
  validateDiscoveryExtension,
  validateDiscoveryExtensionSpec,
} from '@x402/extensions/bazaar';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const PAY_TO = '0x' + '1'.repeat(40);

/* --------------------------------- конфиг --------------------------------- */

const def = x402Settings({ X402_PAY_TO: PAY_TO });
check(
  'defaults: Base mainnet, $1.00, PayAI facilitator',
  def?.network === 'eip155:8453' &&
    def?.price === '$1.00' &&
    def?.facilitatorUrl === X402_DEFAULTS.facilitatorUrl,
  def ? `${def.network} ${def.price}` : 'null',
);
check(
  'missing or invalid payTo disables payments',
  x402Settings({}) === null &&
    x402Settings({ X402_PAY_TO: '0x123' }) === null &&
    x402Settings({ X402_PAY_TO: 'not-an-address' }) === null,
);
check(
  'X402_ENABLED=0 disables even a valid payTo',
  x402Settings({ X402_PAY_TO: PAY_TO, X402_ENABLED: '0' }) === null,
);
check(
  'invalid network/price/facilitator fail closed',
  x402Settings({ X402_PAY_TO: PAY_TO, X402_NETWORK: 'eip155:1' }) === null &&
    x402Settings({ X402_PAY_TO: PAY_TO, X402_PRICE: 'free' }) === null &&
    x402Settings({ X402_PAY_TO: PAY_TO, X402_FACILITATOR_URL: 'http://evil.example' }) === null,
);
const testnet = x402Settings({
  X402_PAY_TO: PAY_TO,
  X402_NETWORK: 'eip155:84532',
  X402_PRICE: '$0.25',
  X402_FACILITATOR_URL: 'https://x402.org/facilitator',
});
check(
  'testnet override is accepted',
  testnet?.network === 'eip155:84532' &&
    testnet?.price === '$0.25' &&
    testnet?.facilitatorUrl === 'https://x402.org/facilitator',
  testnet ? `${testnet.network} ${testnet.price}` : 'null',
);
check(
  'http facilitator is allowed only for localhost',
  x402Settings({
    X402_PAY_TO: PAY_TO,
    X402_FACILITATOR_URL: 'http://localhost:4021',
  })?.facilitatorUrl === 'http://localhost:4021',
);

/* ------------------------------- челлендж -------------------------------- */

const accept = {
  scheme: 'exact',
  network: 'eip155:8453',
  amount: '1000000',
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  payTo: PAY_TO,
};
const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64');

const challengeHeader = encode({ x402Version: 2, accepts: [accept] });
const parsed = parseX402Challenge(challengeHeader);
check(
  'valid PaymentRequired v2 decodes to accepts',
  parsed?.version === 2 &&
    parsed.accepts.length === 1 &&
    parsed.accepts[0]?.scheme === 'exact' &&
    parsed.accepts[0]?.network === 'eip155:8453',
);
check(
  'rejects empty, non-base64, wrong version and empty accepts',
  parseX402Challenge(undefined) === null &&
    parseX402Challenge('') === null &&
    parseX402Challenge('not-base64') === null &&
    parseX402Challenge(encode({ x402Version: 1, accepts: [accept] })) === null &&
    parseX402Challenge(encode({ x402Version: 2, accepts: [] })) === null,
);
check(
  'rejects an accept without payTo/asset/amount',
  parseX402Challenge(
    encode({
      x402Version: 2,
      accepts: [{ scheme: 'exact', network: 'eip155:8453', amount: '1', asset: 'x' }],
    }),
  ) === null,
);
check(
  'oversized header is rejected before JSON.parse',
  parseX402Challenge('A'.repeat(5000)) === null,
);

/* --------------------------------- bazaar -------------------------------- */

// Контракт входа/выхода, который 402index складывает в карточку как
// input_schema/output_schema. Схема не пишется руками — её собирает
// declareDiscoveryExtension, поэтому проверяем и содержимое info, и то, что
// facilitator сможет провалидировать info по этой схеме.
const bazaar = (BAZAAR_EXTENSIONS as { bazaar?: Record<string, any> }).bazaar;
const bazaarInfo = bazaar?.info;
const bazaarInput = bazaarInfo?.input;
check(
  'bazaar extension declares POST json body {url}',
  bazaar?.info !== undefined &&
    bazaar?.schema !== undefined &&
    bazaarInput?.type === 'http' &&
    bazaarInput?.method === 'POST' &&
    bazaarInput?.bodyType === 'json' &&
    bazaarInput?.body?.url === 'https://example.com',
  bazaarInput ? `${bazaarInput.type}/${bazaarInput.method}/${bazaarInput.bodyType}` : 'missing',
);
check(
  'bazaar output is a json example of the audit report',
  bazaarInfo?.output?.type === 'json' &&
    bazaarInfo?.output?.example?.ok === true &&
    typeof bazaarInfo?.output?.example?.score === 'number' &&
    Array.isArray(bazaarInfo?.output?.example?.topIssues),
);
check(
  'bazaar info passes protocol and schema validation',
  bazaar !== undefined &&
    validateDiscoveryExtensionSpec(bazaar).valid &&
    validateDiscoveryExtension(bazaar as any).valid &&
    validateAndExtract(bazaar as any).valid,
);
check(
  'bazaar service metadata is spec-safe',
  isValidServiceName(X402_SERVICE_NAME) &&
    X402_SERVICE_TAGS.length <= 5 &&
    sanitizeTags([...X402_SERVICE_TAGS]).length === X402_SERVICE_TAGS.length &&
    X402_RESOURCE_DESCRIPTION.length > 0 &&
    X402_RESOURCE_DESCRIPTION.length <= 500,
  X402_SERVICE_NAME,
);

/* ------------------- журнал платежа и Telegram-уведомление ----------------- */

const PAYER = '0x' + '2'.repeat(40);
const TX = '0x' + 'a'.repeat(64);
const PAID_URL = 'https://getmono.site/api/ai-search/audit/paid/';

const paidRequest = (payload: unknown): Request =>
  new Request(PAID_URL, {
    method: 'POST',
    headers: { 'payment-signature': encode(payload) },
  });
const paidResponse = (receipt: unknown): Response =>
  new Response('{}', { status: 200, headers: { 'payment-response': encode(receipt) } });

const settledReceipt = { success: true, transaction: TX, payer: PAYER, amount: '1000000' };

// testnet объявлен с ценой $0.25: если журнал возьмёт цену вместо списания,
// amount окажется 0.25 и проверка поймает подмену.
const settledRow = settlementLogRow(paidRequest({}), paidResponse(settledReceipt), testnet);
check(
  'settlementLogRow takes the settled amount, tx and payer from the receipt',
  settledRow?.status === 'success' &&
    settledRow?.amount === 1 &&
    settledRow?.tx_hash === TX &&
    settledRow?.payer === PAYER,
  settledRow ? `${settledRow.amount}` : 'null',
);
check(
  'a response without PAYMENT-RESPONSE is not a payment',
  settlementLogRow(paidRequest({}), new Response('{}', { status: 200 }), def) === null,
);

const messageRow: X402PaymentLogRow = {
  service_id: X402_SERVICE_ID,
  amount: 1,
  asset: 'USDC',
  tx_hash: TX,
  status: 'success',
  payer: PAYER,
  error_reason: null,
};
const expectedMessage = `💰 Новый x402 платёж! Сумма: $1.00 USDC. Payer: ${PAYER}. Tx: ${TX}. Bazaar: заявлен.`;
check(
  'telegram message matches the agreed one-liner',
  telegramPaymentMessage(messageRow, 'declared') === expectedMessage,
  telegramPaymentMessage(messageRow, 'declared'),
);
check(
  'telegram message says bazaar is not declared',
  telegramPaymentMessage(messageRow, 'absent') ===
    expectedMessage.replace('Bazaar: заявлен.', 'Bazaar: не заявлен.'),
);
check(
  'telegram message replaces missing payer and tx',
  telegramPaymentMessage({ ...messageRow, payer: null, tx_hash: null }, 'absent').includes(
    'Payer: не указан. Tx: нет.',
  ),
);
check(
  'telegram message escapes client-controlled values',
  telegramPaymentMessage({ ...messageRow, payer: '<b>x</b>' }, 'declared').includes(
    'Payer: &lt;b&gt;x&lt;/b&gt;.',
  ),
);

const bazaarPayload = {
  x402Version: 2,
  payload: { signature: '0xdeadbeef' },
  extensions: { bazaar: { info: {}, schema: {} } },
};
check(
  'bazaar is declared when the payload echoes extensions.bazaar',
  bazaarStatusFromRequest(paidRequest(bazaarPayload)) === 'declared',
);
check(
  'the x-payment fallback header is inspected too',
  bazaarStatusFromRequest(
    new Request(PAID_URL, { headers: { 'x-payment': encode(bazaarPayload) } }),
  ) === 'declared',
);
check(
  'bazaar is absent without a header, with broken base64 or without the extension',
  bazaarStatusFromRequest(new Request(PAID_URL)) === 'absent' &&
    bazaarStatusFromRequest(
      new Request(PAID_URL, { headers: { 'payment-signature': '%%%' } }),
    ) === 'absent' &&
    bazaarStatusFromRequest(paidRequest({ x402Version: 2, payload: {} })) === 'absent' &&
    bazaarStatusFromRequest(paidRequest({ extensions: {} })) === 'absent' &&
    bazaarStatusFromRequest(
      new Request(PAID_URL, { headers: { 'payment-signature': 'A'.repeat(5000) } }),
    ) === 'absent',
);

// logX402Payment вызывается только с инъекцией insert и send: в CI заданы
// dummy SUPABASE_* / TELEGRAM_*, и настоящий вызов ушёл бы в сеть.
const logged: { insert: X402PaymentLogRow[]; send: string[] } = { insert: [], send: [] };
await logX402Payment(paidRequest(bazaarPayload), paidResponse(settledReceipt), def, {
  insert: async (row) => {
    logged.insert.push(row);
    return { error: null };
  },
  send: async (text) => {
    logged.send.push(text);
    return { ok: true };
  },
});
check(
  'a successful payment is written and announced exactly once',
  logged.insert.length === 1 && logged.send.length === 1 && logged.send[0]?.includes('$1.00'),
  `${logged.insert.length}/${logged.send.length}`,
);
check(
  'the announcement carries the bazaar status from the signature',
  logged.send[0]?.includes('Bazaar: заявлен.') === true,
);

const duplicate = { send: 0 };
await logX402Payment(paidRequest({}), paidResponse(settledReceipt), def, {
  insert: async () => ({
    error: { code: '23505', message: 'duplicate key value violates unique constraint' },
  }),
  send: async () => {
    duplicate.send++;
    return { ok: true };
  },
});
check('a duplicate tx is not announced a second time', duplicate.send === 0);

const failedSettlement = { insert: 0, send: 0 };
await logX402Payment(
  paidRequest({}),
  new Response('{}', {
    status: 402,
    headers: {
      'payment-response': encode({ success: false, errorReason: 'insufficient_funds' }),
    },
  }),
  def,
  {
    insert: async () => {
      failedSettlement.insert++;
      return { error: null };
    },
    send: async () => {
      failedSettlement.send++;
      return { ok: true };
    },
  },
);
check(
  'a failed settlement is logged but not announced',
  failedSettlement.insert === 1 && failedSettlement.send === 0,
);

let rejected = false;
try {
  await logX402Payment(paidRequest({}), paidResponse(settledReceipt), def, {
    insert: async () => ({ error: null }),
    send: async () => {
      throw new Error('telegram down');
    },
  });
} catch {
  rejected = true;
}
check('a throwing telegram sender never rejects logging', !rejected);

// В локальной разработке Supabase не настроен, но уведомление всё равно нужно.
// Env убираем только на время проверки: serviceClient() читает его при вызове.
const supabaseEnv = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
};
const withoutDb = { send: 0 };
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
try {
  await logX402Payment(paidRequest({}), paidResponse(settledReceipt), def, {
    send: async () => {
      withoutDb.send++;
      return { ok: true };
    },
  });
} finally {
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] as const) {
    const saved = supabaseEnv[key];
    if (saved === undefined) delete process.env[key];
    else process.env[key] = saved;
  }
}
check('without Supabase the successful payment is still announced', withoutDb.send === 1);

/* --------------------------- опубликованная спека -------------------------- */

const spec = JSON.parse(readFileSync(new URL('../public/openapi.json', import.meta.url), 'utf8')) as {
  paths?: Record<string, any>;
};
const paid = spec.paths?.['/api/ai-search/audit/paid'];
check(
  'openapi publishes the paid path with a live 402 challenge',
  Boolean(spec.paths?.['/api/ai-search/audit']) &&
    Boolean(paid?.get?.responses?.['402']?.headers?.['PAYMENT-REQUIRED']) &&
    Boolean(paid?.post?.responses?.['402']?.headers?.['PAYMENT-REQUIRED']),
);
check(
  'openapi declares the USDC/Base price and payment headers',
  paid?.['x-x402']?.network === 'eip155:8453' &&
    paid?.['x-x402']?.asset === '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' &&
    paid?.['x-x402']?.price === '$1.00' &&
    paid?.post?.parameters?.some((item: any) => item.name === 'PAYMENT-SIGNATURE') === true &&
    Boolean(paid?.post?.responses?.['200']?.headers?.['PAYMENT-RESPONSE']),
);

/* --------------------------------- роут ---------------------------------- */

const routeSrc = readFileSync(
  new URL('../app/api/ai-search/audit/paid/route.ts', import.meta.url),
  'utf8',
);
check(
  'paid route is wrapped by x402 and fails closed without env',
  routeSrc.includes("from '@x402/next'") &&
    routeSrc.includes('withX402(') &&
    routeSrc.includes('X402_PAY_TO') &&
    routeSrc.includes('503'),
);
check(
  'discovery builds the same SDK challenge and does not settle on GET',
  routeSrc.includes('buildPaymentRequirementsFromOptions') &&
    routeSrc.includes('createPaymentRequiredResponse') &&
    routeSrc.includes("'payment-required'") &&
    !routeSrc.includes('GET = withX402'),
);
check(
  'paid route advertises bazaar on both GET discovery and POST route config',
  (routeSrc.match(/BAZAAR_EXTENSIONS/g) ?? []).length >= 3 &&
    routeSrc.includes('extensions: BAZAAR_EXTENSIONS') &&
    /createPaymentRequiredResponse\([\s\S]*?BAZAAR_EXTENSIONS\s*,?\s*\)/.test(routeSrc),
);
check(
  'paid route pins the canonical resource URL for Bazaar',
  /resource:\s*`\$\{CANONICAL_HOST\}\/api\/ai-search\/audit\/paid\/`/.test(routeSrc),
);
check(
  'paid route does not hardcode a wallet address',
  !/0x[a-fA-F0-9]{40}/.test(routeSrc),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
