// CRO: deterministic alert, agent JSON contract, prompt and migration.
//
// The LLM is not called: the contract is tested as a pure parser, and the fact
// sheet is built from explicit inputs. The agent's own run is exercised in
// production by /api/admin/agents/run.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Agent, Task } from '../lib/agents/types.ts';
import type { CroAlert, CroInput } from '../lib/cro/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-cro-agents-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const derive = await import('../lib/cro/derive.ts');
const fetcher = await import('../lib/cro/fetcher.ts');
const agentRun = await import('../lib/cro/agent-run.ts');
const cro = await import('../lib/agents/cro.ts');
const actionTypes = await import('../lib/agents/action-types.ts');
const store = await import('../lib/agents/store.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const base: CroInput = {
  generatedAt: '2026-11-01T00:00:00.000Z',
  mrrUsd: 990,
  mrrTargetUsd: 990,
  paidClients: 10,
  paidTarget: 10,
  leads7: 5,
  leadsPrev7: 5,
  leads30: 20,
  staleDrafts: 0,
  oldestDraftHours: 0,
  staleDraftAgents: [],
  pendingDrafts: 0,
  expiredAccounts: 0,
  expiringAccounts: 0,
  underpaidIntents: 0,
  underpaidUsd: 0,
  openStuckIntents: 0,
  openStuckUsd: 0,
  waitingNow: 0,
  llmRequests30: 0,
  totalTokens30: 0,
  estimatedCostUsd: null,
  storageMode: 'supabase',
  warnings: [],
};

function input(overrides: Partial<CroInput>): CroInput {
  return { ...base, ...overrides };
}

try {
  /* ------------------------------- rules ---------------------------------- */

  const green = derive.deriveCroAlert(base);
  check('a clean portfolio is green', green.status === 'green', green.status);
  check('a green alert still gives one next action', green.primaryAction.length > 10);
  check('a green alert has no blockers', green.blockers.length === 0);

  const underpaid = derive.deriveCroAlert(input({ underpaidIntents: 1, underpaidUsd: 49 }));
  check('an underpaid invoice is red', underpaid.status === 'red', underpaid.status);
  check('the underpaid invoice is the first blocker', underpaid.blockers[0]?.id === 'underpaid-intents');
  check(
    'the underpaid action points at Payments',
    underpaid.actionTab === 'payments' && underpaid.primaryAction.includes('Платежи'),
  );

  const oneDraft = derive.deriveCroAlert(
    input({ staleDrafts: 1, pendingDrafts: 1, oldestDraftHours: 30 }),
  );
  check('one stale draft is yellow', oneDraft.status === 'yellow', oneDraft.status);
  check('one stale draft is named', oneDraft.blockers.some((row) => row.id === 'stale-drafts'));

  const threeDrafts = derive.deriveCroAlert(
    input({ staleDrafts: 3, pendingDrafts: 4, oldestDraftHours: 80, staleDraftAgents: ['Hunter'] }),
  );
  check('three stale drafts are red', threeDrafts.status === 'red', threeDrafts.status);
  check(
    'stale drafts point at the Action Queue',
    threeDrafts.actionTab === 'actions' && threeDrafts.primaryAction.includes('Очередь действий'),
  );
  check(
    'stale drafts carry the oldest age and agent',
    threeDrafts.blockers[0]?.evidence.includes('3.3 дн') &&
      threeDrafts.blockers[0]?.evidence.includes('Hunter'),
  );

  const expired = derive.deriveCroAlert(input({ expiredAccounts: 2 }));
  check('expired paid accounts are red', expired.status === 'red', expired.status);
  check('expired accounts point at Clients', expired.actionTab === 'clients');

  const noPipeline = derive.deriveCroAlert(input({ mrrUsd: 0, paidClients: 0, leads7: 0, leadsPrev7: 0, leads30: 0 }));
  check('zero MRR and zero leads are red', noPipeline.status === 'red', noPipeline.status);
  check('the empty funnel is the first blocker', noPipeline.blockers[0]?.id === 'leads-zero');
  check(
    'the empty funnel action is acquisition, not retention',
    noPipeline.actionTab === 'leads' && noPipeline.primaryAction.includes('Лиды'),
  );

  const expiring = derive.deriveCroAlert(input({ expiringAccounts: 2 }));
  check('expiring accounts are a warning', expiring.status === 'yellow', expiring.status);
  check('expiring accounts point at Clients', expiring.actionTab === 'clients');

  const cost = derive.deriveCroAlert(input({ totalTokens30: 600_000, llmRequests30: 120 }));
  check('token drift is a warning', cost.status === 'yellow', cost.status);
  check('token drift points at Analytics', cost.blockers.some((row) => row.id === 'api-cost'));

  const many = derive.deriveCroAlert(
    input({
      underpaidIntents: 1,
      underpaidUsd: 49,
      expiredAccounts: 2,
      staleDrafts: 4,
      pendingDrafts: 4,
      oldestDraftHours: 100,
      waitingNow: 3,
      leads7: 0,
      mrrUsd: 0,
      paidClients: 0,
      expiringAccounts: 2,
      openStuckIntents: 1,
      openStuckUsd: 99,
    }),
  );
  check('the alert never shows more than three blockers', many.blockers.length === 3, String(many.blockers.length));
  check('the first blocker is money already at risk', many.blockers[0]?.id === 'underpaid-intents');

  check(
    'every action tab is a real admin tab',
    [green, underpaid, threeDrafts, expired, noPipeline, expiring, cost].every((alert) =>
      derive.isCroTab(alert.actionTab),
    ),
  );

  /* ------------------------------ briefing -------------------------------- */

  const briefing = fetcher.formatCroBriefing(
    input({ totalTokens30: 0, estimatedCostUsd: null, staleDrafts: 2, pendingDrafts: 2, oldestDraftHours: 30 }),
    threeDrafts,
  );
  check('briefing includes MRR and target', briefing.includes('MRR: $990 из $990'));
  check('briefing includes the queue age', briefing.includes('старше 24 ч'));
  check('briefing includes token usage', briefing.includes('токенов'));
  check('briefing says when cost is not configured', briefing.includes('не настроена'));

  /* ------------------------------ JSON parser ------------------------------ */

  const parsed = cro.extractCroJson(`## Вердикт\nred\n\n\`\`\`json\n{"status":"red","primary_action":"Откройте «Очередь действий» и одобрите 3 черновика","action_tab":"actions","blockers":["3 черновика ждут","0 лидов"]}\n\`\`\``);
  check('a fenced JSON contract is parsed', parsed?.status === 'red');
  check('the JSON action is kept', parsed?.primaryAction.includes('Очередь действий'));
  check('the JSON tab is kept', parsed?.actionTab === 'actions');
  check('JSON blockers are mapped to strings', parsed?.blockers.length === 2);

  const objectBlockers = cro.extractCroJson(
    '{"status":"yellow","primary_action":"Откройте «Платежи» и закройте счёт","blockers":[{"title":"Счёт брошен"}]}',
  );
  check('JSON object blockers are accepted', objectBlockers?.blockers[0] === 'Счёт брошен');

  const noTab = cro.extractCroJson(
    '{"status":"green","primary_action":"Проверьте очередь действий завтра","blockers":[]}',
  );
  check('action_tab may be omitted', noTab?.actionTab === null);

  check(
    'an unknown status is rejected',
    cro.extractCroJson('{"status":"blue","primary_action":"Сделайте что-нибудь сейчас"}') === null,
  );
  check('a missing JSON object is rejected', cro.extractCroJson('## Вердикт\nВсё хорошо.') === null);
  check(
    'a too-short action is rejected',
    cro.extractCroJson('{"status":"green","primary_action":"ok"}') === null,
  );

  /* -------------------------------- prompt -------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === cro.REVENUE_GUARDIAN_SLUG) as Agent | undefined;
  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === cro.REVENUE_GUARDIAN_SLUG) as Task | undefined;

  check('the CRO agent is seeded', Boolean(agent));
  check('the CRO agent is named CRO', agent?.name === cro.CRO_NAME, agent?.name);
  check('the CRO agent runs daily', agent?.frequency === 'Daily', agent?.frequency);
  check('the CRO agent stays a worker', agent?.agentType === 'worker');
  check('the CRO description fits the system block', (agent?.description.length ?? 0) <= 400);
  check('the CRO is not a lifecycle agent', !actionTypes.isLifecycleAgentSlug(cro.REVENUE_GUARDIAN_SLUG));
  check('the other lifecycle agents still work', actionTypes.isLifecycleAgentSlug('client-onboarder'));
  check('the CRO default task is seeded', Boolean(task));
  check('the CRO task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('the CRO task name matches the contract', task?.name === cro.CRO_TASK_NAME);
  check(
    'the CRO task instruction fits manualConfigSchema',
    typeof task?.config.instruction === 'string' && task.config.instruction.length <= 1000,
    String(typeof task?.config.instruction === 'string' ? task.config.instruction.length : -1),
  );

  const prompt = cro.buildCroPrompt(agent!, task ?? null, briefing);
  check('the prompt asks for the top-3 blockers', prompt.system.includes('Топ-3 блокера'));
  check('the prompt asks for the exact next action', prompt.system.includes('Точное следующее действие'));
  check('the prompt demands the JSON contract', prompt.system.includes('primary_action'));
  check('the prompt forbids invented numbers', prompt.system.includes('не выдумывай'));
  check('the prompt forbids sending', prompt.system.toLowerCase().includes('не отправляй'));
  check(
    'the facts arrive as untrusted data',
    prompt.user.includes('<<<CRO_DATA_START>>>') && prompt.user.includes('<<<CRO_DATA_END>>>'),
  );
  check(
    'the task instruction arrives as untrusted data',
    prompt.user.includes('<<<TASK_INSTRUCTION_START>>>'),
  );
  check('the prompt is not the generic board report', !prompt.system.includes('## Сводка'));

  /* ------------------------------ agent merge ------------------------------ */

  const baseAlert: CroAlert = derive.deriveCroAlert(input({ expiringAccounts: 1 }));
  const escalate = agentRun.mergeCroAlert(baseAlert, {
    plan: {
      status: 'red',
      primaryAction: 'Откройте «Очередь действий» и одобрите 4 черновика',
      actionTab: 'actions',
      blockers: ['4 черновика ждут'],
    },
    runAt: '2026-11-01T10:00:00.000Z',
    runId: 'run-1',
  });
  check('a fresh agent run can raise severity', escalate.status === 'red' && escalate.source === 'agent');
  check('the agent action is displayed', escalate.primaryAction.includes('Очередь действий'));

  const deEscalate = agentRun.mergeCroAlert(
    derive.deriveCroAlert(input({ underpaidIntents: 1, underpaidUsd: 49 })),
    {
      plan: {
        status: 'green',
        primaryAction: 'Всё хорошо, просто проверьте очередь завтра',
        actionTab: null,
        blockers: [],
      },
      runAt: '2026-11-01T10:00:00.000Z',
      runId: 'run-2',
    },
  );
  check('an agent cannot turn a red leak green', deEscalate.status === 'red' && deEscalate.source === 'rules');

  const noRun = agentRun.mergeCroAlert(baseAlert, null);
  check('without a run the rules are the source', noRun.source === 'rules' && noRun.runAt === null);

  /* ------------------------------- migration ------------------------------ */

  const migrationPath = 'supabase/migrations/056_cro_agent.sql';
  check('migration 056 exists', existsSync(new URL(`../${migrationPath}`, import.meta.url)));
  const sql = read(migrationPath);
  check('migration updates revenue-guardian', sql.includes("'revenue-guardian'"));
  check('migration rewrites the task instruction', sql.includes('Ежедневный план разблокировки выручки'));
  check('migration self-records', sql.includes("'056', '056_cro_agent'"));
  check(
    'guardian ledger lists 056',
    read('supabase/migrations/042_migration_guardian.sql').includes("'056', '056_cro_agent'"),
  );
  check(
    'package exposes the CRO test',
    read('package.json').includes('test:cro') || read('package.json').includes('tests/cro.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
