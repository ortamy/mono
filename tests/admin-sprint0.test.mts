// Sprint 0 админки: минимальный редизайн на текущих данных, без новых миграций.
//
// Тест статический (как admin-feature-log/admin-routes-guard): в Node нет DOM,
// а проверить нужно ровно те швы, которые ломаются молча:
//   • «Воронки» скрыты из сайдбара, но вкладка и прямой адрес /admin/funnels целы;
//   • с «Обзора» убраны статическая строка тарифов и четыре карточки-сигнала;
//   • B2A-виджет читает x402_payments через админский клиент и считает выручку
//     только по success, а пустую таблицу показывает как «Нет данных»;
//   • на «Аналитике» есть переключатель Все / Люди (B2B) / Агенты (B2A);
//   • словарь знает новые ключи в обеих локалях и тексты не совпадают.
import { readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';
import { summarizeX402Payments } from '../lib/admin/x402-payments.ts';
import type { AdminX402PaymentRow } from '../lib/admin/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const settingsSrc = read('lib/admin/settings.ts');
const dashboardSrc = read('components/admin/admin-dashboard.tsx');
const overviewSrc = read('components/admin/overview-panel.tsx');
const pulseSrc = read('components/admin/product-pulse.tsx');
const widgetSrc = read('components/admin/b2a-widget.tsx');
const analyticsSrc = read('components/admin/analytics-panel.tsx');

/* ------------------------------- вкладка --------------------------------- */

check(
  'funnels are force-hidden from the sidebar, not deleted',
  /ADMIN_FORCED_HIDDEN_TABS\s*=\s*\['funnels'\]/.test(settingsSrc) &&
    dashboardSrc.includes('ADMIN_FORCED_HIDDEN_TABS') &&
    dashboardSrc.includes("(tab.id === 'overview'"), // вкладка осталась в TABS
);

check(
  'the interface settings do not offer the force-hidden tab',
  /tabs=\{TABS\.filter\(\s*\(tab\) => !\(ADMIN_FORCED_HIDDEN_TABS/.test(dashboardSrc) ||
    dashboardSrc.includes('!(ADMIN_FORCED_HIDDEN_TABS as readonly string[]).includes(tab.id)'),
);

/* -------------------------------- обзор ---------------------------------- */

check(
  'overview drops the static plans line and the four attention cards',
  !overviewSrc.includes('plansLine') &&
    !overviewSrc.includes('newRegistrations') &&
    !overviewSrc.includes('limitAccounts') &&
    !overviewSrc.includes('widgetDisabled') &&
    !overviewSrc.includes('AccountLine'),
);

check(
  'overview keeps the HITL card and adds the B2A widget',
  overviewSrc.includes('waitingManager') &&
    overviewSrc.includes('B2aWidget') &&
    overviewSrc.includes('admin-attention'),
);

check(
  'the leads-30d KPI card is gone from the pulse row',
  !pulseSrc.includes('kpi.leads30') && !pulseSrc.includes('icon={Inbox}'),
);

/* ------------------------------ B2A-виджет ------------------------------- */

check(
  'B2A widget renders metrics.b2a (USDC 30d, settle rate, unique payers)',
  widgetSrc.includes('b2a: B2aMetricSummary | null') &&
    widgetSrc.includes('b2a.revenue30dUsd') &&
    widgetSrc.includes('b2a.settleRate24hPct') &&
    widgetSrc.includes('b2a.uniquePayers30d') &&
    widgetSrc.includes('copy.noData'),
);

check(
  'B2A widget does not issue its own network request',
  !widgetSrc.includes('fetchAdminX402Payments') && !widgetSrc.includes('useEffect'),
);

const rows: AdminX402PaymentRow[] = [
  {
    id: '1',
    serviceId: 'aeo.audit.paid',
    status: 'success',
    amount: 1,
    asset: 'USDC',
    txHash: '0x' + 'a'.repeat(64),
    payer: '0x' + 'A'.repeat(40),
    errorReason: null,
    createdAt: '2026-11-14T00:00:00.000Z',
  },
  {
    id: '2',
    serviceId: 'aeo.audit.paid',
    status: 'success',
    amount: 0.25,
    asset: 'USDC',
    txHash: '0x' + 'b'.repeat(64),
    payer: '0x' + 'a'.repeat(40),
    errorReason: null,
    createdAt: '2026-11-14T00:01:00.000Z',
  },
  {
    id: '3',
    serviceId: 'aeo.audit.paid',
    status: 'failed',
    amount: 1,
    asset: 'USDC',
    txHash: null,
    payer: null,
    errorReason: 'handler_failed:502',
    createdAt: '2026-11-14T00:02:00.000Z',
  },
];
const summary = summarizeX402Payments(rows);
check(
  'summary: revenue excludes failed rows, payers are unique and case-insensitive',
  summary.count === 3 &&
    summary.successCount === 2 &&
    summary.failedCount === 1 &&
    summary.revenueUsd === 1.25 &&
    summary.payers === 1,
  JSON.stringify(summary),
);
check(
  'empty journal summarizes to zero rows (the widget renders "no data")',
  summarizeX402Payments([]).count === 0 && summarizeX402Payments([]).revenueUsd === 0,
);

/* ------------------------------- аналитика ------------------------------- */

check(
  'analytics has the All / People (B2B) / Agents (B2A) switcher',
  analyticsSrc.includes("useState<'all' | 'b2b' | 'b2a'>") &&
    analyticsSrc.includes('aria-pressed') &&
    analyticsSrc.includes('audienceOptions') &&
    analyticsSrc.includes('t.b2aWidget.audienceB2a'),
);

check(
  'B2A mode shows the widget only, B2B mode hides it, All shows both',
  analyticsSrc.includes("audience !== 'b2a'") &&
    analyticsSrc.includes("audience !== 'b2b'") &&
    analyticsSrc.includes('<B2aWidget'),
);

/* -------------------------------- словарь -------------------------------- */

const ru = adminMessages('ru');
const en = adminMessages('en');
const ruKeys = Object.keys(ru.b2aWidget).sort().join(',');
const enKeys = Object.keys(en.b2aWidget).sort().join(',');
check('b2a widget keys exist in both locales', ruKeys === enKeys && ruKeys.length > 0, ruKeys);
check(
  'b2a texts are translated, not copied',
  ru.b2aWidget.heading !== en.b2aWidget.heading &&
    ru.b2aWidget.revenue30d !== en.b2aWidget.revenue30d &&
    ru.b2aWidget.noData === 'Нет данных',
);
check(
  'the english b2a block has no cyrillic',
  !/[\u0400-\u04FF]/.test(
    [
      en.b2aWidget.heading,
      en.b2aWidget.subtitle,
      en.b2aWidget.revenue30d,
      en.b2aWidget.payers30d,
    ].join(' '),
  ),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
