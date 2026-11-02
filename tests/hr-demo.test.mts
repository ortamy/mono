// HR-вертикаль: клиентский агент, миграция 068 и демо-сид для Дианы.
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

const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');

const MIGRATION = 'supabase/migrations/068_client_hr_hunter.sql';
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

  /* -------------------------------- сид --------------------------------- */

  const seed = read(SCRIPT);
  check('seed targets the demo account', seed.includes('diana@demo.com'));
  check('seed opens the Mid-Market dashboard', seed.includes("setDashboardTier(account.id, 'mid')"));
  check('seed uses HR Studio as the neutral company name', seed.includes("const DEMO_COMPANY = 'HR Studio'"));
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
} catch (error) {
  fail += 1;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
