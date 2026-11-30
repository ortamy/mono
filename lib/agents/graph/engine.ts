import { compileGraph, indexGraph } from './compile';
import { evaluateWhen } from './predicates';
import {
  backoffMs,
  executionFromError,
  isRetryableExecution,
  type NodeExecution,
} from './retry';
import {
  DEFAULT_BACKOFF_MS,
  DEFAULT_LIMITS,
  DEFAULT_MAX_ATTEMPTS,
  END_NODE_ID,
  GRAPH_INPUT_KEY,
  type GraphDefinition,
  type GraphEdge,
  type GraphNode,
  type GraphRunStatus,
  type RetryPolicy,
} from './schema';
import { emptyBookkeeping, getBookkeeping, mergeState, setBookkeeping, type GraphState } from './state';
import * as store from './store';
import type { Graph, GraphNodeRun, GraphPendingInterrupt, GraphRun } from './store';

/**
 * Execution Graph Engine — детерминированный супервайзер (state machine core).
 *
 * Модель LangGraph: общий `GraphState` течёт по узлам-редьюсерам, а переходы
 * вычисляются чистыми предикатами по состоянию. Узел получает состояние и
 * возвращает патч; движок сливает патч, обновляет резервную бухгалтерию и
 * выбирает следующий узел по рёбрам.
 *
 * Исполнение последовательное (по одному узлу), состояние пишется в БД после
 * каждого перехода — поэтому прогон переживает рестарт процесса. Узлы-агенты
 * в этой фазе исполняются подставленным `NodeRunner` (без LLM); фаза 3 подключит
 * `runAgentReport` и запись в `agent_runs` + `agent_trace_events`.
 */

/** Подстановка исполнения узла — для тестов и будущей интеграции с `runAgentReport`. */
export type NodeRunner = (node: GraphNode, state: GraphState) => Promise<NodeExecution>;

export interface GraphEngineDeps {
  runNode?: NodeRunner;
  sleep?: (ms: number) => Promise<void>;
}

export type GraphEngineErrorCode =
  | 'not_found'
  | 'invalid_graph'
  | 'no_runner'
  | 'invalid_resume'
  | 'invalid_decision';

export class GraphEngineError extends Error {
  constructor(
    public readonly code: GraphEngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'GraphEngineError';
  }
}

/** HTTP-статус для кода ошибки: роуты не должны изобретать свой маппинг. */
export const GRAPH_ERROR_STATUS: Record<GraphEngineErrorCode, number> = {
  not_found: 404,
  invalid_graph: 422,
  no_runner: 500,
  invalid_resume: 409,
  invalid_decision: 400,
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Прогоны, которые уже исполняются в этом процессе (single-flight на run id). */
const activeRuns = new Map<string, Promise<GraphRun>>();

function isTerminalStatus(status: GraphRunStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/** Статусы, в которых прогон ждёт внешнего решения (resume — фаза 2). */
function isAwaitingExternal(status: GraphRunStatus): boolean {
  return status === 'interrupted' || status === 'waiting_approval' || status === 'paused';
}

function requireValid(graph: Graph): void {
  const result = compileGraph(graph.definition);
  if (!result.ok) {
    throw new GraphEngineError('invalid_graph', `Граф невалиден: ${result.errors.join('; ')}`);
  }
}

async function loadValidGraph(graphId: string): Promise<Graph> {
  const graph = await store.getGraph(graphId);
  if (!graph) throw new GraphEngineError('not_found', 'Граф не найден');
  requireValid(graph);
  return graph;
}

function createRunFor(graph: Graph, input: GraphState): Promise<GraphRun> {
  // Вход — отдельный канал, а не плоский merge: так условие `input.status` не
  // конфликтует с патчем узла `status`, а `buildNodeContext` может отдать его
  // первому агенту. `mergeState` защищает канал от записи узлами.
  const state = setBookkeeping({ [GRAPH_INPUT_KEY]: input }, emptyBookkeeping());
  return store.createGraphRun({
    graphId: graph.id,
    status: 'queued',
    currentNodeId: graph.definition.entry,
    state,
    history: [],
    pendingInterrupt: null,
    error: null,
  });
}

/**
 * Создать прогон, но не исполнять его.
 *
 * Точка входа для HTTP-роута запуска: он отвечает `runId` сразу, а тяжёлые
 * узлы поднимает `continueGraphRun` фоном. `startGraphRun` ниже — тот же путь,
 * но с ожиданием исполнения (тесты, CLI).
 */
export async function beginGraphRun(graphId: string, input: GraphState = {}): Promise<GraphRun> {
  const graph = await loadValidGraph(graphId);
  return createRunFor(graph, input);
}

/**
 * Запустить новый прогон графа и дождаться исполнения.
 *
 * Создаёт прогон в `queued` со стартовым состоянием (вход пользователя + пустая
 * бухгалтерия) и ведёт его до терминального статуса или прерывания.
 */
export async function startGraphRun(
  graphId: string,
  input: GraphState,
  deps: GraphEngineDeps = {},
): Promise<GraphRun> {
  const graph = await loadValidGraph(graphId);
  const run = await createRunFor(graph, input);
  return executeRun(run, graph.definition, deps);
}

/**
 * Продолжить прогон, оставленный в `running` (например, после рестарта процесса).
 *
 * Терминальные и ожидающие решения статусы не трогаются: завершённый прогон не
 * переигрывается, а прерванный ждёт решения человека (фаза 2).
 */
export async function continueGraphRun(
  runId: string,
  deps: GraphEngineDeps = {},
): Promise<GraphRun> {
  const run = await store.getGraphRun(runId);
  if (!run) throw new GraphEngineError('not_found', 'Прогон графа не найден');
  if (isTerminalStatus(run.status) || isAwaitingExternal(run.status)) return run;

  const graph = await store.getGraph(run.graphId);
  if (!graph) throw new GraphEngineError('not_found', 'Граф прогона не найден');
  requireValid(graph);

  return executeRun(run, graph.definition, deps);
}

/**
 * Записать решение человека на HITL-узле и продвинуть прогон к следующему узлу.
 *
 * Не исполняет граф — только применяет решение, вычисляет переход по рёбрам
 * HITL-узла и переводит прогон в `running` (или `completed`, если решение ведёт
 * в `end`). Само исполнение поднимает `continueGraphRun`: так HTTP-роут отвечает
 * сразу, а тяжёлые узлы идут фоном — как у оркестратора.
 *
 * Решение пишется в канал узла: `state[nodeId] = decision`. Условные рёбра
 * HITL-узла маршрутизируют по этому каналу (`{ path: nodeId, op: 'eq' }`).
 * `updateGraphRun` с `expectedStatus: 'interrupted'` — оптимистичная блокировка:
 * два одновременных approve не применят решение дважды.
 */
export async function resolveGraphInterrupt(
  runId: string,
  decision: string,
): Promise<GraphRun> {
  const run = await store.getGraphRun(runId);
  if (!run) throw new GraphEngineError('not_found', 'Прогон графа не найден');
  if (run.status !== 'interrupted' || !run.pendingInterrupt) {
    throw new GraphEngineError('invalid_resume', 'Прогон не ждёт решения человека');
  }

  const graph = await store.getGraph(run.graphId);
  if (!graph) throw new GraphEngineError('not_found', 'Граф прогона не найден');
  requireValid(graph);

  const pending = run.pendingInterrupt;
  const hitlNode = graph.definition.nodes.find((node) => node.id === pending.nodeId);
  if (!hitlNode || hitlNode.kind !== 'hitl') {
    throw new GraphEngineError('invalid_resume', 'Ожидающее прерывание ссылается на не-HITL узел');
  }

  const options = pending.options.length > 0 ? pending.options : ['approve', 'reject'];
  if (!options.includes(decision)) {
    throw new GraphEngineError(
      'invalid_decision',
      `Решение должно быть одним из: ${options.join(', ')}`,
    );
  }

  const state = mergeState(run.state, { [pending.nodeId]: decision });
  const { edgesByFrom } = indexGraph(graph.definition);
  const next = resolveNext(edgesByFrom.get(pending.nodeId) ?? [], state, 'ok');

  const patch: store.UpdateGraphRunPatch = {
    state,
    pendingInterrupt: null,
    error: null,
  };
  if (next == null || next === END_NODE_ID) {
    patch.status = 'completed';
    patch.currentNodeId = null;
  } else {
    patch.status = 'running';
    patch.currentNodeId = next;
  }

  const updated = await store.updateGraphRun(run.id, patch, 'interrupted');
  if (!updated) {
    throw new GraphEngineError('invalid_resume', 'Прогон уже не ждёт решения');
  }
  return updated;
}

function executeRun(run: GraphRun, definition: GraphDefinition, deps: GraphEngineDeps): Promise<GraphRun> {
  const existing = activeRuns.get(run.id);
  if (existing) return existing;

  const promise = doExecute(run, definition, deps).finally(() => {
    activeRuns.delete(run.id);
  });
  activeRuns.set(run.id, promise);
  return promise;
}

/**
 * Ядро: цикл «взять узел → выполнить → смержить → выбрать следующий → сохранить».
 *
 * Правило маршрутизации после узла:
 *   • успех (`status: 'ok'`) — первое совпавшее условное или безусловное ребро;
 *   • ошибка (`status: 'error'`) — только совпавшее УСЛОВНОЕ ребро (явный
 *     error-обработчик); безусловные рёбра пропускаются, чтобы упавший узел не
 *     «успешно завершился» по обычной стрелке. Нет совпадения — прогон `failed`.
 */
async function doExecute(run: GraphRun, definition: GraphDefinition, deps: GraphEngineDeps): Promise<GraphRun> {
  const { nodesById, edgesByFrom } = indexGraph(definition);
  // Строка в БД или ручная правка могли оставить граф без limits — берём умолчания.
  const limits = definition.limits ?? DEFAULT_LIMITS;
  const sleep = deps.sleep ?? defaultSleep;
  const runNode = deps.runNode;
  const nowIso = () => new Date().toISOString();

  let working: GraphRun = { ...run };
  const persist = async (): Promise<GraphRun> => {
    const updated = await store.updateGraphRun(run.id, {
      status: working.status,
      currentNodeId: working.currentNodeId,
      state: working.state,
      history: working.history,
      pendingInterrupt: working.pendingInterrupt,
      error: working.error,
    });
    if (updated) working = updated;
    return working;
  };

  let book = getBookkeeping(working.state);
  if (working.currentNodeId == null) working.currentNodeId = definition.entry;
  working.status = 'running';
  await persist();

  for (;;) {
    if (book.stepCount >= limits.maxSteps) {
      working.status = 'failed';
      working.error = `Превышен лимит шагов (${limits.maxSteps})`;
      working.currentNodeId = null;
      return persist();
    }

    const current = working.currentNodeId;
    if (current == null) {
      working.status = book.lastStatus === 'ok' ? 'completed' : 'failed';
      working.error = book.lastError;
      return persist();
    }

    const node = nodesById.get(current);
    if (!node) {
      working.status = 'failed';
      working.error = `Узел «${current}» не найден в графе`;
      working.currentNodeId = null;
      return persist();
    }

    const visits = book.visits[current] ?? 0;
    if (visits >= limits.maxNodeVisits) {
      working.status = 'failed';
      working.error = `Превышен лимит посещений узла «${current}» (${limits.maxNodeVisits})`;
      working.currentNodeId = null;
      return persist();
    }

    if (node.kind === 'hitl') {
      working.status = 'interrupted';
      working.error = null;
      working.pendingInterrupt = {
        nodeId: node.id,
        title: node.title ?? node.id,
        options: node.options && node.options.length > 0 ? node.options : ['approve', 'reject'],
      };
      return persist();
    }

    if (!runNode) {
      throw new GraphEngineError('no_runner', `Узел «${current}» — агент, но runNode не передан`);
    }

    const startedAt = nowIso();
    const execution = await runNodeWithRetry(node, working.state, runNode, sleep);
    const finishedAt = nowIso();

    working.state = mergeState(working.state, execution.patch);

    const nextVisits = { ...book.visits, [current]: visits + 1 };
    book = {
      lastNode: current,
      lastStatus: execution.status,
      lastError: execution.error ?? null,
      stepCount: book.stepCount + 1,
      visits: nextVisits,
    };
    working.state = setBookkeeping(working.state, book);

    const entry: GraphNodeRun = {
      nodeId: current,
      attempt: execution.attempt ?? 1,
      status: execution.status,
      error: execution.error ? execution.error.slice(0, 2000) : null,
      report: execution.report ? execution.report.slice(0, 4000) : null,
      startedAt,
      finishedAt,
    };
    working.history = [...working.history, entry];

    const next = resolveNext(edgesByFrom.get(current) ?? [], working.state, execution.status);

    if (next == null) {
      working.currentNodeId = null;
      working.status = execution.status === 'ok' ? 'completed' : 'failed';
      working.error =
        execution.status === 'ok'
          ? null
          : execution.error ?? 'Ни одно условие не совпало и нет безусловного ребра';
      return persist();
    }

    if (next === END_NODE_ID) {
      working.currentNodeId = null;
      working.status = 'completed';
      working.error = null;
      return persist();
    }

    working.currentNodeId = next;
    working.status = 'running';
    working.error = null;
    await persist();
  }
}

/**
 * Выполнить узел с повтором.
 *
 * `maxAttempts` — всего попыток (первая + повторы). Повторяется только
 * retryable-класс отказа (`isRetryableExecution`); ошибка без класса — одна
 * попытка, как и 402/401/403.
 */
async function runNodeWithRetry(
  node: GraphNode,
  state: GraphState,
  runNode: NodeRunner,
  sleep: (ms: number) => Promise<void>,
): Promise<NodeExecution> {
  const policy: RetryPolicy = node.retry ?? {
    maxAttempts: DEFAULT_MAX_ATTEMPTS,
    backoffMs: DEFAULT_BACKOFF_MS,
  };

  let last: NodeExecution | null = null;
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    let execution: NodeExecution;
    try {
      execution = await runNode(node, state);
    } catch (error) {
      execution = executionFromError(error);
    }
    execution.attempt = attempt;

    if (execution.status === 'ok') return execution;

    last = execution;
    const canRetry = attempt < policy.maxAttempts && isRetryableExecution(execution);
    if (!canRetry) break;

    const delay = backoffMs(policy.backoffMs, attempt);
    if (delay > 0) await sleep(delay);
  }

  return (
    last ?? {
      status: 'error',
      patch: {},
      error: 'Узел завершился без результата',
      attempt: policy.maxAttempts,
    }
  );
}

/**
 * Выбрать следующий узел по рёбрам. `outcome` — итог исполнения узла (`ok`/`error`).
 */
function resolveNext(
  edges: GraphEdge[],
  state: GraphState,
  outcome: 'ok' | 'error',
): string | null {
  for (const edge of edges) {
    if (edge.when) {
      if (evaluateWhen(edge.when, state)) return edge.to;
      continue;
    }
    if (outcome === 'ok') return edge.to;
  }
  return null;
}
