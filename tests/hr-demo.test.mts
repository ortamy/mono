// HR-вертикаль: клиентские агенты, миграции 068/070 и демо-сид для Дианы.
//
// Проверяем то, что легко разъезжается между пятью местами: файловый сид
// (`SEED_AGENTS`), SQL-миграция, бэкфилл журнала 042, скрипт демо и проекция
// Battle Card в кабинет. Сеть и Supabase не нужны: стора-GET работает в
// файловом fallback во временной папке.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-hr-demo-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const store = await import('../lib/agents/store.ts');
const { isStubAgent } = await import('../lib/agents/types.ts');
const { isDemoCabinetAccount } = await import('../lib/accounts/demo.ts');

const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');

const MIGRATION = 'supabase/migrations/068_client_hr_hunter.sql';
const MIGRATION_070 = 'supabase/migrations/070_client_aeo_agents.sql';
const LEDGER = 'supabase/migrations/042_migration_guardian.sql';
const SCRIPT = 'scripts/seed-diana-demo.mts';

try {
  /* ------------------------------- агент -------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === 'client-hr-hunter');

  check('seed includes client-hr-hunter', Boolean(agent));
  check('agent name is HR Lead Hunter', agent?.name === 'HR Lead Hunter', agent?.name);
  check('agent belongs to the client category', agent?.category === 'client', agent?.category);
  check(
    'agent is an on-demand worker',
    agent?.agentType === 'worker' && agent?.priority === 'on-demand' && agent?.frequency === 'As needed',
  );
  check('agent is a launch-blocked stub', isStubAgent('client-hr-hunter'));

  /* -------------------- две новые клиентские роли (070) ------------------- */

  const aeo = agents.find((row) => row.slug === 'client-aeo-auditor');
  const concierge = agents.find((row) => row.slug === 'client-concierge');

  check('seed includes client-aeo-auditor', Boolean(aeo));
  check('seed includes client-concierge', Boolean(concierge));
  check('AEO auditor is named AEO-аудитор', aeo?.name === 'AEO-аудитор', aeo?.name);
  check('concierge is named Консьерж', concierge?.name === 'Консьерж', concierge?.name);
  check(
    'both new agents belong to the client category',
    aeo?.category === 'client' && concierge?.category === 'client',
    `${aeo?.category}/${concierge?.category}`,
  );
  check(
    'both new agents are launch-blocked stubs',
    isStubAgent('client-aeo-auditor') && isStubAgent('client-concierge'),
  );
  check(
    'both new agents stay idle workers without a task',
    aeo?.status === 'idle' &&
      concierge?.status === 'idle' &&
      aeo?.agentType === 'worker' &&
      concierge?.agentType === 'worker',
  );
  check(
    'the AEO auditor is a weekly routine role',
    aeo?.priority === 'routine' && aeo?.frequency === 'Weekly',
    `${aeo?.priority}/${aeo?.frequency}`,
  );
  check(
    'the concierge is a daily critical role',
    concierge?.priority === 'critical' && concierge?.frequency === 'Daily',
    `${concierge?.priority}/${concierge?.frequency}`,
  );

  /* ------------------------------ миграция ------------------------------ */

  const sql = read(MIGRATION);
  check('migration 068 exists', sql.length > 0);
  check(
    'migration inserts the same slug and name',
    sql.includes("'client-hr-hunter'") && sql.includes("'HR Lead Hunter'"),
  );
  check("migration sets category 'client'", sql.includes("'client'"));
  check(
    'migration normalizes the row on conflict',
    sql.includes('on conflict (slug) do update') && sql.includes('category = excluded.category'),
  );
  check(
    'migration self-records in applied_migrations',
    sql.includes("'068', '068_client_hr_hunter'"),
  );
  check('guardian ledger backfills 068', read(LEDGER).includes("'068', '068_client_hr_hunter'"));

  /* --------------------------- миграция 070 ----------------------------- */

  const sql070 = read(MIGRATION_070);
  check('migration 070 exists', sql070.length > 0);
  check(
    'migration 070 inserts both slugs and names',
    ['client-aeo-auditor', 'client-concierge', 'AEO-аудитор', 'Консьерж'].every((token) =>
      sql070.includes(`'${token}'`),
    ),
  );
  check("migration 070 sets category 'client'", sql070.includes("'client'"));
  check(
    'migration 070 repeats the seed descriptions',
    Boolean(aeo?.description) &&
      Boolean(concierge?.description) &&
      sql070.includes(aeo!.description) &&
      sql070.includes(concierge!.description),
  );
  check(
    'migration 070 normalizes the rows on conflict',
    sql070.includes('on conflict (slug) do update') && sql070.includes('category = excluded.category'),
  );
  check(
    'migration 070 self-records in applied_migrations',
    sql070.includes("'070', '070_client_aeo_agents'"),
  );
  check('guardian ledger backfills 070', read(LEDGER).includes("'070', '070_client_aeo_agents'"));

  /* -------------------------------- сид --------------------------------- */

  const seed = read(SCRIPT);
  const demoFixtures = read('lib/accounts/demo.ts');
  check(
    'seed ensures all three client roles',
    ['client-hr-hunter', 'client-aeo-auditor', 'client-concierge'].every((slug) =>
      seed.includes(`'${slug}'`),
    ),
  );
  check(
    'seed repeats the store text for the two new roles',
    Boolean(aeo?.description) &&
      Boolean(concierge?.description) &&
      seed.includes(aeo!.description) &&
      seed.includes(concierge!.description),
  );
  check(
    'seed attaches the battle cards to the HR author role',
    seed.includes('AUTHOR_SLUG') && seed.includes('agentId: agent.id'),
  );
  check(
    'demo fixtures own the HR account email',
    demoFixtures.includes("HR_DEMO_EMAIL = 'diana@demo.com'"),
  );
  check(
    'seed reads the account identity from the shared fixture',
    seed.includes("'../lib/accounts/demo.ts'"),
  );
  check('seed opens the Mid-Market dashboard', seed.includes("setDashboardTier(account.id, 'mid')"));
  check(
    'demo fixtures own the neutral company name',
    demoFixtures.includes("HR_DEMO_COMPANY = 'HR Studio'"),
  );
  check(
    'seed creates three idempotent HR drafts',
    ['diana-demo:techtalent', 'diana-demo:hirebridge', 'diana-demo:peopleflow'].every((key) =>
      seed.includes(key),
    ),
  );
  check(
    'seed keeps the requested mobile careers-page pain point',
    seed.includes('Careers page is not mobile-friendly'),
  );
  const recommendedChannels = seed.match(/recommendedChannel: '([a-z]+)'/g) ?? [];
  check(
    'every card recommends the channel it is executed through',
    recommendedChannels.length === 3 &&
      recommendedChannels.every((line) => line === "recommendedChannel: 'telegram'"),
    recommendedChannels.join(', '),
  );
  check(
    'seed pitches staffing, not the studio website',
    seed.includes('HR Studio закрывает такие роли') && seed.includes('сорсинг-команду'),
  );
  check(
    'seed retires the first-version drafts',
    seed.includes('LEGACY_DEDUPE_KEYS') && seed.includes("'hr-demo:techtalent'"),
  );
  check(
    'seed validates send_telegram payloads with battle cards',
    seed.includes("parseActionPayload('send_telegram'") &&
      seed.includes('battleCard: draft.card') &&
      seed.includes("actionType: 'send_telegram'"),
  );
  check(
    'seed encodes battle-card fields from the OutreachBattleCard schema',
    [
      'clinicName:',
      'city:',
      'painPoint:',
      'revenueLoss:',
      'angle:',
      'loyaltyImpact:',
      'recommendedChannel:',
      'targetSocials:',
      'draftBody:',
    ].every((field) => seed.includes(field)),
  );
  check(
    'seed marks new drafts as demo so approval sends nothing',
    seed.includes("seed: 'demo'"),
  );
  check(
    'seed backfills the demo marker on existing drafts',
    seed.includes('updateActionDraft(existing.id, { payload: payload.payload })') &&
      seed.includes('existing.payload as { seed?: string }'),
  );

  /* ------------------------- живой профиль демо -------------------------- */

  check(
    'the demo predicate covers both showcases',
    isDemoCabinetAccount({ email: 'diana@demo.com', clinicName: '' }) &&
      isDemoCabinetAccount({ email: 'demo@clinic.ge', clinicName: '' }) &&
      !isDemoCabinetAccount({ email: 'owner@clinic.ge', clinicName: 'Real Clinic' }),
  );
  check(
    'demo fixtures own the HR knowledge base',
    demoFixtures.includes('HR_DEMO_KNOWLEDGE') &&
      ['## Услуги', '## Цены', '## Часы работы', '## Контакты'].every((heading) =>
        demoFixtures.includes(heading),
      ),
  );
  check(
    'seed writes the knowledge base into the account',
    seed.includes('knowledge: HR_DEMO_KNOWLEDGE') &&
      seed.includes('quickReplies: [...HR_DEMO_QUICK_REPLIES]'),
  );
  check(
    'seed fails loudly when readiness is not 100%',
    seed.includes('analyzeKnowledge(parseKnowledge(HR_DEMO_KNOWLEDGE))') &&
      seed.includes('planned.score !== 100'),
  );
  check(
    'seed moves the demo account to the growth plan',
    seed.includes("updateAccountPlan(accountId, 'growth'"),
  );
  check(
    'seed lights the executed-actions counter',
    seed.includes('EXECUTED_DRAFTS') &&
      seed.includes("status: 'approved'") &&
      seed.includes('executedAt: new Date(Date.now() - item.daysAgo'),
  );
  check(
    'seed marks the HR agent as running in Supabase',
    seed.includes("from('agents').update({ status: 'running' })"),
  );

  const metrics = read('lib/admin/metrics.ts');
  const adminOverview = read('lib/admin/overview.ts');
  check(
    'admin metrics exclude both demo cabinets',
    metrics.includes('isDemoCabinetAccount(account)') &&
      adminOverview.includes('isDemoCabinetAccount(account)'),
  );

  /* --------------------- проекция Battle Card в кабинет ------------------ */

  const route = read('app/api/dashboard/approvals/route.ts');
  check(
    'approvals route projects the battle card',
    route.includes('battleCard: clientBattleCard(draft') && route.includes('function clientBattleCard('),
  );
  check(
    'battle card is only projected for client agents',
    route.includes("agent.category !== 'client'") && route.includes('return null;'),
  );
  check(
    'battle card is re-parsed, not trusted from JSONB',
    route.includes('parseActionPayload(draft.actionType, draft.payload)'),
  );
  check(
    'contact links allow only safe schemes',
    route.includes('/^(mailto:|tel:|https:\\/\\/)/i'),
  );

  const panel = read('components/dashboard/midmarket-approvals-panel.tsx');
  check('panel renders battle-card blocks', panel.includes('action.battleCard') && panel.includes('NoteBlock'));
  check(
    'panel shows pain, angle and draft labels',
    panel.includes('copy.battleCard.pain') &&
      panel.includes('copy.battleCard.angle') &&
      panel.includes('copy.battleCard.draft'),
  );
  check('panel copies the draft body', panel.includes('<CopyButton') && panel.includes('iconOnly'));
  check('panel keeps the plain-text fallback', panel.includes('{action.text || copy.noText}'));

  /* ---------------------- запуск из кабинета (демо) ---------------------- */

  // Кнопка «Запустить» на карточке HR-агента не вызывает модель и не идёт в
  // админский роут: тот требует admin_token и отвечает 409 ролям-заглушкам.
  // Вместо этого сервер создаёт демо-черновик (`seed: 'demo'`) в очереди
  // одобрений — одобрение такого черновика ничего не отправляет.
  const runRoute = read('app/api/dashboard/agents/run/route.ts');
  check(
    'the client run route requires a cabinet session',
    runRoute.includes('accountByToken') && runRoute.includes('status: 401'),
  );
  check(
    'the client run route enforces the account scope before writing',
    runRoute.includes('filterClientAgents([agent], account)'),
  );
  check('the client run route only serves the HR demo role', runRoute.includes('agent.slug !== HR_HUNTER_SLUG'));
  check('the client run route marks the draft as demo', runRoute.includes("seed: 'demo'"));
  check(
    'the client run route never calls the model or the admin run route',
    !runRoute.includes('runAgentReport') && !runRoute.includes('/api/admin/agents/run'),
  );
  check('a pending run draft is reused instead of duplicated', runRoute.includes('RUN_DEDUPE_PREFIX'));
  check(
    'the run card is a demo fixture with a battle card',
    read('lib/accounts/demo.ts').includes('HR_DEMO_RUN_CARD'),
  );

  const agentsPanel = read('components/dashboard/enterprise-agents-panel.tsx');
  check(
    'the agents panel shows the run button only for the HR hunter',
    agentsPanel.includes('agent.slug === HR_HUNTER_SLUG') &&
      agentsPanel.includes("'/api/dashboard/agents/run'"),
  );
  check(
    'the run button reports success and errors',
    agentsPanel.includes('copy.run.done') && agentsPanel.includes('copy.run.error'),
  );

  /* ------------------------------- UI-словарь ---------------------------- */

  const i18n = read('lib/dashboard-i18n.ts');
  check(
    'approval labels stay generic in the RU copy',
    i18n.includes("approve: 'Одобрить'") && i18n.includes("reject: 'Отклонить'"),
  );
  check(
    'approval labels stay generic in the EN copy',
    i18n.includes("approve: 'Approve'") && i18n.includes("reject: 'Reject'"),
  );
  check(
    'battle-card copy exists in both languages',
    i18n.includes("pain: 'Боль'") &&
      i18n.includes("pain: 'Pain'") &&
      i18n.includes("draft: 'Черновик'") &&
      i18n.includes("draft: 'Draft'"),
  );
  check(
    'channel labels cover every outreach channel',
    i18n.includes("email: 'Почта'") && i18n.includes("website: 'Website'"),
  );
  check(
    'the client run button copy exists in RU and EN',
    i18n.includes("button: 'Запустить'") && i18n.includes("button: 'Run'"),
  );
  check(
    'run copy names the demo explicitly',
    i18n.includes("done: 'Демо-запуск") && i18n.includes("done: 'Demo run"),
  );
} catch (error) {
  fail += 1;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
