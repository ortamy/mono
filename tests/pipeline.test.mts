// Пайплайн Hunter: чистые помощники, проекция стадий, файловый стор и проводка.
//
// Тест офлайновый, как agents-audit: Supabase и LLM не нужны. Файловый стор —
// настоящий код (`lib/agents/store.ts`, `lib/outreach/prospects.ts`), поэтому
// проверяется и чтение, и проекция, а не только арифметика в памяти.
//
// Что легко сломать незаметно и что тут ловится:
//   • медиана начинает считать битые пары меток (enriched_at раньше created_at);
//   • прочерк вместо метрики превращается в ноль — «токенов: 0» вместо «нет данных»;
//   • стадия «Черновик» перестаёт фильтроваться по `prospectId` и ловит
//     черновики агентов жизненного цикла;
//   • вкладка не вшита в TABS/панель или есть только в RU-словаре;
//   • клиентский компонент начинает импортировать серверный модуль значениями,
//     и в бандл уезжает `node:fs`.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { AgentDraft } from '../lib/agents/action-types.ts';
import type { AgentRun } from '../lib/agents/types.ts';
import type { OutreachProspect } from '../lib/outreach/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const dir = mkdtempSync(join(tmpdir(), 'mono-pipeline-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_OUTREACH_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

const format = await import('../lib/agents/pipeline-format.ts');
const pipeline = await import('../lib/agents/pipeline.ts');
const prospectsStore = await import('../lib/outreach/prospects.ts');
const store = await import('../lib/agents/store.ts');
const { adminMessages } = await import('../lib/admin-i18n.ts');

/* ------------------------------- фикстуры --------------------------------- */

const at = (hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 0, 1, hour, minute)).toISOString();

function makeProspect(
  overrides: Partial<OutreachProspect> & { id: string; createdAt: string },
): OutreachProspect {
  return {
    campaign: 'test',
    companyName: overrides.id,
    city: 'Tbilisi',
    category: 'dental',
    website: '',
    email: '',
    phone: '',
    instagram: '',
    locale: 'ru',
    siteTitle: '',
    siteDescription: '',
    notes: '',
    status: 'new',
    dedupeKey: `web:${overrides.id}`,
    enrichedAt: null,
    ...overrides,
  } as OutreachProspect;
}

function makeDraft(
  overrides: Partial<AgentDraft> & { id: string; createdAt: string; prospectId: string },
): AgentDraft {
  return {
    agentId: 'agent-1',
    agentName: 'Outreach Agent (Hunter)',
    agentSlug: 'outreach-hunter',
    accountId: null,
    accountName: null,
    actionType: 'send_telegram',
    payload: { kind: 'send_telegram', text: 'hi' },
    status: 'pending',
    dedupeKey: `key-${overrides.id}`,
    error: null,
    executedAt: null,
    ...overrides,
  } as AgentDraft;
}

function makeRun(overrides: Partial<AgentRun> & { id: string; createdAt: string }): AgentRun {
  return {
    agentId: 'agent-1',
    status: 'success',
    outputText: 'Черновиков создано: 2',
    valueGenerated: true,
    error: null,
    feedbackRating: null,
    feedbackText: null,
    ...overrides,
  } as AgentRun;
}

try {
  /* --------------------------- чистые помощники ---------------------------- */

  check('median ignores broken pairs', format.median([10, -5, Number.NaN, 20]) === 15);
  check('median of empty list is null, not zero', format.median([]) === null);
  check('median of one value', format.median([7]) === 7);
  check('median of an odd list', format.median([1, 5, 9]) === 5);
  check('median of an even list rounds the mean', format.median([1, 2, 3, 4]) === 3);

  check(
    'sub-second stays in ms',
    JSON.stringify(format.humanizeDuration(450)) === '{"value":450,"unit":"ms"}',
  );
  check(
    'seconds are not rounded to zero',
    JSON.stringify(format.humanizeDuration(1_400)) === '{"value":1,"unit":"s"}',
  );
  check(
    'minutes',
    JSON.stringify(format.humanizeDuration(150_000)) === '{"value":3,"unit":"min"}',
  );
  check(
    'hours',
    JSON.stringify(format.humanizeDuration(7_200_000)) === '{"value":2,"unit":"h"}',
  );

  check(
    'elapsed is measured between two labels',
    format.elapsedMs(at(10), at(10, 5)) === 300_000,
  );
  check('elapsed without the second label is null', format.elapsedMs(at(10), null) === null);
  check(
    'elapsed ignores the reversed pair instead of going negative',
    format.elapsedMs(at(10, 5), at(10)) === null,
  );

  /* ------------------------------- проекция -------------------------------- */

  const prospects = [
    makeProspect({ id: 'p1', createdAt: at(10), enrichedAt: at(10, 5), website: 'https://a.ge' }),
    makeProspect({ id: 'p2', createdAt: at(10), enrichedAt: at(10, 15), website: 'https://b.ge' }),
    makeProspect({ id: 'p3', createdAt: at(10), website: 'https://c.ge' }),
    makeProspect({ id: 'p4', createdAt: at(10), status: 'drafted' }),
  ];
  const drafts = [
    makeDraft({ id: 'd1', createdAt: at(10, 10), prospectId: 'p1' }),
    makeDraft({
      id: 'd2',
      createdAt: at(10, 20),
      prospectId: 'p2',
      status: 'approved',
      executedAt: at(10, 30),
    }),
  ];
  const runs = [
    makeRun({ id: 'r1', createdAt: at(9), status: 'failed', valueGenerated: false }),
    makeRun({ id: 'r2', createdAt: at(11) }),
  ];

  const snapshot = pipeline.buildPipelineSnapshot({
    prospects,
    prospectCounts: { new: 3, drafted: 1 },
    drafts,
    runs,
    agentName: 'Outreach Agent (Hunter)',
    generatedAt: at(12),
  });

  const byStage = new Map(snapshot.stages.map((stage: { id: string }) => [stage.id, stage]));

  check(
    'four stages in pipeline order',
    snapshot.stages.map((stage: { id: string }) => stage.id).join(',') ===
      'prospect,enrich,draft,queue',
  );
  check('total prospects come from status counters', snapshot.totalProspects === 4);
  check(
    'prospect stage counts everyone and shows who is still new',
    byStage.get('prospect')?.count === 4 && byStage.get('prospect')?.waiting === 3,
  );
  check(
    'arrival has no median: there is no previous stage',
    byStage.get('prospect')?.medianMs === null && byStage.get('prospect')?.samples === 0,
  );
  check(
    'enrich median is the centre of measured labels',
    byStage.get('enrich')?.count === 2 &&
      byStage.get('enrich')?.medianMs === 600_000 &&
      byStage.get('enrich')?.samples === 2,
  );
  check(
    'enrich waiting counts only new prospects with a site',
    byStage.get('enrich')?.waiting === 1,
  );
  check(
    'draft median runs from facts to the draft',
    byStage.get('draft')?.count === 2 &&
      byStage.get('draft')?.medianMs === 300_000 &&
      byStage.get('draft')?.samples === 2,
  );
  check('draft stage does not wait', byStage.get('draft')?.waiting === null);
  check(
    'queue waits for a human and measures execution',
    byStage.get('queue')?.waiting === 1 &&
      byStage.get('queue')?.medianMs === 600_000 &&
      byStage.get('queue')?.samples === 1,
  );
  check(
    'last run is the newest one',
    snapshot.lastRun?.id === 'r2' && snapshot.recentRuns.length === 2,
  );
  check(
    'run summary is one line, not the whole report',
    snapshot.lastRun?.summary === 'Черновиков создано: 2',
  );
  check(
    'telemetry is null, never zero',
    snapshot.telemetry.tokens === null &&
      snapshot.telemetry.costUsd === null &&
      snapshot.telemetry.durationMs === null,
  );
  check('no warnings for a complete sample', snapshot.warnings.length === 0);
  check('snapshot keeps the requested timestamp', snapshot.generatedAt === at(12));

  // Черновик агента жизненного цикла не должен попадать в пайплайн Hunter.
  const orphan = { ...makeDraft({ id: 'd3', createdAt: at(10, 40), prospectId: 'p1' }), prospectId: null };
  const withOrphan = pipeline.buildPipelineSnapshot({
    prospects,
    prospectCounts: { new: 3, drafted: 1 },
    drafts: [orphan],
    runs: [],
    agentName: 'hunter',
  });
  check(
    'drafts without a prospect are ignored',
    withOrphan.stages.find((stage: { id: string }) => stage.id === 'draft')?.count === 0,
  );

  const sampled = pipeline.buildPipelineSnapshot({
    prospects: [prospects[0]],
    prospectCounts: { new: 600 },
    drafts: [],
    runs: [],
    agentName: 'hunter',
    agentMissing: true,
  });
  check(
    'sample and missing agent are reported as warnings',
    sampled.warnings.includes('sampled') && sampled.warnings.includes('agent_missing'),
  );
  check('missing data still renders four stages', sampled.stages.length === 4);

  /* ------------------------- файловый стор целиком -------------------------- */

  const empty = await pipeline.loadHunterPipeline();
  check('empty store gives zero prospects', empty.totalProspects === 0);
  check('empty store gives no runs', empty.lastRun === null);
  check(
    'empty store still has four stages, all measured at zero samples',
    empty.stages.length === 4 &&
      empty.stages.every((stage: { samples: number; count: number }) => stage.samples === 0 && stage.count === 0),
  );
  check('agent name comes from the seed', empty.agentName.includes('Hunter'), empty.agentName);
  check('seeded agent is found, so there is no missing-agent warning', empty.warnings.length === 0);

  const imported = await prospectsStore.createProspects([
    { companyName: 'Alpha Dental', website: 'alpha.ge', phone: '+995 555 00 00 01' },
    { companyName: 'Beta Dental', website: 'beta.ge', email: 'hi@beta.ge' },
    { companyName: 'Gamma Dental', instagram: '@gamma', phone: '+995 555 00 00 03' },
  ]);
  check('three prospects are imported', imported.inserted === 3, String(imported.inserted));

  const stored = await prospectsStore.listProspects({ limit: 10 });
  check('prospects are readable from the file store', stored.length === 3);

  await prospectsStore.updateProspectFacts(stored[0].id, { title: 'Alpha', description: 'Dental' });
  await prospectsStore.updateProspectFacts(stored[1].id, { title: 'Beta', description: 'Dental' });

  const hunter = (await store.listAgents()).find(
    (agent: { slug: string }) => agent.slug === 'outreach-hunter',
  );
  if (!hunter) throw new Error('outreach-hunter is missing from the seed');

  const draftA = await store.createActionDraft({
    agentId: hunter.id,
    accountId: null,
    actionType: 'send_telegram',
    payload: { kind: 'send_telegram', text: 'Hi Alpha' },
    dedupeKey: 'outreach:test:alpha',
    prospectId: stored[0].id,
  });
  await store.createActionDraft({
    agentId: hunter.id,
    accountId: null,
    actionType: 'send_telegram',
    payload: { kind: 'send_telegram', text: 'Hi Beta' },
    dedupeKey: 'outreach:test:beta',
    prospectId: stored[1].id,
  });
  await store.updateActionDraft(draftA.id, {
    status: 'approved',
    executedAt: new Date().toISOString(),
  });

  await store.createAgentRun({
    agentId: hunter.id,
    status: 'success',
    outputText: 'Готово: создано 2, пропущено 0, ошибок 0',
    valueGenerated: true,
  });

  const loaded = await pipeline.loadHunterPipeline();
  const live = new Map(loaded.stages.map((stage: { id: string }) => [stage.id, stage]));

  check('prospects reach the prospect stage', live.get('prospect')?.count === 3);
  check('all imported prospects still wait', live.get('prospect')?.waiting === 3);
  check(
    'enrichment measures both labelled prospects',
    live.get('enrich')?.count === 2 && live.get('enrich')?.medianMs !== null,
  );
  check('both drafts reach the draft stage', live.get('draft')?.count === 2);
  check(
    'queue shows one waiting draft and one execution',
    live.get('queue')?.waiting === 1 && live.get('queue')?.samples === 1,
  );
  check(
    'last run carries the deterministic summary',
    loaded.lastRun?.status === 'success' && loaded.lastRun?.summary.includes('создано 2'),
  );
  check(
    'telemetry stays null on real data too',
    loaded.telemetry.tokens === null && loaded.telemetry.durationMs === null,
  );
  check('drafts are linked to their clinics', loaded.drafts.length === 2 && loaded.drafts.every((row: { companyName: string }) => row.companyName.startsWith('Alpha') || row.companyName.startsWith('Beta')));

  /* -------------------------------- проводка ------------------------------- */

  const dash = read('components/admin/admin-dashboard.tsx');
  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check('admin tab union has pipeline', dash.includes("| 'pipeline'"));
  check('tabs array has pipeline with an icon', /id: 'pipeline', icon: \w+/.test(dash));
  check('pipeline panel is wired into the shell', dash.includes('<PipelinePanel'));
  check(
    'panel id and aria wiring exist',
    dash.includes('admin-panel-pipeline') && dash.includes('admin-tab-pipeline'),
  );

  const agentsAt = dash.indexOf("{ id: 'agents'");
  const pipelineAt = dash.indexOf("{ id: 'pipeline'");
  const actionsAt = dash.indexOf("{ id: 'actions'");
  check(
    'tab order is agents → pipeline → actions',
    agentsAt >= 0 && pipelineAt > agentsAt && actionsAt > pipelineAt,
  );

  check('RU tab label', ru.shell.tabs.pipeline.label === 'Пайплайн', ru.shell.tabs.pipeline.label);
  check('EN tab label', en.shell.tabs.pipeline.label === 'Pipeline', en.shell.tabs.pipeline.label);
  check(
    'tab copy is complete in both languages',
    Boolean(ru.shell.tabs.pipeline.description && en.shell.tabs.pipeline.description),
  );
  check(
    'tab labels stay within two words',
    [ru.shell.tabs.pipeline.label, en.shell.tabs.pipeline.label].every(
      (label) => label.trim().split(/\s+/).length <= 2,
    ),
  );
  check(
    'stage labels are translated in both languages',
    ru.pipeline.stages.queue.label === 'Очередь' && en.pipeline.stages.queue.label === 'Queue',
  );
  check(
    'the honest dash is part of the contract',
    ru.pipeline.noData === '—' && en.pipeline.noData === '—',
  );
  check(
    'both languages explain why telemetry is missing',
    ru.pipeline.telemetryMissing.length > 20 && en.pipeline.telemetryMissing.length > 20,
  );
  check(
    'both languages explain a missing median',
    ru.pipeline.medianMissing.length > 20 && en.pipeline.medianMissing.length > 20,
  );
  check(
    'the refresh button stays within two words',
    [ru.pipeline.refresh, en.pipeline.refresh].every(
      (label) => label.trim().split(/\s+/).length <= 2,
    ),
  );

  const route = read('app/api/admin/agents/pipeline/route.ts');
  check('pipeline route exists and exports GET', route.includes('export async function GET'));
  check('pipeline route is guarded by the admin session', route.includes('isAdminRequest'));
  check('pipeline route checks the outreach schema', route.includes('checkOutreachSchema'));
  check('pipeline route reads the projection', route.includes('loadHunterPipeline'));

  const client = read('lib/admin/client.ts');
  check(
    'client exposes the pipeline fetcher',
    client.includes('fetchAdminPipeline') && client.includes("'/agents/pipeline'"),
  );
  check(
    'client imports the snapshot as a type only',
    client.includes("import type { PipelineSnapshot } from '@/lib/agents/pipeline'"),
  );

  const graph = read('components/admin/pipeline-graph.tsx');
  check(
    'graph formats durations from the pure module',
    graph.includes("from '@/lib/agents/pipeline-format'"),
  );
  check(
    'graph never imports the server module for values',
    !/import\s*\{[^}]*\}\s*from\s*'@\/lib\/agents\/pipeline'/.test(graph),
  );
  check(
    'graph imports the snapshot types only',
    /import type\s*\{[\s\S]*?\}\s*from\s*'@\/lib\/agents\/pipeline'/.test(graph),
  );

  const panel = read('components/admin/pipeline-panel.tsx');
  check(
    'panel formats durations from the pure module',
    panel.includes("from '@/lib/agents/pipeline-format'"),
  );
  check(
    'panel never imports the server module for values',
    !/import\s*\{[^}]*\}\s*from\s*'@\/lib\/agents\/pipeline'/.test(panel),
  );

  const pure = read('lib/agents/pipeline-format.ts');
  // Модуль обязан быть без импортов вообще: любое значение из серверного модуля
  // в клиентском компоненте утащило бы в бандл node:fs и Supabase.
  const pureImports = pure
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('import '));
  check('the pure module has no imports at all', pureImports.length === 0, pureImports.join(' | '));
  // Комментарии не считаем: в шапке слово «node:fs» объясняет, чего здесь нет.
  const pureCode = pure.replace(/\/\*[\s\S]*?\*\//g, '');
  check(
    'the pure module is neither a client component nor a Node script',
    !pureCode.includes("'use client'") && !pureCode.includes('node:'),
  );

  const i18n = read('lib/admin-i18n.ts');
  check(
    'dictionary imports pipeline types only',
    /import type \{ PipelineRunStatus, PipelineStageId \} from '\.\/agents\/pipeline';/.test(i18n),
  );
  check(
    'dictionary imports duration units from the pure module',
    i18n.includes("from './agents/pipeline-format'"),
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
