// B2A-срез админки: x402_payments → AdminMetrics.b2a.
//
// Тест чистый: `buildB2aSummary` принимает уже прочитанные строки и время,
// поэтому ни базы, ни сети. Ловим то, что чаще всего ломается молча:
//   • `failed.amount` попадает в выручку (там объявленная цена, а не списание);
//   • уникальные плательщики считаются по строкам, а не по кошелькам;
//   • settle rate при нуле попыток превращается в 0% вместо «нет данных»;
//   • «за всё время» путается с окном 30 дней;
//   • ряд графика короче окна и сумма графика не сходится с KPI.
import { buildB2aSummary } from '../lib/admin/x402-payments.ts';
import type { AdminX402PaymentRow } from '../lib/admin/types.ts';

const NOW = new Date(Date.UTC(2026, 10, 14, 12, 0, 0));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function ago(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString();
}

function row(
  id: string,
  status: 'success' | 'failed',
  overrides: Partial<AdminX402PaymentRow> = {},
): AdminX402PaymentRow {
  return {
    id,
    serviceId: 'aeo.audit.paid',
    status,
    amount: 1,
    asset: 'USDC',
    txHash: status === 'success' ? `0x${id}` : null,
    payer: null,
    errorReason: status === 'failed' ? 'settlement_failed' : null,
    createdAt: ago(HOUR),
    ...overrides,
  };
}

/* ------------------------------- пустое ---------------------------------- */

const empty = buildB2aSummary([], { now: NOW, windowDays: 30, source: 'unavailable' });
check('пусто: источник помечен unavailable', empty.source === 'unavailable');
check('пусто: выручка — ноль, а не NaN', empty.revenue30dUsd === 0 && empty.revenue24hUsd === 0);
check('пусто: settle rate = null, а не 0%', empty.settleRate24hPct === null);
check('пусто: ряд ровно 90 дней', empty.daily.length === 90, String(empty.daily.length));
check(
  'пусто: ряд из нулей, без пропусков',
  empty.daily.every((point) => point.success === 0 && point.failed === 0 && point.revenueUsd === 0),
);

/* ------------------------------- фикстура -------------------------------- */

const rows: AdminX402PaymentRow[] = [
  // Успех в 24 ч и в 30 днях, один и тот же кошелёк в разном регистре.
  row('s1', 'success', { payer: '0xAAA', createdAt: ago(3 * HOUR) }),
  row('s2', 'success', { payer: '0xaaa', createdAt: ago(2 * DAY) }),
  // Второй кошелёк — ещё один уникальный плательщик, но не повторный.
  row('s3', 'success', { payer: '0xBBB', createdAt: ago(5 * HOUR) }),
  // Отказ в 24 ч: сумма 5 — объявленная цена, в выручку попасть не должна.
  row('f1', 'failed', { amount: 5, createdAt: ago(4 * HOUR), errorReason: 'settlement_failed' }),
  // Прошлое окно: успех и отказ 35–40 дней назад.
  row('s4', 'success', { payer: '0xCCC', createdAt: ago(35 * DAY) }),
  row('f2', 'failed', { amount: 5, createdAt: ago(40 * DAY) }),
];

const summary = buildB2aSummary(rows, { now: NOW, windowDays: 30, limit: 6 });

check(
  'выручка 24 ч — только успех',
  summary.revenue24hUsd === 2,
  String(summary.revenue24hUsd),
);
check(
  'выручка 30 дн. — только успех',
  summary.revenue30dUsd === 3,
  String(summary.revenue30dUsd),
);
check(
  'failed.amount не попал в выручку',
  summary.revenue30dUsd !== 3 + 10,
  String(summary.revenue30dUsd),
);
check(
  'прошлое окно отдельно от текущего',
  summary.revenuePrev30dUsd === 1 && summary.callsPrev30d === 1,
  `${summary.revenuePrev30dUsd}/${summary.callsPrev30d}`,
);
check(
  'вызовы 24 ч / 30 дн.',
  summary.calls24h === 2 && summary.calls30d === 3,
  `${summary.calls24h}/${summary.calls30d}`,
);
check(
  'settle rate 24 ч = 2 успеха из 3 попыток',
  summary.settleRate24hPct === 66.7,
  String(summary.settleRate24hPct),
);
check(
  'уникальные плательщики — кошельки, не строки',
  summary.uniquePayers30d === 2,
  String(summary.uniquePayers30d),
);
check(
  'повторный плательщик — только 0xaaa',
  summary.repeatPayers30d === 1,
  String(summary.repeatPayers30d),
);
check(
  'концентрация топ-1 = 2/3',
  summary.topPayerSharePct === 66.7,
  String(summary.topPayerSharePct),
);
check(
  'последний settle и плательщик',
  summary.lastPayer === '0xAAA' && summary.lastSettledUsd === 1,
  `${summary.lastPayer}/${summary.lastSettledUsd}`,
);
check(
  'последний отказ и причина',
  summary.lastErrorReason === 'settlement_failed',
  String(summary.lastErrorReason),
);
check(
  'ряд 90 дней: успехи и отказы включают прошлые окна',
  summary.daily.reduce((total, point) => total + point.success, 0) === 4 &&
    summary.daily.reduce((total, point) => total + point.failed, 0) === 2,
);
check(
  'последние 30 дней ряда сходятся с KPI',
  summary.daily.slice(-30).reduce((total, point) => total + point.success, 0) === 3 &&
    summary.daily.slice(-30).reduce((total, point) => total + point.failed, 0) === 1,
);
check(
  'выборка помечена урезанной',
  summary.rowsRead === 6 && summary.truncated === true,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
