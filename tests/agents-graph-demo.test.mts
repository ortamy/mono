// Execution Graph: демо-граф и сценарий запуска из UI — beginGraphRun → HITL →
// ветвление approve/reject. Без сети: узлы исполняются подставленным runner'ом.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-graph-demo-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const demo = await import('../lib/agents/graph/demo.ts');
const compile = await import('../lib/agents/graph/compile.ts');
const graphStore = await import('../lib/agents/graph/store.ts');
const engine = await import('../lib/agents/graph/engine.ts');

const fakeRunner: engine.NodeRunner = async (node) => ({
  status: 'ok',
  patch: {},
  report: `report-${node.id}`,
});

try {
  // --- Определение демо-графа ---------------------------------------------
  const compiled = compile.compileGraph(demo.DEMO_GRAPH_DEFINITION);
  check('demo graph compiles without errors', compiled.ok, compiled.errors.join('; '));
  check(
    'demo graph contains an HITL node',
    demo.DEMO_GRAPH_DEFINITION.nodes.some((node) => node.kind === 'hitl'),
  );

  const graph = await graphStore.createGraph({
    name: demo.DEMO_GRAPH_NAME,
    status: 'live',
    definition: demo.DEMO_GRAPH_DEFINITION,
  });

  // --- beginGraphRun: прогон создан, но не исполнен ----------------------
  const queued = await engine.beginGraphRun(graph.id);
  check(
    'beginGraphRun returns a queued run at entry',
    queued.status === 'queued' && queued.currentNodeId === 'scan',
    `${queued.status}/${queued.currentNodeId}`,
  );
  check('beginGraphRun persists the run', (await graphStore.getGraphRun(queued.id))?.status === 'queued');

  // --- Продолжение исполнения останавливается на HITL --------------------
  const stopped = await engine.continueGraphRun(queued.id, { runNode: fakeRunner });
  check(
    'demo run stops at the hitl node',
    stopped.status === 'interrupted' && stopped.pendingInterrupt?.nodeId === 'approve',
    stopped.status,
  );

  // --- reject → end -------------------------------------------------------
  const rejected = await engine.resolveGraphInterrupt(stopped.id, 'reject');
  check(
    'reject decision completes the graph',
    rejected.status === 'completed' && rejected.state.approve === 'reject',
    `${rejected.status}/${String(rejected.state.approve)}`,
  );
  check(
    'reject branch skips the apply node',
    !rejected.history.some((entry) => entry.nodeId === 'apply'),
  );

  // --- approve → apply → end ---------------------------------------------
  const second = await engine.beginGraphRun(graph.id);
  await engine.continueGraphRun(second.id, { runNode: fakeRunner });
  const approved = await engine.resolveGraphInterrupt(second.id, 'approve');
  check(
    'approve routes to the apply node',
    approved.status === 'running' && approved.currentNodeId === 'apply',
    `${approved.status}/${approved.currentNodeId}`,
  );
  const finished = await engine.continueGraphRun(approved.id, { runNode: fakeRunner });
  check(
    'approve branch completes after apply',
    finished.status === 'completed' && finished.history.some((entry) => entry.nodeId === 'apply'),
    finished.status,
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
