// IA-чистка админки: Ops уехал в «Наблюдаемость», из «Аналитики» убраны дубли.
//
// Статический тест: DOM нет, но именно швы ломаются молча —
//   • Ops-блоки остались в «Аналитике» и дублируют новую страницу;
//   • «Воронка» снова появилась карточкой, хотя есть отдельная вкладка;
//   • Ops-панель не подключена к «Наблюдаемости» и не грузит метрики;
//   • в режиме B2A остаются B2B-блоки.
import { readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const analytics = read('components/admin/analytics-panel.tsx');
const ops = read('components/admin/ops-panel.tsx');
const surface = read('components/admin/observability-surface.tsx');
const page = read('app/admin/(panel)/observability/page.tsx');
const finopsI18n = read('lib/admin-finops-i18n.ts');

/* ------------------------------ Аналитика -------------------------------- */

check(
  'analytics no longer renders LLM, API errors or warnings',
  !analytics.includes('t.analytics.llmTitle') &&
    !analytics.includes('t.analytics.errorsTitle') &&
    !analytics.includes('t.analytics.warningsTitle'),
);
check(
  'analytics no longer duplicates the funnel card',
  !analytics.includes('t.analytics.funnelTitle') && !analytics.includes('metrics.funnel.map'),
);
check(
  'analytics keeps B2A-only mode and switches its subtitle',
  analytics.includes("audience !== 'b2a'") &&
    analytics.includes("audience !== 'b2b'") &&
    analytics.includes('t.analytics.subtitleB2a'),
);
check(
  'B2A mode still renders the B2A widget and chart only',
  analytics.includes('<B2aWidget') && analytics.includes('<B2aDailyChart'),
);

/* --------------------------- Наблюдаемость ------------------------------- */

check(
  'observability has an Ops tab wired to OpsPanel',
  surface.includes("'ops'") &&
    surface.includes('OpsPanel') &&
    surface.includes('admin-surface-panel-ops'),
);
check(
  'observability tab label exists in both locales',
  finopsI18n.includes("ops: 'Ops'") && (finopsI18n.match(/ops: 'Ops'/g) ?? []).length === 2,
);
check(
  'Ops panel fetches admin metrics, not a new endpoint',
  ops.includes('fetchAdminMetrics') && !ops.includes('/api/admin/ops'),
);
check(
  'Ops panel renders LLM, errors and warnings',
  ops.includes('t.analytics.llmTitle') &&
    ops.includes('t.analytics.errorsTitle') &&
    ops.includes('t.analytics.warningsTitle'),
);
check(
  'observability page mentions the Ops tab',
  page.includes('«Ops»') || page.includes('Ops'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
