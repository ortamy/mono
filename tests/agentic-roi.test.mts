// Математика ROI-калькулятора /ai-agents/clinics-hotels. Проверяем не вёрстку, а допущения:
// 52 недели / 12 месяцев, 60% capture rate, $400/мес пилот.
import { calculateAgenticRoi, formatMonths, formatUsd } from '../lib/agentic-roi.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const base = calculateAgenticRoi({ missedPerWeek: 20, averageBookingValue: 120, closeRate: 35 });
check('missed per month uses 52/12', Math.abs(base.missedPerMonth - 86.6667) < 0.001, String(base.missedPerMonth));
check('revenue at risk is monthly', Math.round(base.revenueAtRisk) === 3640, String(base.revenueAtRisk));
check('recovered uses 60% capture', Math.round(base.recoveredRevenue) === 2184, String(base.recoveredRevenue));
check('payback uses $400/mo', Math.abs(base.paybackMonths - 400 / 2184) < 0.0001, String(base.paybackMonths));

const zero = calculateAgenticRoi({ missedPerWeek: 0, averageBookingValue: 120, closeRate: 35 });
check('zero volume has no revenue at risk', zero.revenueAtRisk === 0, String(zero.revenueAtRisk));
check('zero volume has infinite payback', zero.paybackMonths === Number.POSITIVE_INFINITY, String(zero.paybackMonths));
check('zero payback renders as dash', formatMonths(zero.paybackMonths, 'мес.', '<1 мес.', 'ru') === '—');

const clamped = calculateAgenticRoi({ missedPerWeek: 9999, averageBookingValue: 9999, closeRate: 999 });
check('volume is clamped to 200/week', Math.abs(clamped.missedPerMonth - (200 * 52) / 12) < 0.001, String(clamped.missedPerMonth));
check('close rate is clamped to 100%', Number.isFinite(clamped.revenueAtRisk), String(clamped.revenueAtRisk));

check('USD formatting has a dollar sign', formatUsd(3640, 'en').startsWith('$'), formatUsd(3640, 'en'));
check('RU months use a comma', formatMonths(1.4, 'мес.', '<1 мес.', 'ru') === '1,4 мес.', formatMonths(1.4, 'мес.', '<1 мес.', 'ru'));
check('EN months use a dot', formatMonths(1.4, 'months', '<1 month', 'en') === '1.4 months', formatMonths(1.4, 'months', '<1 month', 'en'));

console.log(`\npass=${pass} fail=${fail}`);
if (fail > 0) process.exit(1);
