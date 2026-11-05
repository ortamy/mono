// Кредиты маркетплейса (миграция 088): веса, лимиты, возврат и период.
//
// Тест статический и чистый: ни сети, ни Supabase. Сторожит решения, которые
// легко откатить незаметно:
//  - «кредит = прогон с весами», а не вызов инструмента;
//  - отсутствие кредитного лимита закрывает запуск, а не открывает безлимит
//    (старый баг mindful/super: runsPerMonth = null при цене 0);
//  - факт никогда не превышает резерв, а разница возвращается клиенту;
//  - ошибка до результата возвращает всё (settleDelta(planned, 0) === -planned);
//  - период считается по UTC, иначе у клиента два разных остатка в двух местах.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const {
  actualCredits,
  creditLimit,
  currentMonthStartISO,
  currentPeriodDate,
  isUnpaidTier,
  maxCreditsPerRun,
  plannedCredits,
  settleDelta,
} = await import('../lib/marketplace/credits.ts');
const { normalizeLimits, SAFE_LIMITS } = await import('../lib/marketplace/capabilities.ts');

/* ------------------------------- Лимит периода ------------------------------ */

const standard = normalizeLimits({
  runsPerMonth: 5,
  artifacts: [],
  modes: ['contract'],
  maxPagesPerRun: 1,
  safetyRunsPerDay: 20,
});

check('explicit creditsPerMonth wins', creditLimit({ ...standard, creditsPerMonth: 42 }) === 42);
check('credits fall back to runsPerMonth', creditLimit(standard) === 5);
check(
  'unmigrated mindful (runsPerMonth=null) is closed, not unlimited',
  creditLimit(normalizeLimits({ runsPerMonth: null, artifacts: [], modes: [] })) === 0,
);
check(
  'missing limits (no credits, no runs) are closed',
  creditLimit(normalizeLimits({})) === 0,
);
check('SAFE_LIMITS closes credits', creditLimit(SAFE_LIMITS) === 0);
check(
  'negative credits do not open a run',
  creditLimit({ ...standard, creditsPerMonth: -10 }) === 0,
);

/* ------------------------------ Нормализация ------------------------------- */

const normalized = normalizeLimits({
  runsPerMonth: 4,
  creditsPerMonth: 20,
  maxCreditsPerRun: 6,
  maxToolCallsPerRun: 8,
  artifacts: ['llms_txt'],
  modes: ['contract', 'acceptance'],
  maxPagesPerRun: 2,
});
check('normalize keeps creditsPerMonth', normalized.creditsPerMonth === 20);
check('normalize keeps maxCreditsPerRun', normalized.maxCreditsPerRun === 6);
check('normalize keeps maxToolCallsPerRun', normalized.maxToolCallsPerRun === 8);
check(
  'normalize does not invent credits when absent',
  normalizeLimits({ runsPerMonth: 4 }).creditsPerMonth === null,
);
check(
  'normalize rejects negative credits',
  normalizeLimits({ creditsPerMonth: -3 }).creditsPerMonth === null,
);
check(
  'normalize rejects NaN credits',
  normalizeLimits({ creditsPerMonth: Number.NaN }).creditsPerMonth === null,
);

/* ---------------------------------- Веса ----------------------------------- */

const superLimits = normalizeLimits({
  creditsPerMonth: 50,
  maxCreditsPerRun: 8,
  maxPagesPerRun: 3,
  artifacts: ['jsonld', 'llms_txt', 'capability_manifest'],
  modes: ['contract', 'acceptance', 'orchestration'],
});

check(
  'standard contract run costs 1 credit',
  plannedCredits({ limits: standard, mode: 'contract' }) === 1,
);
check(
  'full super run is capped at 8',
  plannedCredits({ limits: superLimits, mode: 'acceptance' }) === 8,
  String(plannedCredits({ limits: superLimits, mode: 'acceptance' })),
);

const tinyCap = normalizeLimits({
  maxCreditsPerRun: 3,
  maxPagesPerRun: 3,
  artifacts: ['jsonld', 'llms_txt'],
});
check(
  'planned credits never exceed the per-run cap',
  plannedCredits({ limits: tinyCap, mode: 'acceptance' }) === 3,
);
check('maxCreditsPerRun default is safe', maxCreditsPerRun({ ...standard, maxCreditsPerRun: null }) === 8);
check(
  'unlimited pages are planned up to the cap, not to 1',
  plannedCredits({
    limits: normalizeLimits({ maxPagesPerRun: null, maxCreditsPerRun: 4, artifacts: [] }),
    mode: 'contract',
  }) === 4,
);

check(
  'actual run: base + one artifact',
  actualCredits({ limits: superLimits, mode: 'contract', pages: 1, artifacts: 1 }) === 2,
);
check(
  'actual run: three pages and three artifacts',
  actualCredits({ limits: superLimits, mode: 'contract', pages: 3, artifacts: 3 }) === 6,
);
check(
  'actual acceptance adds 2',
  actualCredits({ limits: superLimits, mode: 'acceptance', pages: 1, artifacts: 0 }) === 3,
);
check(
  'actual clamps artifacts by cap',
  actualCredits({ limits: tinyCap, mode: 'contract', pages: 1, artifacts: 99 }) === 3,
);

/* --------------------------------- Возврат --------------------------------- */

check('no refund when fact equals reserve', settleDelta(4, 4) === 0);
check('refund the unused difference', settleDelta(6, 3) === -3);
check('failed run refunds everything', settleDelta(6, 0) === -6);
check('fact cannot exceed reservation', settleDelta(6, 99) === 0);
check('negative actual clamps to full refund', settleDelta(2, -5) === -2);

/* ---------------------------------- Период --------------------------------- */

check(
  'month start is UTC first day',
  currentMonthStartISO(Date.UTC(2026, 10, 5, 23, 30)) === '2026-11-01T00:00:00.000Z',
);
check(
  'period date is YYYY-MM-DD',
  currentPeriodDate(Date.UTC(2026, 10, 5, 23, 30)) === '2026-11-01',
);

/* ------------------------------- Платный тариф ------------------------------ */

check('zero price is an unpaid tier', isUnpaidTier(0) === true);
check('negative price is an unpaid tier', isUnpaidTier(-1) === true);
check('NaN price is an unpaid tier', isUnpaidTier(Number.NaN) === true);
check('positive price is purchasable', isUnpaidTier(99) === false);

/* --------------------------- Контракт роутов (088) -------------------------- */

const { readFileSync } = await import('node:fs');
const routeSource = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const dashboardRoute = routeSource('app/api/dashboard/marketplace/agents/run/route.ts');
const adminRoute = routeSource('app/api/admin/agents/run/route.ts');

check(
  'dashboard run reserves credits before the model call',
  dashboardRoute.indexOf('reserveCredits(') > 0 &&
    dashboardRoute.indexOf('reserveCredits(') < dashboardRoute.indexOf('runAgentReport('),
);
check('dashboard run refunds in the failure branch', dashboardRoute.includes('refundCredits('));
check('dashboard run settles after artifacts', dashboardRoute.includes('settleCredits('));
check('dashboard run blocks unpaid tiers', dashboardRoute.includes('isUnpaidTier('));
check('dashboard run writes credits to the run', dashboardRoute.includes('updateAgentRunCredits('));
check('admin run reserves and refunds too', adminRoute.includes('reserveCredits(') && adminRoute.includes('refundCredits('));
check('admin run settles credits', adminRoute.includes('settleCredits('));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
