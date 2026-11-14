// Этап 3: наблюдаемость x402 — челленджи, пробы, поля разбора.
//
// Проверяем то, что нельзя проверить «на глаз» без прода:
//   • 402-челлендж отличается от платежа и делится на discovery/paid;
//   • IP не уходит в БД открытым, только hash;
//   • B2A-срез считает Bazaar, классы ошибок, 402→settle и uptime;
//   • проба paid_api считает здоровьем 402, а не 200;
//   • миграция 128 аддитивна и создаёт нужные таблицы/колонки.
import { readFileSync } from 'node:fs';

import { buildB2aSummary } from '../lib/admin/x402-payments.ts';
import {
  challengeLogRow,
  hashX402Ip,
} from '../lib/x402/payments.ts';
import {
  runServiceChecks,
  summarizeServiceChecks,
  type ServiceCheckRow,
} from '../lib/admin/service-checks.ts';
import type {
  AdminX402ChallengeRow,
} from '../lib/admin/x402-challenges.ts';
import type { AdminX402PaymentRow } from '../lib/admin/types.ts';

const NOW = new Date(Date.UTC(2026, 10, 14, 12, 0, 0));
const HOUR = 60 * 60 * 1000;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function ago(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString();
}

function payment(overrides: Partial<AdminX402PaymentRow> = {}): AdminX402PaymentRow {
  return {
    id: 'p1',
    serviceId: 'aeo.audit.paid',
    status: 'success',
    amount: 1,
    asset: 'USDC',
    txHash: '0x' + 'a'.repeat(64),
    payer: '0xAAA',
    errorReason: null,
    bazaarStatus: 'declared',
    errorClass: null,
    quotedAmountUsd: 1,
    network: 'eip155:8453',
    httpStatus: 200,
    latencyMs: 900,
    createdAt: ago(HOUR),
    ...overrides,
  };
}

/* ------------------------------ челленджи -------------------------------- */

const paidChallenge = challengeLogRow(
  new Request('https://getmono.site/api/ai-search/audit/paid/', {
    method: 'POST',
    headers: {
      'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2 })).toString('base64'),
      'user-agent': 'agent/1.0',
      'x-forwarded-for': '203.0.113.7',
    },
  }),
  new Response('{}', { status: 402 }),
  { requestId: 'req-1' },
);
check(
  'paid 402 becomes a paid challenge with signature',
  paidChallenge?.kind === 'paid' &&
    paidChallenge.has_signature === true &&
    paidChallenge.request_id === 'req-1' &&
    paidChallenge.method === 'POST',
  JSON.stringify(paidChallenge),
);
check(
  'IP is hashed, not stored open',
  paidChallenge?.ip_hash === hashX402Ip('203.0.113.7') &&
    paidChallenge?.ip_hash !== '203.0.113.7' &&
    (paidChallenge?.ip_hash?.length ?? 0) === 32,
);

const discoveryChallenge = challengeLogRow(
  new Request('https://getmono.site/api/ai-search/audit/paid/', { method: 'GET' }),
  new Response('{}', { status: 402 }),
);
check(
  'GET 402 is a discovery challenge, not a buyer',
  discoveryChallenge?.kind === 'discovery' && discoveryChallenge.has_signature === false,
);
check(
  'non-402 is not a challenge',
  challengeLogRow(
    new Request('https://getmono.site/api/ai-search/audit/paid/', { method: 'POST' }),
    new Response('{}', { status: 200 }),
  ) === null,
);

/* --------------------------- B2A: новые поля ----------------------------- */

const challenges: AdminX402ChallengeRow[] = [
  { id: 'c1', kind: 'paid', hasSignature: true, resource: '/paid', createdAt: ago(HOUR) },
  { id: 'c2', kind: 'paid', hasSignature: false, resource: '/paid', createdAt: ago(2 * HOUR) },
  { id: 'c3', kind: 'discovery', hasSignature: false, resource: '/paid', createdAt: ago(3 * HOUR) },
];

const checks: ServiceCheckRow[] = [
  {
    target: 'paid_api',
    ok: true,
    status_code: 402,
    latency_ms: 120,
    error: null,
    checked_at: ago(HOUR),
  },
  {
    target: 'openapi',
    ok: false,
    status_code: 500,
    latency_ms: 80,
    error: 'expected 200, got 500',
    checked_at: ago(HOUR),
  },
  {
    target: '402index_file',
    ok: true,
    status_code: 200,
    latency_ms: 40,
    error: null,
    checked_at: ago(2 * HOUR),
  },
];

const summary = buildB2aSummary(
  [
    payment({ id: 's1' }),
    payment({
      id: 'f1',
      status: 'failed',
      txHash: null,
      payer: null,
      bazaarStatus: 'absent',
      errorClass: 'facilitator',
      errorReason: 'facilitator timeout',
      createdAt: ago(2 * HOUR),
    }),
  ],
  { now: NOW, windowDays: 30, challenges, serviceChecks: checks },
);

check(
  'Bazaar declared share is computed',
  summary.bazaar.declared === 1 && summary.bazaar.absent === 1 && summary.bazaar.declaredPct === 50,
  JSON.stringify(summary.bazaar),
);
check(
  'errors are grouped by class',
  summary.errors.length === 1 &&
    summary.errors[0]?.errorClass === 'facilitator' &&
    summary.errors[0]?.count === 1,
  JSON.stringify(summary.errors),
);
check(
  '402→settle uses paid challenges, not discovery',
  summary.challenges30d === 2 &&
    summary.signedChallenges30d === 1 &&
    summary.discoveryChallenges30d === 1 &&
    summary.challengeToSettlePct === 50,
  `${summary.challenges30d}/${summary.signedChallenges30d}/${summary.challengeToSettlePct}`,
);
check(
  'uptime comes from probes and paid_api is 402-healthy',
  summary.availability24hPct === 100 &&
    summary.probes.paidApiOk === true &&
    summary.probes.openapiOk === false &&
    summary.probes.wellKnownOk === true,
  `${summary.availability24hPct}/${summary.probes.openapiOk}`,
);
check(
  'daily series is 90 days for the 90-day chart',
  summary.daily.length === 90,
  String(summary.daily.length),
);
check(
  'latency p50/p95 come from the journal',
  summary.latencyP50Ms === 900 && summary.latencyP95Ms === 900,
  `${summary.latencyP50Ms}/${summary.latencyP95Ms}`,
);

/* ------------------------------- пробы ----------------------------------- */

const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.includes('/api/health')) return new Response('{}', { status: 200 });
  if (url.includes('/openapi.json')) return new Response('{}', { status: 200 });
  if (url.includes('/.well-known/')) return new Response('ok', { status: 404 });
  // paid API: 402 — здоровый ответ, не 200.
  return new Response('{}', { status: 402 });
};

const probed = await runServiceChecks({ fetchImpl: fakeFetch, now: NOW, timeoutMs: 100 });
check(
  'probes expect 402 from paid_api and 200 from files',
  probed.find((row) => row.target === 'paid_api')?.ok === true &&
    probed.find((row) => row.target === 'openapi')?.ok === true &&
    probed.find((row) => row.target === '402index_file')?.ok === false &&
    probed.length === 4,
);
const probeSummary = summarizeServiceChecks(probed);
check(
  'probe summary computes availability and latest',
  probeSummary.availabilityPct === 100 &&
    probeSummary.latest.paid_api?.ok === true &&
    probeSummary.lastProbeAt === NOW.toISOString(),
);

/* ------------------------------ миграция 128 ----------------------------- */

const migration = readFileSync(
  new URL('../supabase/migrations/128_x402_observability.sql', import.meta.url),
  'utf8',
);
check(
  'migration 128 adds the seven payment columns',
  ['bazaar_status', 'facilitator_host', 'http_status', 'latency_ms', 'error_class',
    'quoted_amount_usd', 'request_id'].every((column) => migration.includes(column)),
);
check(
  'migration 128 creates challenges and service checks',
  migration.includes('create table if not exists public.x402_challenges') &&
    migration.includes('create table if not exists public.service_checks') &&
    migration.includes("values ('128', '128_x402_observability')"),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
