// Execution Graph Фаза 1: схема, предикаты, компилятор, состояние и движок.
// Supabase и LLM не нужны: графы хранятся в файловом режиме, узлы исполняются
// подставленным runNode. Проверяется детерминированная логика, а не сеть.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-graph-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const schema = await import('../lib/agents/graph/schema.ts');
const predicates = await import('../lib/agents/graph/predicates.ts');
const stateMod = await import('../lib/agents/graph/state.ts');
const compile = await import('../lib/agents/graph/compile.ts');
const graphStore = await import('../lib/agents/graph/store.ts');
const engine = await import('../lib/agents/graph/engine.ts');

const EXAMPLE_DEF = {
  entry: 'scan',
  nodes: [
    { id: 'scan', kind: 'agent', agent: 'seo-auditor' },
    { id: 'analyze', kind: 'agent', agent: 'ceo-strategist', retry: { maxAttempts: 3, backoffMs: 0 } },
    { id: 'fix', kind: 'agent', agent: 'cto-architect' },
    { id: 'approve', kind: 'hitl', title: 'Одобрить', options: ['approve', 'reject'] },
  ],
  edges: [
    { from: 'scan', to: 'analyze' },
    { from: 'analyze', to: 'fix', when: { path: 'status', op: 'eq', value: 'error' } },
    { from: 'analyze', to: 'approve', when: { path: 'status', op: 'eq', value: 'ok' } },
    { from: 'fix', to: 'analyze' },
    { from: 'approve', to: 'end' },
  ],
  limits: { maxSteps: 20, maxNodeVisits: 5 },
} as const;

try {
  // --- Схема: разбор и умолчания -------------------------------------------
  const parsed = schema.parseGraphDefinition({
    entry: 'a',
    nodes: [{ id: 'a', kind: 'agent', agent: 'x', retry: {} }],
    edges: [],
  });
  check('parse fills default limits', parsed.limits.maxSteps === 100 && parsed.limits.maxNodeVisits === 3);
  check('parse fills retry defaults when retry present', parsed.nodes[0].retry?.maxAttempts === 3);

  const positioned = schema.parseGraphDefinition({
    entry: 'a',
    nodes: [{ id: 'a', kind: 'agent', agent: 'x', position: { x: 120.5, y: -40 } }],
    edges: [],
  });
  check(
    'parse preserves node position',
    positioned.nodes[0].position?.x === 120.5 && positioned.nodes[0].position?.y === -40,
  );

  let invalidOpThrew = false;
  try {
    schema.graphDefinitionSchema.parse({
      entry: 'a',
      nodes: [{ id: 'a', kind: 'agent', agent: 'x' }],
      edges: [{ from: 'a', to: 'end', when: { path: 's', op: 'in', value: 1 } }],
    });
  } catch {
    invalidOpThrew = true;
  }
  check('schema rejects unknown when op', invalidOpThrew);

  let negativeAttemptsThrew = false;
  try {
    schema.graphDefinitionSchema.parse({
      entry: 'a',
      nodes: [{ id: 'a', kind: 'agent', agent: 'x', retry: { maxAttempts: 0 } }],
      edges: [],
    });
  } catch {
    negativeAttemptsThrew = true;
  }
  check('schema rejects zero retry attempts', negativeAttemptsThrew);

  // --- Предикаты -----------------------------------------------------------
  const st = { status: 'error', count: 3, scan: { url: 'https://x' } };
  check('predicate eq', predicates.evaluateWhen({ path: 'status', op: 'eq', value: 'error' }, st));
  check('predicate neq', predicates.evaluateWhen({ path: 'status', op: 'neq', value: 'ok' }, st));
  check('predicate contains string', predicates.evaluateWhen({ path: 'status', op: 'contains', value: 'err' }, st));
  check('predicate gt number', predicates.evaluateWhen({ path: 'count', op: 'gt', value: 2 }, st));
  check('predicate lt number', predicates.evaluateWhen({ path: 'count', op: 'lt', value: 4 }, st));
  check('predicate exists missing', !predicates.evaluateWhen({ path: 'nope', op: 'exists' }, st));
  check('predicate exists present', predicates.evaluateWhen({ path: 'status', op: 'exists' }, st));
  check('predicate resolves dotted path', predicates.evaluateWhen({ path: 'scan.url', op: 'contains', value: 'x' }, st));

  // --- Состояние -----------------------------------------------------------
  const merged = stateMod.mergeState(
    { a: 1, __graph: { kept: true } },
    { b: 2, __graph: { hacked: true }, c: undefined },
  );
  check(
    'merge drops reserved key and undefined',
    (merged.__graph as { kept?: boolean; hacked?: boolean }).kept === true &&
      (merged.__graph as { hacked?: boolean }).hacked === undefined &&
      merged.b === 2 &&
      !('c' in merged),
  );
  const book = stateMod.emptyBookkeeping();
  book.lastNode = 'a';
  book.lastStatus = 'ok';
  book.stepCount = 2;
  book.visits = { a: 1 };
  const roundtrip = stateMod.getBookkeeping(stateMod.setBookkeeping({ goal: 'x' }, book));
  check(
    'bookkeeping roundtrips',
    roundtrip.lastNode === 'a' && roundtrip.stepCount === 2 && roundtrip.visits.a === 1,
  );

  const mergedInput = stateMod.mergeState(
    { input: { goal: 'keep' } },
    { input: { goal: 'hacked' }, extra: 1 },
  );
  check(
    'merge protects the input channel',
    (mergedInput.input as { goal?: string }).goal === 'keep' && mergedInput.extra === 1,
  );

  // --- Компилятор ----------------------------------------------------------
  const linear = {
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'end' },
    ],
  } as const;
  check('compile accepts linear graph', compile.compileGraph(linear).ok === true);

  const missingEntry = { entry: 'z', nodes: [{ id: 'a', kind: 'agent', agent: 'x' }], edges: [] } as const;
  check(
    'compile errors on missing entry',
    compile.compileGraph(missingEntry).errors.some((e) => e.includes('entry')),
  );

  const badEdge = { entry: 'a', nodes: [{ id: 'a', kind: 'agent', agent: 'x' }], edges: [{ from: 'a', to: 'nope' }] } as const;
  check(
    'compile errors on edge to unknown node',
    compile.compileGraph(badEdge).errors.some((e) => e.includes('несуществующий')),
  );

  const agentNoRef = { entry: 'a', nodes: [{ id: 'a', kind: 'agent' }], edges: [] } as const;
  check(
    'compile errors on agent without agent field',
    compile.compileGraph(agentNoRef).errors.some((e) => e.includes('agent')),
  );

  const reservedId = {
    entry: 'input',
    nodes: [{ id: 'input', kind: 'agent', agent: 'x' }],
    edges: [],
  } as const;
  check(
    'compile rejects node ids reserved by the engine',
    compile.compileGraph(reservedId).errors.some((e) => e.includes('зарезервирован')),
  );

  const cycle = {
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ],
  } as const;
  check(
    'compile warns on cycle',
    compile.compileGraph(cycle).warnings.some((w) => w.includes('цикл')),
  );

  const unreachable = {
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [{ from: 'a', to: 'end' }],
  } as const;
  check(
    'compile warns on unreachable node',
    compile.compileGraph(unreachable).warnings.some((w) => w.includes('недостижим')),
  );

  const noFallback = {
    entry: 'a',
    nodes: [{ id: 'a', kind: 'agent', agent: 'x' }],
    edges: [{ from: 'a', to: 'end', when: { path: 'status', op: 'eq', value: 'ok' } }],
  } as const;
  check(
    'compile warns on missing fallback edge',
    compile.compileGraph(noFallback).warnings.some((w) => w.includes('безусловного ребра')),
  );

  // --- Движок: линейный поток и перетекание состояния -----------------------
  const calls: string[] = [];
  const linearGraph = await graphStore.createGraph({ name: 'linear', definition: linear });
  const linearRun = await engine.startGraphRun(linearGraph.id, { goal: 'test' }, {
    runNode: async (node) => {
      calls.push(node.id);
      return { status: 'ok', patch: { [node.id]: `done-${node.id}` }, report: `report ${node.id}` };
    },
  });
  check('linear run completes', linearRun.status === 'completed');
  check('linear run visits nodes in order', calls[0] === 'a' && calls[1] === 'b', calls.join(','));
  check(
    'state flows between nodes',
    linearRun.state.a === 'done-a' && linearRun.state.b === 'done-b',
  );
  check(
    'start input is stored under the input channel',
    (linearRun.state.input as { goal?: string } | undefined)?.goal === 'test',
  );
  check('history records both nodes', linearRun.history.length === 2);
  check(
    'completed run is persisted',
    (await graphStore.getGraphRun(linearRun.id))?.status === 'completed',
  );

  // --- Стор: обновление определения и оптимистичная версия ------------------
  const editable = await graphStore.createGraph({ name: 'editable', definition: linear });
  const nextDefinition = schema.parseGraphDefinition(linear);
  nextDefinition.limits.maxSteps = 30;
  const updated = await graphStore.updateGraph(
    editable.id,
    { name: 'editable v2', definition: nextDefinition },
    editable.version,
  );
  check(
    'updateGraph bumps version and saves the definition',
    updated?.version === editable.version + 1 &&
      updated.name === 'editable v2' &&
      updated.definition.limits.maxSteps === 30,
    JSON.stringify({ version: updated?.version, name: updated?.name }),
  );
  const stale = await graphStore.updateGraph(editable.id, { name: 'stale' }, editable.version);
  check('updateGraph rejects a stale version', stale === null);

  // --- Движок: ветвление на ошибку → fix → повторный анализ → HITL ---------
  const seenError: string[] = [];
  let analyzeCalls = 0;
  const errorGraph = await graphStore.createGraph({ name: 'example', definition: EXAMPLE_DEF });
  const errorRun = await engine.startGraphRun(errorGraph.id, {}, {
    runNode: async (node) => {
      seenError.push(node.id);
      if (node.id === 'analyze') {
        analyzeCalls += 1;
        return { status: 'ok', patch: { status: analyzeCalls === 1 ? 'error' : 'ok' } };
      }
      return { status: 'ok', patch: {} };
    },
  });
  check(
    'error branch routes scan→analyze→fix→analyze',
    seenError[0] === 'scan' && seenError[1] === 'analyze' && seenError[2] === 'fix' && seenError[3] === 'analyze',
    seenError.join(','),
  );
  check(
    'error branch reaches the HITL node and interrupts',
    errorRun.status === 'interrupted' && errorRun.pendingInterrupt?.nodeId === 'approve',
  );
  check('agent runner never executes the hitl node', !seenError.includes('approve'));

  // --- Движок: ветвление на ok пропускает fix ------------------------------
  const seenOk: string[] = [];
  const okGraph = await graphStore.createGraph({ name: 'example-ok', definition: EXAMPLE_DEF });
  const okRun = await engine.startGraphRun(okGraph.id, {}, {
    runNode: async (node) => {
      seenOk.push(node.id);
      return { status: 'ok', patch: node.id === 'analyze' ? { status: 'ok' } : {} };
    },
  });
  check(
    'ok branch skips fix and interrupts at HITL',
    seenOk[0] === 'scan' && seenOk[1] === 'analyze' && !seenOk.includes('fix') && okRun.status === 'interrupted',
    seenOk.join(','),
  );

  // --- Движок: ретрай ------------------------------------------------------
  const retryDef = {
    entry: 'a',
    nodes: [{ id: 'a', kind: 'agent', agent: 'x', retry: { maxAttempts: 3, backoffMs: 0 } }],
    edges: [{ from: 'a', to: 'end' }],
  } as const;
  let retryAttempts = 0;
  const retryGraph = await graphStore.createGraph({ name: 'retry', definition: retryDef });
  const retryRun = await engine.startGraphRun(retryGraph.id, {}, {
    runNode: async () => {
      retryAttempts += 1;
      if (retryAttempts < 3) return { status: 'error', patch: {}, error: 'flaky', errorKind: 'unavailable' };
      return { status: 'ok', patch: { done: true } };
    },
  });
  check('retryable failure retries then succeeds', retryAttempts === 3 && retryRun.status === 'completed', String(retryAttempts));
  check('history keeps one entry with the final attempt', retryRun.history.length === 1 && retryRun.history[0].attempt === 3);

  // --- Движок: не-retryable сбой падает после одной попытки ----------------
  let nonRetryCalls = 0;
  const nonRetryGraph = await graphStore.createGraph({ name: 'non-retry', definition: retryDef });
  const nonRetryRun = await engine.startGraphRun(nonRetryGraph.id, {}, {
    runNode: async () => {
      nonRetryCalls += 1;
      return { status: 'error', patch: {}, error: 'bad key', errorKind: 'auth' };
    },
  });
  check(
    'non-retryable failure stops after one attempt and fails the run',
    nonRetryCalls === 1 && nonRetryRun.status === 'failed',
    String(nonRetryCalls),
  );

  // --- Движок: цикл ограничен maxNodeVisits --------------------------------
  const loopDef = {
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ],
    limits: { maxSteps: 100, maxNodeVisits: 2 },
  } as const;
  const loopGraph = await graphStore.createGraph({ name: 'loop', definition: loopDef });
  const loopRun = await engine.startGraphRun(loopGraph.id, {}, {
    runNode: async () => ({ status: 'ok', patch: {} }),
  });
  check(
    'cycle is bounded by maxNodeVisits',
    loopRun.status === 'failed' && (loopRun.error ?? '').includes('посещений'),
    loopRun.error ?? '',
  );

  // --- Движок: лимит шагов ------------------------------------------------
  const stepsDef = {
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ],
    limits: { maxSteps: 5, maxNodeVisits: 100 },
  } as const;
  const stepsGraph = await graphStore.createGraph({ name: 'steps', definition: stepsDef });
  const stepsRun = await engine.startGraphRun(stepsGraph.id, {}, {
    runNode: async () => ({ status: 'ok', patch: {} }),
  });
  check(
    'cycle is bounded by maxSteps',
    stepsRun.status === 'failed' && (stepsRun.error ?? '').includes('шагов'),
    stepsRun.error ?? '',
  );

  // --- Движок: continue не переигрывает завершённый прогон -----------------
  let replayCalls = 0;
  const replayGraph = await graphStore.createGraph({ name: 'replay', definition: linear });
  const replayRun = await engine.startGraphRun(replayGraph.id, {}, {
    runNode: async () => {
      replayCalls += 1;
      return { status: 'ok', patch: {} };
    },
  });
  const continued = await engine.continueGraphRun(replayRun.id, {
    runNode: async () => {
      replayCalls += 1;
      return { status: 'ok', patch: {} };
    },
  });
  check(
    'continue on a completed run does not re-run nodes',
    continued.status === 'completed' && replayCalls === 2,
    String(replayCalls),
  );

  // --- Стор: списки --------------------------------------------------------
  const graphs = await graphStore.listGraphs(50);
  const runs = await graphStore.listGraphRuns(undefined, 200);
  check('graphs are listed newest first', graphs.length >= 8 && graphs[0].createdAt >= graphs[graphs.length - 1].createdAt);
  check('runs are persisted and listed', runs.length >= 8);
  check(
    'runs are filterable by graph id',
    (await graphStore.listGraphRuns(linearGraph.id, 100)).every((run) => run.graphId === linearGraph.id),
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
