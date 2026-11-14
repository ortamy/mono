// Health Score v2: две группы бизнеса + Ops и жёсткие caps.
//
// Формула чистая, поэтому проверяется без базы и сети. Ловим то, что важнее
// всего не сломать:
//   • цель B2B считается по живому SKU $29 ($290), а не по удалённому $99;
//   • B2A не получает «здоровье» из выключенного приёма платежей;
//   • settle rate ниже 80% при достаточной выборке режет B2A;
//   • отсутствие settle 72 ч при отказах режет B2A;
//   • нехватка данных — нейтральные 50 и insufficientData, а не ноль.
import { computeHealthScore, healthBandOf } from '../lib/admin/health.ts';
import {
  HEALTH_GROUP_WEIGHTS,
  HEALTH_WEIGHTS,
  MRR_TARGET_USD,
} from '../lib/admin/health-config.ts';
import type { HealthInput } from '../lib/admin/health.ts';

const NOW = Date.UTC(2026, 10, 14, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function input(overrides: Partial<HealthInput> = {}): HealthInput {
  return {
    mrr: 290,
    billablePaidClients: 10,
    totalAccounts: 20,
    expiredAccounts: 0,
    expiringAccounts: 1,
    activePaidConversionPct: 50,
    activeRatioPct: 60,
    leadsDeltaPct: 0,
    registrationsDeltaPct: 0,
    waitingNow: 0,
    errors: 0,
    llmRequests: 100,
    warningsCount: 0,
    storageMode: 'supabase',
    b2aConfigured: true,
    b2aSource: 'supabase',
    b2aRevenue30dUsd: 100,
    b2aCalls24h: 5,
    b2aCalls30d: 100,
    b2aFailed24h: 0,
    b2aSettleRate24hPct: 100,
    b2aUniquePayers30d: 3,
    b2aLastSettledAt: new Date(NOW - HOUR).toISOString(),
    b2aAvailabilityPct: null,
    ...overrides,
  };
}

/* ------------------------------- константы ------------------------------- */

check('MRR target is the live $29 SKU × 10', MRR_TARGET_USD === 290, String(MRR_TARGET_USD));
check(
  'group weights sum to 100',
  Object.values(HEALTH_GROUP_WEIGHTS).reduce((a, b) => a + b, 0) === 100,
);
check(
  'B2B component weights sum to 100',
  Object.values(HEALTH_WEIGHTS).reduce((a, b) => a + b, 0) === 100,
);

/* -------------------------------- здоровый ------------------------------- */

const healthy = computeHealthScore(input(), NOW);
check('three groups', healthy.groups.length === 3, String(healthy.groups.length));
check(
  'B2B score is high when MRR, conversion and activity are on target',
  healthy.groups.find((group) => group.id === 'b2b')?.score === 93,
  String(healthy.groups.find((group) => group.id === 'b2b')?.score),
);
check(
  'B2A score is high when calls, payers and revenue are on target',
  healthy.groups.find((group) => group.id === 'b2a')?.score === 88,
  String(healthy.groups.find((group) => group.id === 'b2a')?.score),
);
check('overall is the weighted average of the three groups', healthy.score === 92, String(healthy.score));
check('healthy caps are not applied', healthy.caps.every((cap) => !cap.applied));
check(
  'availability has no probes yet and is honest about it',
  healthy.lowConfidence === true &&
    healthy.groups.find((group) => group.id === 'b2a')?.score === 88,
);
check('band 92 is strong', healthBandOf(healthy.score) === 'strong');

const withProbes = computeHealthScore(input({ b2aAvailabilityPct: 100 }), NOW);
check(
  'probes feed the availability component',
  withProbes.groups.find((group) => group.id === 'b2a')?.score === 100 &&
    withProbes.lowConfidence === false,
  String(withProbes.groups.find((group) => group.id === 'b2a')?.score),
);

/* ------------------------------- settle cap ------------------------------ */

const settleCap = computeHealthScore(
  input({ b2aSettleRate24hPct: 50, b2aCalls24h: 5, b2aFailed24h: 5 }),
  NOW,
);
check(
  'settle below 80% with 10 attempts caps B2A at 60',
  settleCap.groups.find((group) => group.id === 'b2a')?.score === 60 &&
    settleCap.caps.find((cap) => cap.id === 'settle-rate')?.applied === true,
  String(settleCap.groups.find((group) => group.id === 'b2a')?.score),
);

/* ------------------------------ x402 disabled ---------------------------- */

const disabled = computeHealthScore(
  input({
    b2aConfigured: false,
    b2aRevenue30dUsd: 0,
    b2aCalls24h: 0,
    b2aCalls30d: 0,
    b2aFailed24h: 0,
    b2aSettleRate24hPct: null,
    b2aUniquePayers30d: 0,
    b2aLastSettledAt: null,
  }),
  NOW,
);
check(
  'x402 off caps B2A at 20',
  disabled.groups.find((group) => group.id === 'b2a')?.score === 20 &&
    disabled.caps.find((cap) => cap.id === 'x402-disabled')?.applied === true,
  String(disabled.groups.find((group) => group.id === 'b2a')?.score),
);
check('x402 off caps the total at 55', disabled.score <= 55, String(disabled.score));
check('x402 off is reflected in HealthScore', disabled.b2aConfigured === false);

/* ------------------------------ no settle 72h ---------------------------- */

const silent = computeHealthScore(
  input({
    b2aFailed24h: 2,
    b2aSettleRate24hPct: 0,
    b2aLastSettledAt: new Date(NOW - 100 * HOUR).toISOString(),
  }),
  NOW,
);
check(
  'no settle for 72h with failures caps B2A at 50',
  silent.groups.find((group) => group.id === 'b2a')?.score === 50 &&
    silent.caps.find((cap) => cap.id === 'no-settle-72h')?.applied === true,
  String(silent.groups.find((group) => group.id === 'b2a')?.score),
);

/* ------------------------------- no data --------------------------------- */

const noData = computeHealthScore(
  input({
    b2aSource: 'unavailable',
    b2aRevenue30dUsd: 0,
    b2aCalls24h: 0,
    b2aCalls30d: 0,
    b2aFailed24h: 0,
    b2aSettleRate24hPct: null,
    b2aUniquePayers30d: 0,
    b2aLastSettledAt: null,
    totalAccounts: 0,
    billablePaidClients: 0,
    mrr: 0,
  }),
  NOW,
);
check(
  'unavailable journal does not pretend B2A is zero',
  noData.groups.find((group) => group.id === 'b2a')?.score === 50 &&
    noData.groups.find((group) => group.id === 'b2a')?.insufficientData === true,
  String(noData.groups.find((group) => group.id === 'b2a')?.score),
);
check('missing data lowers confidence', noData.lowConfidence === true);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
