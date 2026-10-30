// Журнал аудита и демо-данные: проекция agent_runs + идемпотентный сид.
//
// Тест офлайновый, как agents-orchestrator: Supabase и LLM не нужны. Файловый
// стор — настоящий код (`lib/agents/store.ts`), поэтому проверяется и запись
// агентов, и чтение ленты, а не только маппинг в памяти.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-audit-'));
const leadsFile = join(dir, 'leads.json');
const runsFile = join(dir, 'agent-runs.json');
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_LEADS_STORE = leadsFile;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

const store = await import('../lib/agents/store.ts');
const { listAgentAuditLog } = await import('../lib/agents/audit.ts');
const { seedDemoData, DEMO_MARKER } = await import('../lib/agents/demo-seed.ts');

try {
  // --- Действие выводится из статуса и ценности -----------------------------
  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === 'seo-auditor');
  if (!agent) throw new Error('seo-auditor is missing from the seed');
  if (!agents.some((row) => row.slug === 'meta-agent' && row.agentType === 'orchestrator')) {
    throw new Error('meta-agent must stay an orchestrator');
  }

  const created = {
    generated: await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: 'отчёт',
      valueGenerated: true,
    }),
    completed: await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: '',
      valueGenerated: false,
    }),
    failed: await store.createAgentRun({
      agentId: agent.id,
      status: 'failed',
      outputText: '',
      valueGenerated: false,
      error: 'llm down',
    }),
    timeout: await store.createAgentRun({
      agentId: agent.id,
      status: 'timeout',
      outputText: '',
      valueGenerated: false,
    }),
    running: await store.createAgentRun({
      agentId: agent.id,
      status: 'running',
      outputText: '',
      valueGenerated: false,
    }),
  };

  const entries = await listAgentAuditLog(50);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  check('success + value is a generated report', byId.get(created.generated.id)?.action === 'generated_report');
  check('success without value is a completed run', byId.get(created.completed.id)?.action === 'completed_run');
  check('failed run maps to failed_run', byId.get(created.failed.id)?.action === 'failed_run');
  check('timeout maps to timed_out', byId.get(created.timeout.id)?.action === 'timed_out');
  check('running maps to running', byId.get(created.running.id)?.action === 'running');
  check(
    'entry carries agent name, slug and error',
    byId.get(created.failed.id)?.agentName === agent.name &&
      byId.get(created.failed.id)?.agentSlug === agent.slug &&
      byId.get(created.failed.id)?.error === 'llm down',
  );
  check(
    'entries are newest first',
    entries.every((entry, index) => index === 0 || entries[index - 1].createdAt >= entry.createdAt),
  );
  check('limit is clamped to at least one row', (await listAgentAuditLog(0)).length === 1);
  check('limit is clamped to at most 200', (await listAgentAuditLog(10_000)).length <= 200);

  // Агента могли удалить после запуска: полный id честнее пустой строки.
  const orphan = {
    id: 'orphan-run',
    agentId: '11111111-2222-4333-8444-555555555555',
    status: 'success' as const,
    outputText: '',
    valueGenerated: false,
    error: null,
    createdAt: new Date(Date.now() + 60_000).toISOString(),
  };
  const fileRuns = JSON.parse(readFileSync(runsFile, 'utf8')) as unknown[];
  writeFileSync(runsFile, `${JSON.stringify([orphan, ...fileRuns], null, 2)}\n`, 'utf8');

  const orphanEntry = (await listAgentAuditLog(1))[0];
  check(
    'missing agent degrades to the run id and an em dash',
    orphanEntry?.id === 'orphan-run' &&
      orphanEntry?.agentName === orphan.agentId &&
      orphanEntry?.agentSlug === '—',
  );

  // --- Демо-данные: 5 запусков и 2 заявки, идемпотентно ---------------------
  const first = await seedDemoData();
  check('first seed inserts five agent runs', first.agentRuns === 5, String(first.agentRuns));
  check('first seed inserts two leads', first.leads === 2, String(first.leads));

  const second = await seedDemoData();
  check('second seed inserts nothing (idempotent)', second.agentRuns === 0 && second.leads === 0);

  const runs = await store.listAgentRuns({ limit: 200 });
  const demoRuns = runs.filter((run) => run.outputText.includes(DEMO_MARKER));
  check('demo runs are persisted', demoRuns.length === 5, String(demoRuns.length));
  check(
    'demo runs mix success and failed so the UI shows both statuses',
    demoRuns.some((run) => run.status === 'success') && demoRuns.some((run) => run.status === 'failed'),
  );
  check(
    'demo runs have recent timestamps',
    demoRuns.every((run) => Date.now() - Date.parse(run.createdAt) < 3 * 24 * 60 * 60 * 1000),
  );
  check(
    'demo runs are attached to worker agents, not the orchestrator',
    demoRuns.every((run) => run.agentId !== agents.find((row) => row.agentType === 'orchestrator')?.id),
  );

  const leads = JSON.parse(readFileSync(leadsFile, 'utf8')) as Array<Record<string, unknown>>;
  const demoLeads = leads.filter((lead) => lead.source === 'demo-seed');
  check('demo leads are persisted', demoLeads.length === 2, String(demoLeads.length));
  check(
    'demo leads have recent timestamps',
    demoLeads.every((lead) => Date.now() - Date.parse(String(lead.createdAt)) < 3 * 24 * 60 * 60 * 1000),
  );

  const auditAfterSeed = await listAgentAuditLog(200);
  check(
    'seeded reports are visible in the audit log',
    auditAfterSeed.some((entry) => entry.action === 'generated_report'),
  );
  check(
    'seeded failure is visible in the audit log',
    auditAfterSeed.some((entry) => entry.action === 'failed_run'),
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
