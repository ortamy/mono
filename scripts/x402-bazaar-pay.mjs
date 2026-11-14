#!/usr/bin/env node
/**
 * Одноразовый платёж $1.00 USDC на Base — ради записи ресурса в CDP Bazaar
 * (его читает 402index как input_schema/output_schema).
 *
 * Два режима:
 *
 *   1. По умолчанию — через прод-эндпоинт. Прод с релиза v20 сам ходит в
 *      CDP-фасилитатор с JWT, поэтому settle проходит через CDP, а Bazaar
 *      получает extensions.bazaar из нашего PaymentPayload. Локально нужен
 *      только ключ плательщика; CDP-ключи не нужны. Это ещё и e2e-проверка
 *      задеплоенного роута: 402 → verify → скан → settle → 200.
 *
 *   2. `--via-cdp` — напрямую в CDP /verify + /settle (фасилитатор прода не
 *      участвует). Нужны CDP_API_KEY_ID/CDP_API_KEY_SECRET в .env.local.
 *
 * Безопасность:
 *   • приватный ключ и CDP secret читаются только из env/.env.local и никогда
 *     не печатаются;
 *   • по умолчанию — СУХОЙ ПРОГОН (адрес, баланс, сумма, payTo, сеть,
 *     расширение, комиссия, max spend);
 *   • реальный платёж — только при CONFIRM_PAYMENT=yes И --pay;
 *   • жёсткие проверки: amount === 1000000, asset === USDC, network === Base,
 *     payTo === ожидаемый, balance >= amount, amount <= max spend.
 *
 * Запуск:
 *   node scripts/x402-bazaar-pay.mjs                       # dry-run
 *   node scripts/x402-bazaar-pay.mjs --pay                 # оплата через прод (CDP)
 *   node scripts/x402-bazaar-pay.mjs --pay --via-cdp       # напрямую в CDP
 *
 * Нужные env (в .env.local, он в .gitignore):
 *   X402_PAYER_PRIVATE_KEY=0x...    # EOA-кошелёк с USDC на Base (без AA/Safe)
 *   CDP_API_KEY_ID / CDP_API_KEY_SECRET — только для --via-cdp.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createPrivateKey, randomBytes } from 'node:crypto';

import { SignJWT } from 'jose';
import { privateKeyToAccount } from 'viem/accounts';
import { x402Client } from '@x402/core/client';
import { registerExactEvmScheme } from '@x402/evm/exact/client';
import { validateAndExtract, validateDiscoveryExtensionSpec } from '@x402/extensions/bazaar';

/* ------------------------------- константы ------------------------------- */

const ENDPOINT = process.env.X402_ENDPOINT || 'https://getmono.site/api/ai-search/audit/paid/';
const AUDIT_BODY = { url: 'https://example.com' };
const CDP_HOST = 'api.cdp.coinbase.com';
const CDP_BASE = `https://${CDP_HOST}/platform/v2/x402`;
const BASE_RPC = process.env.BASE_RPC_URL || 'https://mainnet.base.org';

const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const NETWORK = 'eip155:8453';
// Проверено вживую 14.11.2026: payTo из 402-челленджа прода.
const EXPECTED_PAY_TO = '0xFcF093cA0dD4a71A7da3575566C6Ba5eCA14907A';
const EXPECTED_AMOUNT = 1_000_000n; // $1.00, USDC 6 decimals
const MAX_SPEND = 1_050_000n; // страховка: не больше $1.05

/*
 * Идемпотентность. Каждый запуск подписывает НОВУЮ EIP-3009-авторизацию
 * (новый nonce), поэтому повторный `--pay` после неизвестного исхода — это
 * второе списание. Пока intent-файл на месте, платить повторно нельзя:
 * сначала сверь tx в Base и удали файл вручную.
 */
const INTENT_FILE = 'tmp/cdp-bazaar-intent.json';
const FETCH_TIMEOUT_MS = 30_000;

const PAY = process.argv.includes('--pay');
const VIA_CDP = process.argv.includes('--via-cdp');
const CONFIRMED = process.env.CONFIRM_PAYMENT === 'yes';

/* ------------------------------ окружение -------------------------------- */

function loadEnvLocal() {
  let text = '';
  try {
    text = readFileSync('.env.local', 'utf8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = raw.replace(/^['"]|['"]$/g, '');
  }
}

loadEnvLocal();

function env(name) {
  const value = (process.env[name] || '').trim();
  if (!value) throw new Error(`Не задан ${name}. Добавь его в .env.local (в git не попадёт).`);
  return value;
}

function fatal(message) {
  console.error(`STOP: ${message}`);
  process.exit(1);
}

/* ------------------------------- утилиты --------------------------------- */

async function usdcBalance(address) {
  const data = `0x70a08231${address.toLowerCase().replace(/^0x/, '').padStart(64, '0')}`;
  const response = await fetch(BASE_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [{ to: USDC_BASE, data }, 'latest'],
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const body = await response.json();
  if (body.error) throw new Error(`RPC: ${body.error.message}`);
  return BigInt(body.result);
}

function decodeHeader(header) {
  if (!header) throw new Error('В ответе нет ожидаемого заголовка');
  return JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
}

/** POST-челлендж: ровно то, что увидит агент перед оплатой. */
async function fetchChallenge() {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(AUDIT_BODY),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status !== 402) {
    throw new Error(`Ожидался 402 на неоплаченный POST, получен ${response.status}`);
  }
  return decodeHeader(response.headers.get('payment-required'));
}

/* ------------------------------ CDP JWT ---------------------------------- */

function loadCdpPrivateKey(secret) {
  if (secret.includes('BEGIN')) {
    return { key: createPrivateKey(secret), alg: 'ES256' };
  }
  const raw = Buffer.from(secret.replace(/\s+/g, ''), 'base64');
  if (raw.length !== 32 && raw.length !== 64) {
    throw new Error(`CDP secret: ожидался PEM или base64 Ed25519 (32/64 байта), получено ${raw.length}`);
  }
  const prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
  const key = createPrivateKey({
    key: Buffer.concat([prefix, raw.subarray(0, 32)]),
    format: 'der',
    type: 'pkcs8',
  });
  return { key, alg: 'EdDSA' };
}

async function cdpAuthHeaders(path) {
  const keyId = env('CDP_API_KEY_ID');
  const { key, alg } = loadCdpPrivateKey(env('CDP_API_KEY_SECRET'));
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    sub: keyId,
    iss: 'cdp',
    aud: ['cdp_service'],
    nbf: now,
    exp: now + 120,
    uri: `POST ${CDP_HOST}${path}`,
  })
    .setProtectedHeader({ alg, kid: keyId, nonce: randomBytes(16).toString('hex') })
    .sign(key);
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

async function cdpPost(path, payload) {
  const response = await fetch(`${CDP_BASE}${path}`, {
    method: 'POST',
    headers: await cdpAuthHeaders(path),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  return { status: response.status, body, headers: response.headers };
}

/* --------------------------------- main ---------------------------------- */

async function main() {
  const privateKey = env('X402_PAYER_PRIVATE_KEY');
  if (!/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    fatal('X402_PAYER_PRIVATE_KEY не похож на 32-байтовый hex (0x + 64 символа)');
  }
  const account = privateKeyToAccount(privateKey);

  // Защита от рассинхрона: если в env есть явный адрес, он обязан совпадать с
  // ключом. Иначе легко пополнить один кошелёк, а подписать другим.
  const declaredAddress = (process.env.X402_ADDRESS || '').trim();
  if (declaredAddress && declaredAddress.toLowerCase() !== account.address.toLowerCase()) {
    fatal(`X402_ADDRESS=${declaredAddress} не совпадает с адресом ключа ${account.address}`);
  }

  // 1. Челлендж прода (POST без оплаты; скан не запускается).
  const paymentRequired = await fetchChallenge();
  if (paymentRequired.x402Version !== 2) fatal(`x402Version=${paymentRequired.x402Version}, ожидался 2`);
  const requirements = paymentRequired.accepts?.[0];
  if (!requirements) fatal('accepts пуст');

  // 2. Жёсткие проверки контракта — до подписи.
  if (requirements.scheme !== 'exact') fatal(`scheme=${requirements.scheme}`);
  if (requirements.network !== NETWORK) fatal(`network=${requirements.network}`);
  if (requirements.asset?.toLowerCase() !== USDC_BASE.toLowerCase()) fatal(`asset=${requirements.asset}`);
  if (requirements.payTo?.toLowerCase() !== EXPECTED_PAY_TO.toLowerCase()) fatal(`payTo=${requirements.payTo}`);
  const amount = BigInt(requirements.amount);
  if (amount !== EXPECTED_AMOUNT) fatal(`amount=${amount}, ожидался ${EXPECTED_AMOUNT}`);
  if (amount > MAX_SPEND) fatal(`amount=${amount} выше лимита ${MAX_SPEND}`);

  // 3. Bazaar-расширение: facilitator отклонит невалидный info, поэтому
  // проверяем локально ровно то, что уйдёт в payload.
  const bazaar = paymentRequired.extensions?.bazaar;
  if (!bazaar) fatal('в 402 нет extensions.bazaar');
  const spec = validateDiscoveryExtensionSpec(bazaar);
  const extract = validateAndExtract(bazaar);
  if (!spec.valid || !extract.valid) {
    fatal(`bazaar невалиден: ${(spec.errors ?? extract.errors ?? []).join(', ')}`);
  }

  // 4. Баланс плательщика на Base.
  const balance = await usdcBalance(account.address);

  console.log('=== PREFLIGHT ===');
  console.log('endpoint        ', ENDPOINT);
  console.log('resource.url    ', paymentRequired.resource?.url);
  console.log('serviceName     ', paymentRequired.resource?.serviceName);
  console.log('payer address   ', account.address);
  console.log('USDC balance    ', `${Number(balance) / 1e6} USDC`);
  console.log('amount          ', `${amount} atomic = $${Number(amount) / 1e6}`);
  console.log('asset           ', requirements.asset, '(USDC)');
  console.log('network         ', requirements.network, '(Base)');
  console.log('payTo           ', requirements.payTo);
  console.log(
    'facilitator     ',
    VIA_CDP ? `${CDP_BASE} (direct, JWT)` : 'prod → CDP (JWT; prod holds the keys)',
  );
  console.log('bazaar.input    ', JSON.stringify(extract.info?.input));
  console.log('bazaar.output   ', extract.info?.output?.type);
  console.log('payer fee       ', '$0.00 (газ settle платит фасилитатор)');
  console.log('max spend       ', `$${Number(MAX_SPEND) / 1e6} (amount + $0.05 запас)`);
  console.log('mode            ', PAY && CONFIRMED ? 'PAY' : 'DRY-RUN');

  if (balance < amount) {
    fatal(`на ${account.address} ${Number(balance) / 1e6} USDC, нужно ${Number(amount) / 1e6}`);
  }

  // 5. Подпись EIP-3009. SDK сам копирует resource и extensions из 402.
  const client = new x402Client();
  registerExactEvmScheme(client, { signer: account });
  const paymentPayload = await client.createPaymentPayload(paymentRequired);
  if (!paymentPayload.extensions?.bazaar) fatal('payload не содержит extensions.bazaar');
  console.log('payload.extensions.bazaar', 'present');

  if (!PAY) {
    console.log(
      '\nDRY-RUN: деньги не двигались. Для оплаты: CONFIRM_PAYMENT=yes node scripts/x402-bazaar-pay.mjs --pay',
    );
    return;
  }
  if (!CONFIRMED) fatal('--pay без CONFIRM_PAYMENT=yes запрещён');

  /*
   * Проверяем intent ДО подписи: если прошлый запуск не дошёл до подтверждённого
   * settle, деньги могли уйти. Повторная подпись = второе списание, поэтому
   * разблокировка только вручную, после сверки tx в Base.
   */
  let pending = null;
  try {
    pending = JSON.parse(readFileSync(INTENT_FILE, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') fatal(`не читается ${INTENT_FILE}: ${error.message}`);
  }
  if (pending) {
    fatal(
      `незавершённый платёж от ${pending.startedAt} (payer ${pending.payer}, amount ${pending.amount}). ` +
        `Проверь tx ${pending.tx ?? 'в Base по payer'} и удали ${INTENT_FILE} только после сверки.`,
    );
  }
  try {
    writeFileSync(
      INTENT_FILE,
      JSON.stringify(
        {
          startedAt: new Date().toISOString(),
          endpoint: ENDPOINT,
          mode: VIA_CDP ? 'cdp-direct' : 'prod',
          payer: account.address,
          amount: requirements.amount,
          network: requirements.network,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    );
  } catch (error) {
    if (error?.code === 'EEXIST') fatal(`уже есть ${INTENT_FILE}: возможно, платёж в полёте`);
    throw error;
  }

  let settleBody;
  let extensionResponses = null;

  if (VIA_CDP) {
    // 6a. Напрямую в CDP: /verify → /settle.
    const verify = await cdpPost('/verify', {
      x402Version: 2,
      paymentPayload,
      paymentRequirements: requirements,
    });
    console.log('\n=== CDP /verify ===');
    console.log('status', verify.status, JSON.stringify(verify.body));
    if (verify.status !== 200 || verify.body?.isValid !== true) {
      fatal('CDP verify не подтвердил платёж');
    }

    const settle = await cdpPost('/settle', {
      x402Version: 2,
      paymentPayload,
      paymentRequirements: requirements,
    });
    console.log('\n=== CDP /settle ===');
    console.log('status', settle.status, JSON.stringify(settle.body));
    const header = settle.headers.get('extension-responses');
    if (header) {
      extensionResponses = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
      console.log('EXTENSION-RESPONSES', JSON.stringify(extensionResponses));
    }
    if (settle.status !== 200 || settle.body?.success !== true) {
      fatal('CDP settle не прошёл — проверь ответ');
    }
    settleBody = settle.body;
  } else {
    // 6b. Через прод: сервер сам вызывает CDP с JWT и делает settle.
    const paid = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'payment-signature': Buffer.from(JSON.stringify(paymentPayload)).toString('base64'),
      },
      body: JSON.stringify(AUDIT_BODY),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const paidText = await paid.text();
    console.log('\n=== PAID POST ===');
    console.log('status', paid.status);
    const settleHeader = paid.headers.get('payment-response');
    if (!settleHeader) {
      console.log('тело:', paidText.slice(0, 500));
      fatal(`оплаченный POST вернул ${paid.status} без PAYMENT-RESPONSE`);
    }
    settleBody = decodeHeader(settleHeader);
    console.log('PAYMENT-RESPONSE', JSON.stringify(settleBody));
    const extHeader = paid.headers.get('extension-responses');
    if (extHeader) {
      extensionResponses = JSON.parse(Buffer.from(extHeader, 'base64').toString('utf8'));
      console.log('EXTENSION-RESPONSES', JSON.stringify(extensionResponses));
    }
    if (paid.status !== 200 || settleBody.success !== true) {
      fatal(`оплаченный POST вернул ${paid.status}; settle.success=${settleBody.success}`);
    }
    const audit = JSON.parse(paidText);
    console.log('audit.ok', audit.ok, 'score', audit.score, 'checks', audit.checks?.length);
  }

  // Settle подтверждён: только теперь intent снимается. Любая ошибка выше
  // (таймаут, потеря ответа) оставляет файл — это защита от второго списания.
  rmSync(INTENT_FILE, { force: true });

  const receipt = {
    settledAt: new Date().toISOString(),
    endpoint: ENDPOINT,
    mode: VIA_CDP ? 'cdp-direct' : 'prod',
    resource: paymentRequired.resource,
    payer: account.address,
    payTo: requirements.payTo,
    amount: requirements.amount,
    network: requirements.network,
    asset: requirements.asset,
    transaction: settleBody.transaction,
    settle: settleBody,
    extensionResponses,
    bazaar: bazaar.info,
  };
  const file = `tmp/cdp-bazaar-receipt-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify(receipt, null, 2));
  console.log('\nTX', settleBody.transaction);
  console.log('receipt', file);
}

main().catch((error) => fatal(error.message));
