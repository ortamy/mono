// Сегменты кабинета: резолвер, наборы вкладок и границы API.
//
// Тест намеренно проверяет не разметку, а правила доступа: как тариф
// превращается в сегмент, какие вкладки видит каждый сегмент и что роуты
// кабинета авторизуются аккаунтом, а не админской кукой. Ошибка здесь — это
// либо чужая панель в кабинете, либо утечка очереди другого клиента.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { dashboardTierOf, isDashboardTier } = await import('../lib/accounts/types.ts');
const {
  DEFAULT_INTELLIGENCE_LEVEL,
  defaultIntelligenceLevelFor,
  intelligenceLevelOf,
  isIntelligenceLevel,
} = await import('../lib/accounts/types.ts');
const { tabIdsForTier, startTabForTier, fallbackTabForTier, SMB_TAB_IDS, MIDMARKET_TAB_IDS, ENTERPRISE_TAB_IDS } =
  await import('../lib/dashboard-tabs.ts');
const { dashboardMessages } = await import('../lib/dashboard-i18n.ts');

try {
  // --- Резолвер сегмента ----------------------------------------------------
  check('explicit tier wins over plan', dashboardTierOf('mid', 'growth') === 'mid');
  check('explicit enterprise wins', dashboardTierOf('enterprise', 'free') === 'enterprise');
  check('missing tier + enterprise plan → enterprise', dashboardTierOf(null, 'enterprise') === 'enterprise');
  check('missing tier + start plan → smb', dashboardTierOf(undefined, 'start') === 'smb');
  check('unknown tier falls back to plan', dashboardTierOf('bogus', 'enterprise') === 'enterprise');
  check('unknown tier + free → smb', dashboardTierOf('bogus', 'free') === 'smb');
  check('isDashboardTier accepts mid', isDashboardTier('mid'));
  check('isDashboardTier rejects mid-market spelling', !isDashboardTier('mid-market'));

  // --- Уровень интеллекта (миграция 069) ------------------------------------
  check('default intelligence is standard', DEFAULT_INTELLIGENCE_LEVEL === 'standard');
  check('SMB defaults to standard', defaultIntelligenceLevelFor('smb') === 'standard');
  check('Mid defaults to mindful', defaultIntelligenceLevelFor('mid') === 'mindful');
  check('Enterprise defaults to super-smart', defaultIntelligenceLevelFor('enterprise') === 'super-smart');
  check('explicit level wins over segment', intelligenceLevelOf('mindful', 'enterprise') === 'mindful');
  check('explicit standard wins over Enterprise', intelligenceLevelOf('standard', 'enterprise') === 'standard');
  check('empty level falls back to segment', intelligenceLevelOf(null, 'mid') === 'mindful');
  check('unknown level falls back to segment', intelligenceLevelOf('genius', 'smb') === 'standard');
  check('isIntelligenceLevel accepts the hyphen', isIntelligenceLevel('super-smart'));
  check('isIntelligenceLevel rejects camelCase', !isIntelligenceLevel('superSmart'));

  // --- Наборы вкладок -------------------------------------------------------
  check(
    'SMB tabs',
    tabIdsForTier('smb').join(',') === 'overview,knowledge,dialogs,leads,integrations,settings',
    tabIdsForTier('smb').join(','),
  );
  check(
    'Mid tabs',
    tabIdsForTier('mid').join(',') === 'overview,approvals,agents,outcomes,knowledge,settings',
    tabIdsForTier('mid').join(','),
  );
  check(
    'Enterprise tabs',
    tabIdsForTier('enterprise').join(',') === 'overview,control-plane,agents,projects,settings',
    tabIdsForTier('enterprise').join(','),
  );
  check('SMB has no approvals', !SMB_TAB_IDS.includes('approvals'));
  check('SMB has no control plane', !SMB_TAB_IDS.includes('control-plane'));
  check('Mid has approvals and outcomes', MIDMARKET_TAB_IDS.includes('approvals') && MIDMARKET_TAB_IDS.includes('outcomes'));
  check('Mid has no control plane', !MIDMARKET_TAB_IDS.includes('control-plane'));
  check('Mid keeps knowledge base', MIDMARKET_TAB_IDS.includes('knowledge'));
  check('Enterprise has agents and control plane', ENTERPRISE_TAB_IDS.includes('agents') && ENTERPRISE_TAB_IDS.includes('control-plane'));
  check('every tier has settings', tabIdsForTier('smb').includes('settings') && tabIdsForTier('mid').includes('settings') && tabIdsForTier('enterprise').includes('settings'));

  for (const tier of ['smb', 'mid', 'enterprise'] as const) {
    const ids = tabIdsForTier(tier);
    check(`${tier} tabs are unique`, new Set(ids).size === ids.length);
  }

  // --- Стартовая вкладка ----------------------------------------------------
  check('enterprise starts on control plane', startTabForTier('enterprise', 'overview') === 'control-plane');
  check('enterprise keeps deep link', startTabForTier('enterprise', 'settings') === 'settings');
  check('mid starts on overview', startTabForTier('mid', 'overview') === 'overview');
  check('smb starts on overview', startTabForTier('smb', 'overview') === 'overview');
  check('enterprise fallback is control plane', fallbackTabForTier('enterprise') === 'control-plane');
  check('mid fallback is overview', fallbackTabForTier('mid') === 'overview');
  check('smb fallback is overview', fallbackTabForTier('smb') === 'overview');

  // --- Словарь: каждая вкладка подписана на обоих языках --------------------
  for (const lang of ['ru', 'en'] as const) {
    const t = dashboardMessages(lang);
    for (const tier of ['smb', 'mid', 'enterprise'] as const) {
      for (const id of tabIdsForTier(tier)) {
        const nav = (t.nav as Record<string, unknown>)[id];
        const desc = (t.tabs as Record<string, unknown>)[id];
        check(`${lang} ${tier} ${id} has nav+description`, typeof nav === 'string' && nav.length > 0 && typeof desc === 'string' && desc.length > 0);
      }
    }
    check(`${lang} has Mid-Market copy`, typeof t.midmarket.overview.kicker === 'string' && t.midmarket.approvals.title.length > 0);
  }

  // --- Роуты кабинета: авторизация аккаунтом, не админкой ------------------
  const read = (relative: string) => readFileSync(join(process.cwd(), relative), 'utf8');
  const overviewRoute = read('app/api/dashboard/overview/route.ts');
  const bookingsRoute = read('app/api/dashboard/bookings/route.ts');
  const approvalsRoute = read('app/api/dashboard/approvals/route.ts');

  for (const [name, source] of [
    ['overview', overviewRoute],
    ['bookings', bookingsRoute],
    ['approvals', approvalsRoute],
  ] as const) {
    check(`${name} route uses account session`, source.includes('accountByToken') && source.includes('accountTokenFromRequest'));
    check(`${name} route is not admin-only`, !source.includes('adminRequestLogin'));
    check(`${name} route disables cache`, source.includes('no-store'));
  }

  check('approvals route checks draft ownership', approvalsRoute.includes('draft.accountId !== account.id'));
  check('approvals route never trusts account_id from body', !approvalsRoute.includes('body.accountId'));
  check(
    'overview route builds tenant metrics from the session account',
    overviewRoute.includes('buildDashboardOverview(account)'),
  );

  // --- Миграция и схема -----------------------------------------------------
  const migration = read('supabase/migrations/054_dashboard_tier.sql');
  check('migration adds dashboard_tier', migration.includes('dashboard_tier'));
  check('migration is idempotent', migration.includes('add column if not exists'));
  check('migration constrains values', migration.includes("check (dashboard_tier is null or dashboard_tier in ('smb', 'mid', 'enterprise'))"));
  check('migration records itself', migration.includes("values ('054', '054_dashboard_tier')"));

  const ledger = read('supabase/migrations/042_migration_guardian.sql');
  check('migration ledger knows 054', ledger.includes("('054', '054_dashboard_tier')"));

  // --- Миграция 069: уровень интеллекта -------------------------------------
  const intelligenceMigration = read('supabase/migrations/069_agent_intelligence.sql');
  check('intelligence migration adds the column', intelligenceMigration.includes('intelligence_level text'));
  check('intelligence migration is idempotent', intelligenceMigration.includes('add column if not exists'));
  check(
    'intelligence migration has no expiry in Phase A',
    !intelligenceMigration.includes('intelligence_expires_at timestamptz'),
  );
  check(
    'intelligence migration constrains values',
    intelligenceMigration.includes("in ('standard', 'mindful', 'super-smart')"),
  );
  check(
    'intelligence migration records itself',
    intelligenceMigration.includes("values ('069', '069_agent_intelligence')"),
  );
  check('migration ledger knows 069', ledger.includes("('069', '069_agent_intelligence')"));
  check('migration ledger knows 070', ledger.includes("('070', '070_client_aeo_agents')"));
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
