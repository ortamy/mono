// Граница инструментов и Action Queue v2 (Этап 2).
//
// Тест статический и чистый: ни сети, ни Supabase. Сторожит инварианты, которые
// легко откатить незаметно:
//  - модель видит только read/compute/propose, external_write — никогда;
//  - любое действие очереди зарегистрировано как external_write;
//  - деструктивное действие нельзя авто-одобрить (код + констрейнт 089);
//  - одобряет/отклоняет только человек: agent:/system/mcp:/a2a: получают отказ;
//  - diff не тащит полный адрес и текст, но объясняет изменение;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const {
  AGENT_TOOLS,
  MODEL_TOOL_CLASSES,
  actionTypeForTool,
  assertExternalWriteAction,
  assertModelToolAllowed,
  externalWriteTools,
  filterModelTools,
  isHumanActor,
  isModelTool,
  modelToolNames,
  toolClassOf,
} = await import('../lib/agents/tool-boundary.ts');
const {
  assertPolicyAllowsDraft,
  buildActionDiff,
  isAutoApprovableAction,
  policyForAction,
  riskForAction,
} = await import('../lib/agents/action-policy.ts');
const { ACTION_TYPES, parseActionPayload } = await import('../lib/agents/action-types.ts');
const { executeAction, rejectAction } = await import('../lib/agents/tools/action-tools.ts');
const { gateMarketplaceRun } = await import('../lib/marketplace/run-gate.ts');
const { normalizeLimits } = await import('../lib/marketplace/capabilities.ts');
const { readFileSync } = await import('node:fs');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* ------------------------------- Tool Boundary ------------------------------ */

const modelNames = modelToolNames();

check('model allowlist has read tools', modelNames.includes('read_leads'));
check('model allowlist has compute tools', modelNames.includes('compute_ax_artifacts'));
check('model allowlist has propose', modelNames.includes('propose_action'));
check(
  'model allowlist excludes every external_write',
  externalWriteTools().every((tool) => !modelNames.includes(tool.name)),
);
check('model tool classes are only read/compute/propose', MODEL_TOOL_CLASSES.length === 3);
check('every external_write has an action type', externalWriteTools().every((t) => t.actionType));
check('every model tool lacks an action type', modelNames.every((name) => actionTypeForTool(name) === null));
check('toolClassOf maps write to external_write', toolClassOf('send_telegram') === 'external_write');
check('unknown tool is not a model tool', isModelTool('delete_everything') === false);
check('read tool is a model tool', isModelTool('read_leads') === true);
check('propose tool is a model tool', isModelTool('propose_action') === true);
check(
  'filterModelTools drops writes',
  filterModelTools([{ name: 'read_leads' }, { name: 'send_telegram' }]).length === 1,
);

let boundaryThrew = false;
try {
  assertModelToolAllowed('send_telegram');
} catch {
  boundaryThrew = true;
}
check('assertModelToolAllowed refuses external_write', boundaryThrew);

let unknownThrew = false;
try {
  assertModelToolAllowed('nope');
} catch {
  unknownThrew = true;
}
check('assertModelToolAllowed refuses unknown', unknownThrew);

check('assertModelToolAllowed allows read', assertModelToolAllowed('read_seo').name === 'read_seo');

const mapped = ACTION_TYPES.map((type) => assertExternalWriteAction(type).actionType);
check(
  'every action type is registered as external_write exactly once',
  mapped.length === ACTION_TYPES.length && new Set(mapped).size === ACTION_TYPES.length,
);

/* --------------------------- Политика и риск (089) -------------------------- */

check('telegram is high risk', riskForAction('send_telegram') === 'high');
check('email is high risk', riskForAction('send_email') === 'high');
check('knowledge is high risk', riskForAction('save_knowledge') === 'high');
check('artifact publish is critical', riskForAction('publish_artifact') === 'critical');
check('publishing is never auto-approvable', isAutoApprovableAction('publish_artifact') === false);
check('sending is never auto-approvable', isAutoApprovableAction('send_telegram') === false);
check('save_knowledge can be auto-approvable in theory', isAutoApprovableAction('save_knowledge') === true);
check('all current actions require approval', ACTION_TYPES.every((t) => policyForAction(t) === 'approval_required'));

let autoThrew = false;
try {
  assertPolicyAllowsDraft('publish_artifact', 'auto_approved');
} catch {
  autoThrew = true;
}
check('auto-approving a publish is forbidden', autoThrew);
check('approval_required is allowed for publish', (() => {
  try {
    assertPolicyAllowsDraft('publish_artifact', 'approval_required');
    return true;
  } catch {
    return false;
  }
})());

/* --------------------------------- Diff ------------------------------------ */

const telegram = parseActionPayload('send_telegram', {
  kind: 'send_telegram',
  text: 'Здравствуйте! Подготовил ответ по вашему запросу.',
  chatId: '12345',
});
const email = parseActionPayload('send_email', {
  kind: 'send_email',
  to: 'client@example.com',
  subject: 'Ответ на запрос',
  text: 'Текст письма',
});
const knowledge = parseActionPayload('save_knowledge', {
  kind: 'save_knowledge',
  text: 'Новая база знаний клиента про услуги и цены.',
});
const artifact = parseActionPayload('publish_artifact', {
  kind: 'publish_artifact',
  artifactId: '11111111-1111-4111-8111-111111111111',
  artifactKind: 'llms_txt',
  artifactKey: 'clinic.example:contract',
  path: 'llms.txt',
  sha256: 'a'.repeat(64),
  bytes: 1200,
  preview: '# llms.txt',
});

check('telegram payload parses', telegram.ok === true);
check('email payload parses', email.ok === true);
check('knowledge payload parses', knowledge.ok === true);
check('artifact payload parses', artifact.ok === true);

if (telegram.ok && email.ok && knowledge.ok && artifact.ok) {
  const d1 = buildActionDiff('send_telegram', telegram.payload);
  const d2 = buildActionDiff('send_email', email.payload);
  const d3 = buildActionDiff('save_knowledge', knowledge.payload);
  const d4 = buildActionDiff('publish_artifact', artifact.payload);

  check('telegram diff names the channel', JSON.stringify(d1).includes('telegram'));
  check('telegram diff has a summary', d1.summary.length > 0);
  check('email diff masks the address', !JSON.stringify(d2.after).includes('client@example.com'));
  check('email diff keeps the domain', JSON.stringify(d2.after).includes('@example.com'));
  check('knowledge diff reports size', JSON.stringify(d3.after).includes('chars'));
  check('artifact diff carries sha prefix', JSON.stringify(d4.after).includes('a'.repeat(12)));
  check('artifact diff does not invent version', !JSON.stringify(d4.after).includes('version'));
  check(
    'diff JSON stays under the byte cap',
    [d1, d2, d3, d4].every((diff) => JSON.stringify(diff).length <= 8192),
  );
}

/* ------------------------------- Human actor ------------------------------- */

check('admin is human', isHumanActor('admin') === true);
check('account session is human', isHumanActor('account:client@example.com') === true);
check('test actor is allowed', isHumanActor('test:demo') === true);
check('agent actor is machine', isHumanActor('agent:ax-designer') === false);
check('system actor is machine', isHumanActor('system') === false);
check('mcp actor is machine', isHumanActor('mcp:tenant-1') === false);
check('a2a actor is machine', isHumanActor('a2a:partner') === false);
check('cron actor is machine', isHumanActor('cron:nightly') === false);

const machineApprove = await executeAction('11111111-1111-4111-8111-111111111111', 'agent:ax-designer');
check(
  'agent cannot approve its own draft',
  machineApprove.ok === false && machineApprove.code === 'NOT_HUMAN',
);
const machineReject = await rejectAction('11111111-1111-4111-8111-111111111111', 'mcp:tenant');
check(
  'mcp cannot reject a draft',
  machineReject.ok === false && machineReject.code === 'NOT_HUMAN',
);

/* ------------------------------- Миграция 089 ------------------------------- */

const migration = read('supabase/migrations/089_action_queue_v2.sql');
check('migration 089 exists', migration.length > 0);
check('migration adds risk', migration.includes('add column if not exists risk text'));
check('migration adds diff', migration.includes('add column if not exists diff jsonb'));
check('migration adds idempotency_key', migration.includes('add column if not exists idempotency_key text'));
check('migration adds policy', migration.includes("add column if not exists policy text not null default 'approval_required'"));
check(
  'migration blocks auto-approval for destructive actions',
  /policy = 'approval_required'\s+or action_type not in \('send_telegram', 'send_email', 'publish_artifact'\)/.test(
    migration,
  ),
);
check(
  'migration keeps one pending draft per idempotency key',
  /where idempotency_key is not null and status = 'pending'/.test(migration),
);
check('migration self-records 089', migration.includes("('089', '089_action_queue_v2')"));

const guardian = read('supabase/migrations/042_migration_guardian.sql');
check('042 backfills 089', guardian.includes("'089', '089_action_queue_v2'"));

/* -------------------------- Роуты: квоты и Actor --------------------------- */

const dashboardRoute = read('app/api/dashboard/marketplace/agents/run/route.ts');
const adminRoute = read('app/api/admin/agents/run/route.ts');

check(
  'dashboard monthly quota counts only successful runs',
  dashboardRoute.includes('statuses: [\'success\']'),
);
check('dashboard gate receives daily attempts', dashboardRoute.includes('usedRunsToday'));
check(
  'admin monthly quota counts only successful runs',
  adminRoute.includes('statuses: [\'success\']'),
);
check('admin gate receives daily attempts', adminRoute.includes('usedRunsToday'));

const dailyGate = gateMarketplaceRun({
  entitlement: {
    tier: { tier: 'standard' },
    limits: normalizeLimits({
      runsPerMonth: 5,
      creditsPerMonth: 20,
      safetyRunsPerDay: 3,
      maxPagesPerRun: 1,
      artifacts: [],
      modes: ['contract'],
    }),
  } as never,
  usedRuns: 0,
  usedRunsToday: 3,
  mode: 'contract',
});
check(
  'daily safety limit blocks the run with 429 daily-limit',
  dailyGate.ok === false && dailyGate.status === 429 && dailyGate.code === 'daily-limit',
);

const dailyUnknown = gateMarketplaceRun({
  entitlement: {
    tier: { tier: 'standard' },
    limits: normalizeLimits({
      runsPerMonth: 5,
      creditsPerMonth: 20,
      safetyRunsPerDay: 3,
      maxPagesPerRun: 1,
      artifacts: [],
      modes: ['contract'],
    }),
  } as never,
  usedRuns: 0,
  usedRunsToday: null,
  mode: 'contract',
});
check(
  'unread daily counter closes the run (fail closed)',
  dailyUnknown.ok === false && dailyUnknown.code === 'count-unavailable',
);

const dailyOk = gateMarketplaceRun({
  entitlement: {
    tier: { tier: 'standard' },
    limits: normalizeLimits({
      runsPerMonth: 5,
      creditsPerMonth: 20,
      safetyRunsPerDay: 3,
      maxPagesPerRun: 1,
      artifacts: [],
      modes: ['contract'],
    }),
  } as never,
  usedRuns: 0,
  usedRunsToday: 1,
  mode: 'contract',
});
check('daily counter below limit allows the run', dailyOk.ok === true);

const agentLayer = read('lib/agents/tools/action-tools.ts');
check(
  'executor is the only agents module importing telegram',
  read('lib/agents/executive.ts').includes("from '@/lib/telegram'") === false &&
    read('lib/agents/store.ts').includes("from '@/lib/telegram'") === false &&
    agentLayer.includes("from '@/lib/telegram'"),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
