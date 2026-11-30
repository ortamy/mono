// Execution Graph Фаза 2+3: HITL-решение, реальный NodeRunner и контекст между
// агентами. Supabase не нужен (файловый стор); LLM подменяется локальным
// OpenAI-совместимым сервером, поэтому тест не ходит в интернет и детерминирован.
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-graph-runtime-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.VIBECODE_API_KEY;
delete process.env.LOCAL_LLM_BASE_URL;
delete process.env.LOCAL_LLM_MODEL;

const graphStore = await import('../lib/agents/graph/store.ts');
const engine = await import('../lib/agents/graph/engine.ts');
const nodes = await import('../lib/agents/graph/nodes.ts');

/* -------------------------------------------------------------------------- */
/* Мок LLM: OpenAI-совместимый /chat/completions, ответы по номеру запроса     */
/* -------------------------------------------------------------------------- */

const REPORT_A = 'REPORT-ALPHA: первый агент нашёл три проблемы с мета-тегами.';
const REPORT_B = 'REPORT-BETA: второй агент учёл предыдущий отчёт.';

const llmBodies: Array<Record<string, unknown>> = [];

const server = createServer((req, res) => {
  if (req.method !== 'POST' || !req.url || !req.url.endsWith('/chat/completions')) {
    res.writeHead(404);
    res.end();
    return;
  }
  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk;
  });
  req.on('end', () => {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      payload = { raw };
    }
    llmBodies.push(payload);
    const content = llmBodies.length === 1 ? REPORT_A : REPORT_B;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    );
  });
});

await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;
process.env.LOCAL_LLM_BASE_URL = `http://127.0.0.1:${port}/v1`;
process.env.LOCAL_LLM_MODEL = 'mock-model';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

/** Узел-агент с мок-исполнителем: без сети, но с реальным потоком состояния. */
const fakeRunner: engine.NodeRunner = async (node) => ({
  status: 'ok',
  patch: {},
  report: `fake-report-${node.id}`,
});

try {
  // --- 1. Чистый построитель контекста ------------------------------------
  const ctx = nodes.buildNodeContext({
    nodeOutputs: {
      scan: { status: 'ok', report: 'SCAN-REPORT' },
      fix: { status: 'ok', report: 'FIX-REPORT' },
    },
  });
  check('buildNodeContext includes every prior report', ctx.includes('SCAN-REPORT') && ctx.includes('FIX-REPORT'));
  check('buildNodeContext labels each node', ctx.includes('Узел «scan»'));

  // --- 2. Проброс контекста: узел №2 получает отчёт узла №1 --------------
  const seen: Array<{ slug: string; context: string }> = [];
  const injectedRunner = nodes.createAgentNodeRunner({
    runReport: async (agent, _task, options) => {
      seen.push({ slug: agent.slug, context: options.context });
      return { text: `report-of-${agent.slug}` };
    },
  });

  const chainDef = {
    entry: 'first',
    nodes: [
      { id: 'first', kind: 'agent', agent: 'cto-architect', task: 'Перечисли риски безопасности API.' },
      { id: 'second', kind: 'agent', agent: 'cro-optimizer', task: 'Предложи улучшения на основе отчёта.' },
    ],
    edges: [
      { from: 'first', to: 'second' },
      { from: 'second', to: 'end' },
    ],
  } as const;

  const chainGraph = await graphStore.createGraph({ name: 'chain-injected', definition: chainDef });
  const chainRun = await engine.startGraphRun(chainGraph.id, {}, { runNode: injectedRunner });
  check('injected runner completes the chain', chainRun.status === 'completed', chainRun.error ?? '');
  check('runner is called once per agent node', seen.length === 2, String(seen.length));
  check('first node receives empty context', seen[0].context === '');
  check(
    'second node context contains the first report',
    seen[1].context.includes('report-of-cto-architect'),
    seen[1].context.slice(0, 120),
  );

  // --- 2b. Стартовый input_payload доходит до контекста каждого узла -------
  const inputContexts: string[] = [];
  const inputGraph = await graphStore.createGraph({
    name: 'input-context',
    definition: {
      entry: 'only',
      nodes: [{ id: 'only', kind: 'agent', agent: 'cto-architect', task: 'Разбери вход.' }],
      edges: [{ from: 'only', to: 'end' }],
    },
  });
  const inputRun = await engine.startGraphRun(
    inputGraph.id,
    { goal: 'Найди стоматологии в Тбилиси' },
    {
      runNode: async (_node, state) => {
        inputContexts.push(nodes.buildNodeContext(state));
        return { status: 'ok', patch: {}, report: 'ok' };
      },
    },
  );
  check(
    'start payload reaches the node context',
    inputRun.status === 'completed' &&
      inputContexts.length === 1 &&
      inputContexts[0].includes('### Вход') &&
      inputContexts[0].includes('Найди стоматологии в Тбилиси'),
    inputContexts[0]?.slice(0, 160) ?? '',
  );

  const pureInputContext = nodes.buildNodeContext({
    input: { goal: 'Найди стоматологии в Тбилиси' },
  });
  check(
    'buildNodeContext renders the input block without prior outputs',
    pureInputContext.startsWith('### Вход') && pureInputContext.includes('стоматологии'),
  );

  // --- 3. HITL: остановка, решение и продолжение -------------------------
  const hitlDef = {
    entry: 'scan',
    nodes: [
      { id: 'scan', kind: 'agent', agent: 'cto-architect', task: 'Собери список рисков.' },
      { id: 'approve', kind: 'hitl', title: 'Одобрить план', options: ['approve', 'reject'] },
      { id: 'publish', kind: 'agent', agent: 'cro-optimizer', task: 'Подготовь план публикации.' },
    ],
    edges: [
      { from: 'scan', to: 'approve' },
      { from: 'approve', to: 'publish', when: { path: 'approve', op: 'eq', value: 'approve' } },
      { from: 'approve', to: 'end', when: { path: 'approve', op: 'eq', value: 'reject' } },
      { from: 'publish', to: 'end' },
    ],
  } as const;

  const hitlGraph = await graphStore.createGraph({ name: 'hitl', definition: hitlDef });
  const hitlRun = await engine.startGraphRun(hitlGraph.id, {}, { runNode: fakeRunner });
  check(
    'graph stops at the hitl node',
    hitlRun.status === 'interrupted' && hitlRun.pendingInterrupt?.nodeId === 'approve',
    hitlRun.status,
  );

  let invalidCode = '';
  try {
    await engine.resolveGraphInterrupt(hitlRun.id, 'maybe');
  } catch (error) {
    invalidCode = error instanceof engine.GraphEngineError ? error.code : 'unknown';
  }
  check('invalid decision is rejected', invalidCode === 'invalid_decision', invalidCode);

  const resolved = await engine.resolveGraphInterrupt(hitlRun.id, 'approve');
  check(
    'approve writes the decision and advances to the next node',
    resolved.status === 'running' && resolved.currentNodeId === 'publish' && resolved.state.approve === 'approve',
    JSON.stringify({ status: resolved.status, current: resolved.currentNodeId, decision: resolved.state.approve }),
  );

  const continued = await engine.continueGraphRun(resolved.id, { runNode: fakeRunner });
  check('resume executes the next node to completion', continued.status === 'completed');
  check(
    'hitl node is not in the execution history',
    continued.history.length === 2 && !continued.history.some((entry) => entry.nodeId === 'approve'),
    continued.history.map((entry) => entry.nodeId).join(','),
  );

  // --- 4. Реальный runAgentReport: контекст попадает в промпт -------------
  // Сбрасываем журнал: предыдущие сценарии LLM не звали.
  llmBodies.length = 0;

  const realDef = {
    entry: 'first',
    nodes: [
      { id: 'first', kind: 'agent', agent: 'cto-architect', task: 'Перечисли риски безопасности API.' },
      { id: 'second', kind: 'agent', agent: 'cro-optimizer', task: 'Предложи улучшения на основе отчёта предыдущего узла.' },
    ],
    edges: [
      { from: 'first', to: 'second' },
      { from: 'second', to: 'end' },
    ],
  } as const;

  const realGraph = await graphStore.createGraph({ name: 'real-runner', definition: realDef });
  const realRun = await engine.startGraphRun(realGraph.id, {}, { runNode: nodes.runAgentNode });

  check('real runAgentReport runner completes', realRun.status === 'completed', realRun.error ?? '');
  check('LLM was called twice (one per agent)', llmBodies.length === 2, String(llmBodies.length));

  const secondText = JSON.stringify(llmBodies[1] ?? {});
  check('second prompt contains the first agent report', secondText.includes(REPORT_A));
  check('second prompt carries the GRAPH_CONTEXT block', secondText.includes('GRAPH_CONTEXT'));
  check(
    'first prompt has no fake prior context',
    !JSON.stringify(llmBodies[0] ?? {}).includes('GRAPH_CONTEXT'),
  );
  check(
    'first node output is persisted as a compact summary',
    (realRun.state.nodeOutputs as Record<string, { summary?: string }> | undefined)?.first?.summary === REPORT_A,
  );
} catch (error) {
  console.error(error);
  fail++;
}

server.closeAllConnections?.();
server.close();

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
