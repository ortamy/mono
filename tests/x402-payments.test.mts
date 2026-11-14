// x402: журнал платежей — единственный путь, по которому считаются деньги.
//
// Границы, которые тест сторожит, все ломаются молча:
//   1. строка журнала пишется только по факту settle (а не по факту подписи):
//      иначе мусорный PAYMENT-SIGNATURE создаёт «failed $1.00» без оплаты;
//   2. `failed` от нашего обработчика (verify прошёл, settle отменён) отличим
//      от verify-отказа — по внутреннему маркеру, а не по голому 4xx;
//   3. вставка ограничена таймаутом: оплаченный ответ не ждёт БД;
//   4. дубль tx (23505) не присылает второе уведомление;
//   5. защитные правки живут в коде: timeoutMs фасилитатора, кэш discovery,
//      лимит GET, 503 на сбой фасилитатора, миграция 127.
import { readFileSync } from 'node:fs';

import { x402Settings } from '../lib/x402/config.ts';
import {
  X402_HANDLER_FAILED_HEADER,
  X402_SERVICE_ID,
  atomicAmountToUsd,
  decodeSettlementReceipt,
  logX402Challenge,
  logX402Payment,
  settlementLogRow,
  type X402ChallengeLogRow,
  type X402PaymentLogRow,
} from '../lib/x402/payments.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64');
const settings = x402Settings({ X402_PAY_TO: '0x' + '1'.repeat(40) });
const PAYER = '0x' + '2'.repeat(40);
const TX = '0x' + 'a'.repeat(64);
const PAID_URL = 'https://getmono.site/api/ai-search/audit/paid/';

const request = (headers: Record<string, string> = {}): Request =>
  new Request(PAID_URL, { method: 'POST', headers });
const response = (status: number, headers: Record<string, string> = {}): Response =>
  new Response('{}', { status, headers });

const settledReceipt = { success: true, transaction: TX, payer: PAYER, amount: '1000000' };
const paidRequest = (): Request => request({ 'payment-signature': encode({ x402Version: 2 }) });

/* --------------------------- разбор PAYMENT-RESPONSE ---------------------- */

const decoded = decodeSettlementReceipt(encode(settledReceipt));
check(
  'valid receipt decodes success/tx/payer/amount',
  decoded?.success === true &&
    decoded?.transaction === TX &&
    decoded?.payer === PAYER &&
    decoded?.amount === '1000000',
);

check(
  'broken base64 JSON, oversize, array and missing success booleans are rejected',
  decodeSettlementReceipt('%%%') === null &&
    decodeSettlementReceipt('A'.repeat(9000)) === null &&
    decodeSettlementReceipt(encode([settledReceipt])) === null &&
    decodeSettlementReceipt(encode({ transaction: TX })) === null &&
    decodeSettlementReceipt(null) === null,
);

check(
  'errorReason falls back to errorMessage for a failed settle',
  decodeSettlementReceipt(encode({ success: false, errorMessage: 'expired' }))?.errorReason ===
    'expired',
);

check(
  'atomic USDC amounts convert to dollars and reject junk',
  atomicAmountToUsd('1000000') === 1 &&
    atomicAmountToUsd('1') === 0.000001 &&
    atomicAmountToUsd('abc') === null &&
    atomicAmountToUsd('') === null &&
    atomicAmountToUsd(undefined) === null,
);

/* ------------------------------ выбор строки ----------------------------- */

const successRow = settlementLogRow(
  paidRequest(),
  response(200, { 'payment-response': encode(settledReceipt) }),
  settings,
);
check(
  'settled payment becomes a success row with the settled amount',
  successRow?.status === 'success' &&
    successRow?.amount === 1 &&
    successRow?.tx_hash === TX &&
    successRow?.payer === PAYER &&
    successRow?.service_id === X402_SERVICE_ID,
  successRow ? `${successRow.status}/${successRow.amount}` : 'null',
);
check(
  '128 fields are filled on a settled row',
  successRow?.quoted_amount_usd === 1 &&
    successRow?.network === 'eip155:8453' &&
    successRow?.http_status === 200 &&
    successRow?.error_class === null &&
    typeof successRow?.facilitator_host === 'string',
  successRow ? `${successRow.quoted_amount_usd}/${successRow.network}` : 'null',
);

const failedSettleRow = settlementLogRow(
  paidRequest(),
  response(402, {
    'payment-response': encode({ success: false, errorReason: 'insufficient_funds' }),
  }),
  settings,
);
check(
  'failed settle is a failed row with the facilitator reason',
  failedSettleRow?.status === 'failed' &&
    failedSettleRow?.error_reason === 'insufficient_funds' &&
    failedSettleRow?.tx_hash === null,
);

check(
  'invalid signature (402, no receipt, no marker) is not journaled',
  settlementLogRow(paidRequest(), response(402), settings) === null,
);

check(
  'handler failure after verify is journaled via the internal marker',
  settlementLogRow(
    paidRequest(),
    response(502, { [X402_HANDLER_FAILED_HEADER]: '1' }),
    settings,
  )?.error_reason === 'handler_failed:502',
);
check(
  'handler failure is classified as handler, not settlement',
  settlementLogRow(
    paidRequest(),
    response(502, { [X402_HANDLER_FAILED_HEADER]: '1' }),
    settings,
  )?.error_class === 'handler',
);

check(
  'pre-verify 429 and successful responses without a receipt are not journaled',
  settlementLogRow(paidRequest(), response(429), settings) === null &&
    settlementLogRow(paidRequest(), response(200), settings) === null &&
    settlementLogRow(request(), response(402), settings) === null,
);

/* ------------------------------ запись и чат ----------------------------- */

interface Captured {
  rows: X402PaymentLogRow[];
  sent: number;
}

function captureDeps(error: { code?: string | null; message: string } | null = null) {
  const captured: Captured = { rows: [], sent: 0 };
  return {
    captured,
    deps: {
      insert: async (row: X402PaymentLogRow) => {
        captured.rows.push(row);
        return { error };
      },
      send: async () => {
        captured.sent += 1;
        return { ok: true };
      },
    },
  };
}

const verifyFailure = captureDeps();
await logX402Payment(paidRequest(), response(402), settings, verifyFailure.deps);
check(
  'verify failure writes nothing and does not notify',
  verifyFailure.captured.rows.length === 0 && verifyFailure.captured.sent === 0,
);

const handlerFailure = captureDeps();
await logX402Payment(
  paidRequest(),
  response(502, { [X402_HANDLER_FAILED_HEADER]: '1' }),
  settings,
  handlerFailure.deps,
);
check(
  'handler failure is written but not announced',
  handlerFailure.captured.rows.length === 1 &&
    handlerFailure.captured.rows[0]?.status === 'failed' &&
    handlerFailure.captured.sent === 0,
);

const successful = captureDeps();
await logX402Payment(
  paidRequest(),
  response(200, { 'payment-response': encode(settledReceipt) }),
  settings,
  successful.deps,
);
check(
  'settled payment is written and announced exactly once',
  successful.captured.rows.length === 1 && successful.captured.sent === 1,
);

const withMeta = captureDeps();
await logX402Payment(
  paidRequest(),
  response(200, { 'payment-response': encode(settledReceipt) }),
  settings,
  withMeta.deps,
  { latencyMs: 42, requestId: 'req-meta' },
);
check(
  'latency, request id and bazaar status are attached to the row',
  withMeta.captured.rows[0]?.latency_ms === 42 &&
    withMeta.captured.rows[0]?.request_id === 'req-meta' &&
    withMeta.captured.rows[0]?.bazaar_status === 'absent',
  JSON.stringify(withMeta.captured.rows[0]),
);

const challengeRows: X402ChallengeLogRow[] = [];
await logX402Challenge(
  request({ 'payment-signature': encode({ x402Version: 2 }) }),
  response(402),
  {
    insert: async (row) => {
      challengeRows.push(row);
      return { error: null };
    },
  },
  { requestId: 'req-challenge' },
);
check(
  'challenge is journaled separately from a payment',
  challengeRows.length === 1 &&
    challengeRows[0]?.kind === 'paid' &&
    challengeRows[0]?.request_id === 'req-challenge',
  JSON.stringify(challengeRows[0]),
);

const duplicate = captureDeps({ code: '23505', message: 'duplicate key value' });
await logX402Payment(
  paidRequest(),
  response(200, { 'payment-response': encode(settledReceipt) }),
  settings,
  duplicate.deps,
);
check('duplicate tx is not announced a second time', duplicate.captured.sent === 0);

const noReceipt = captureDeps();
await logX402Payment(paidRequest(), response(200), settings, noReceipt.deps);
check(
  'settled response without a decodable receipt writes nothing',
  noReceipt.captured.rows.length === 0 && noReceipt.captured.sent === 0,
);

/* ------------------------------- защитный код ---------------------------- */

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const routeSrc = read('app/api/ai-search/audit/paid/route.ts');
const serverSrc = read('lib/x402/server.ts');
const paymentsSrc = read('lib/x402/payments.ts');
const migration = read('supabase/migrations/127_x402_payments_hardening.sql');

check(
  'facilitator timeout is bounded below the client timeout',
  /timeoutMs:\s*10_000/.test(serverSrc),
);
check(
  'discovery caches capabilities and is rate limited',
  routeSrc.includes('ensureCapabilities(') &&
    routeSrc.includes('x402-discovery:') &&
    routeSrc.includes('CAPABILITIES_TTL_MS'),
);
check(
  'facilitator failures return 503 with Retry-After',
  routeSrc.includes('facilitatorFailure(') &&
    routeSrc.includes("'retry-after': '30'") &&
    routeSrc.includes('paidAuditMarked'),
);
check(
  'CDP without keys fails closed before touching the facilitator',
  routeSrc.includes('cdpCreateAuthHeaders') &&
    routeSrc.includes('isCdpFacilitator') &&
    routeSrc.includes('нет ключей CDP'),
);
check(
  'journal insert is abortable and handles duplicate tx',
  paymentsSrc.includes('.abortSignal(AbortSignal.timeout(INSERT_TIMEOUT_MS))') &&
    paymentsSrc.includes("'23505'"),
);
check(
  'migration 127 keeps only successful txs unique and locks grants',
  migration.includes('where status = \'success\' and tx_hash is not null') &&
    migration.includes('revoke all on public.x402_payments from public, anon, authenticated') &&
    migration.includes("values ('127', '127_x402_payments_hardening')"),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
