// Скоуп клиентского кабинета: вертикаль аккаунта решает, какие агенты и
// вкладки он видит.
//
// Проверяем то, что не видно в диффе глазами: демо Дианы показывает только
// HR-агента, клинический аккаунт — только клинические роли, а вкладка
// «Результаты» не остаётся в меню без своей панели и плитки. Правило живёт в
// `lib/dashboard-scope.ts` и читается с двух сторон — серверным роутом (JSON
// агентов, счётчик в сводке) и клиентским шеллом (сайдбар). Ошибка здесь — это
// либо утечка чужой вертикали в кабинет, либо кнопка, ведущая в скрытый экран.
//
// Сеть и Supabase не нужны: ростер берётся из файлового сида во временной
// папке, как в tests/hr-demo.test.mts.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-dashboard-scope-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { CLIENT_AGENT_SLUGS, dashboardScopeOf, filterClientAgents, HR_HUNTER_SLUG, tabIdsForScope } =
  await import('../lib/dashboard-scope.ts');
const { HR_DEMO_COMPANY, HR_DEMO_EMAIL, isHrDemoAccount } = await import('../lib/accounts/demo.ts');
const { tabIdsForTier } = await import('../lib/dashboard-tabs.ts');
const store = await import('../lib/agents/store.ts');

const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');

const DIANA = { email: HR_DEMO_EMAIL, clinicName: HR_DEMO_COMPANY };
const CLINIC = { email: 'demo@clinic.ge', clinicName: 'Dental House Tbilisi' };

try {
  /* ----------------------------- кто есть кто ----------------------------- */

  check('the seeded demo email is the HR account', isHrDemoAccount(DIANA));
  check(
    'email match ignores case and surrounding spaces',
    isHrDemoAccount({ email: '  Diana@Demo.COM ', clinicName: '' }),
  );
  check(
    'company name is a fallback when the email differs',
    isHrDemoAccount({ email: 'other@example.com', clinicName: '  hr   STUDIO ' }),
  );
  check('a clinic account is not the HR account', !isHrDemoAccount(CLINIC));
  check(
    'missing or empty identity is not the HR account',
    !isHrDemoAccount(null) && !isHrDemoAccount({ email: '', clinicName: '' }),
  );

  /* ------------------------------ агенты --------------------------------- */

  const hr = dashboardScopeOf(DIANA);
  check('HR scope shows exactly the HR hunter', hr.agentSlugs?.join(',') === 'client-hr-hunter', String(hr.agentSlugs));
  check('HR scope hides the outcomes tab', hr.hiddenTabs.join(',') === 'outcomes', hr.hiddenTabs.join(','));
  check('HR scope is the hr vertical', hr.vertical === 'hr');

  const clinic = dashboardScopeOf(CLINIC);
  check(
    'clinic scope shows the three clinic agents',
    clinic.agentSlugs?.join(',') === 'client-reception,client-sales,client-insights',
    String(clinic.agentSlugs),
  );
  check('clinic scope hides no tabs', clinic.hiddenTabs.length === 0);
  check('clinic scope is the clinic vertical', clinic.vertical === 'clinic');

  const unscoped = dashboardScopeOf(null);
  check(
    'a missing account is not scoped',
    unscoped.agentSlugs === null && unscoped.vertical === null && unscoped.hiddenTabs.length === 0,
  );

  const clientAgents = await store.listAgents({ category: 'client' });
  check('the client roster has four seeded agents', clientAgents.length === 4, String(clientAgents.length));

  const hrAgents = filterClientAgents(clientAgents, DIANA);
  check(
    'Diana sees exactly one agent — the HR hunter',
    hrAgents.length === 1 && hrAgents[0].slug === 'client-hr-hunter',
    hrAgents.map((agent) => agent.slug).join(','),
  );

  const clinicAgents = filterClientAgents(clientAgents, CLINIC);
  check(
    'a clinic account never sees the HR hunter',
    clinicAgents.length === 3 && clinicAgents.every((agent) => agent.slug !== 'client-hr-hunter'),
    clinicAgents.map((agent) => agent.slug).join(','),
  );

  const adminAgents = filterClientAgents(clientAgents, null);
  check('an admin request keeps the whole client roster', adminAgents.length === clientAgents.length);

  /* --------------------------- карта вертикалей --------------------------- */

  const mapped: readonly string[] = Object.values(CLIENT_AGENT_SLUGS).flat();
  check('vertical lists do not overlap', new Set(mapped).size === mapped.length);
  check(
    'every seeded client agent belongs to a vertical',
    clientAgents.every((agent) => mapped.includes(agent.slug)),
    clientAgents
      .filter((agent) => !mapped.includes(agent.slug))
      .map((agent) => agent.slug)
      .join(','),
  );
  check(
    'the HR hunter stays out of the clinic list',
    !(CLIENT_AGENT_SLUGS.clinic as readonly string[]).includes('client-hr-hunter'),
  );

  /* -------------------------------- вкладки ------------------------------- */

  check(
    'Diana’s mid tabs drop outcomes',
    tabIdsForScope('mid', dashboardScopeOf(DIANA)).join(',') ===
      'overview,approvals,agents,knowledge,settings',
    tabIdsForScope('mid', dashboardScopeOf(DIANA)).join(','),
  );
  check(
    'a clinic account keeps the full mid tab set',
    tabIdsForScope('mid', dashboardScopeOf(CLINIC)).join(',') === tabIdsForTier('mid').join(','),
  );
  check(
    'the SMB tab set is unaffected by the scope',
    tabIdsForScope('smb', dashboardScopeOf(DIANA)).join(',') === tabIdsForTier('smb').join(','),
  );
  check(
    'the enterprise tab set is unaffected by the scope',
    tabIdsForScope('enterprise', dashboardScopeOf(DIANA)).join(',') ===
      tabIdsForTier('enterprise').join(','),
  );

  /* ---------------------------- проводка в коде --------------------------- */

  const agentsRoute = read('app/api/dashboard/agents/route.ts');
  check('the agents route scopes the roster per account', agentsRoute.includes('filterClientAgents(agents, account)'));
  check(
    'the agents route keeps the client-category filter',
    agentsRoute.includes("store.listAgents({ category: 'client' })"),
  );
  // Регрессия: раньше админская кука обнуляла аккаунт (`admin ? null`), и любой
  // браузер с `admin_token` получал весь клиентский ростер — именно так демо
  // Дианы показывало три клинические роли. Аккаунт обязан разрешаться первым.
  check(
    'the agents route resolves the account before the admin cookie',
    agentsRoute.includes('const account = await accountByToken') &&
      agentsRoute.includes('const admin = !account && isAdminRequest(request)'),
  );
  check('an admin cookie never discards the account session', !agentsRoute.includes('admin ? null'));
  check(
    'the agents response is not cacheable',
    agentsRoute.includes("response.headers.set('cache-control', 'no-store')"),
  );
  check('the HR hunter slug has a single constant', HR_HUNTER_SLUG === 'client-hr-hunter');

  const metrics = read('lib/dashboard-metrics.ts');
  check('the overview counter uses the same scope', metrics.includes('filterClientAgents(agents, account)'));
  check(
    'the overview counter counts the visible agents',
    metrics.includes('total: visibleAgents.length') &&
      metrics.includes('visibleAgents.filter((agent) => agent.status === '),
  );

  const overviewRoute = read('app/api/dashboard/overview/route.ts');
  check('the overview route passes the account, not only its id', overviewRoute.includes('buildDashboardOverview(account)'));

  const shell = read('components/dashboard/dashboard-shell.tsx');
  check('the shell builds tabs through the scope', shell.includes('tabIdsForScope(tier, scope)'));
  check(
    'the shell does not mount a hidden outcomes panel',
    shell.includes("!scope.hiddenTabs.includes('outcomes')"),
  );

  const panel = read('components/dashboard/midmarket-overview-panel.tsx');
  check('the overview panel drops the outcomes tile when scoped', panel.includes("metric.id !== 'outcomes'"));
  check(
    'the overview panel uses three columns for the scoped tile count',
    panel.includes('lg:grid-cols-3') && panel.includes('visibleMetrics.length === 3'),
  );
  check(
    'the overview panel hides the outcomes shortcut when scoped',
    panel.includes('!hideOutcomes &&'),
  );
} catch (error) {
  fail += 1;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
