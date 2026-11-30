import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import {
  DEFAULT_LIMITS,
  isGraphRunStatus,
  isGraphStatus,
  parseGraphDefinition,
  type GraphDefinition,
  type GraphRunStatus,
  type GraphStatus,
} from './schema';

/**
 * Хранилище Execution Graph: определения графов и прогоны.
 *
 * Два режима, как у остальных сторов проекта:
 *   • Supabase (service_role) — основной путь на проде;
 *   • JSON-файлы в data/ — локальная разработка и тесты без базы.
 *
 * Переключение автоматическое через `isSupabaseReady()`. Состояние прогона —
 * это источник истины: движок пишет его после каждого перехода, чтобы граф
 * переживал рестарт процесса и падение шага.
 */

/** Определение графа как хранимая строка: id/имя/версия поверх `definition`. */
export interface Graph {
  id: string;
  name: string;
  version: number;
  status: GraphStatus;
  definition: GraphDefinition;
  createdAt: string;
  updatedAt: string;
}

/** Одна запись истории: исполнение узла с номером попытки. */
export interface GraphNodeRun {
  nodeId: string;
  attempt: number;
  status: 'ok' | 'error';
  error: string | null;
  report: string | null;
  startedAt: string;
  finishedAt: string;
}

/** Ожидание решения человека на HITL-узле. */
export interface GraphPendingInterrupt {
  nodeId: string;
  title: string;
  options: string[];
}

/** Состояние одного прогона графа. */
export interface GraphRun {
  id: string;
  graphId: string;
  status: GraphRunStatus;
  currentNodeId: string | null;
  state: Record<string, unknown>;
  history: GraphNodeRun[];
  pendingInterrupt: GraphPendingInterrupt | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const GRAPHS_FILE = join(DATA_DIR, 'agent-graphs.json');
const RUNS_FILE = join(DATA_DIR, 'agent-graph-runs.json');

/* -------------------------------------------------------------------------- */
/* Файловый слой                                                              */
/* -------------------------------------------------------------------------- */

function readJsonArray<T>(file: string): T[] {
  try {
    if (!existsSync(file)) return [];
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray(file: string, value: unknown[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

/* -------------------------------------------------------------------------- */
/* Маппинг строк Supabase → доменные типы (защитно)                            */
/* -------------------------------------------------------------------------- */

interface GraphRow {
  id: string;
  name: string;
  version: number;
  status: string;
  definition_json: unknown;
  created_at: string;
  updated_at: string;
}

interface GraphRunRow {
  id: string;
  graph_id: string;
  status: string;
  current_node_id: string | null;
  state_json: unknown;
  history_json: unknown;
  pending_interrupt_json: unknown;
  error: string | null;
  created_at: string;
  updated_at: string;
}

function asDefinition(value: unknown): GraphDefinition {
  try {
    return parseGraphDefinition(value);
  } catch {
    return { entry: '', nodes: [], edges: [], limits: { ...DEFAULT_LIMITS } };
  }
}

function asState(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asNodeRun(value: unknown): GraphNodeRun | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.nodeId !== 'string' || !record.nodeId) return null;
  return {
    nodeId: record.nodeId,
    attempt:
      typeof record.attempt === 'number' && Number.isFinite(record.attempt)
        ? Math.max(1, Math.trunc(record.attempt))
        : 1,
    status: record.status === 'ok' || record.status === 'error' ? record.status : 'error',
    error: typeof record.error === 'string' ? record.error : null,
    report: typeof record.report === 'string' ? record.report : null,
    startedAt: typeof record.startedAt === 'string' ? record.startedAt : '',
    finishedAt: typeof record.finishedAt === 'string' ? record.finishedAt : '',
  };
}

function asHistory(value: unknown): GraphNodeRun[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(asNodeRun)
    .filter((entry): entry is GraphNodeRun => entry !== null);
}

function asPendingInterrupt(value: unknown): GraphPendingInterrupt | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.nodeId !== 'string' || !record.nodeId) return null;
  return {
    nodeId: record.nodeId,
    title: typeof record.title === 'string' ? record.title : record.nodeId,
    options: Array.isArray(record.options)
      ? record.options.filter((option): option is string => typeof option === 'string')
      : [],
  };
}

function mapGraph(row: GraphRow): Graph {
  return {
    id: row.id,
    name: row.name,
    version: typeof row.version === 'number' && Number.isFinite(row.version) ? Math.trunc(row.version) : 1,
    status: isGraphStatus(row.status) ? row.status : 'draft',
    definition: asDefinition(row.definition_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGraphRun(row: GraphRunRow): GraphRun {
  return {
    id: row.id,
    graphId: row.graph_id,
    status: isGraphRunStatus(row.status) ? row.status : 'queued',
    currentNodeId: typeof row.current_node_id === 'string' ? row.current_node_id : null,
    state: asState(row.state_json),
    history: asHistory(row.history_json),
    pendingInterrupt: asPendingInterrupt(row.pending_interrupt_json),
    error: typeof row.error === 'string' ? row.error : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/* -------------------------------------------------------------------------- */
/* Определения графов                                                         */
/* -------------------------------------------------------------------------- */

export interface CreateGraphInput {
  name: string;
  version?: number;
  status?: GraphStatus;
  definition: GraphDefinition;
}

export async function createGraph(input: CreateGraphInput): Promise<Graph> {
  const now = new Date().toISOString();
  // Нормализуем при записи: применяем умолчания (limits) и валидируем форму.
  // Бросает zod.ZodError на структурно неверном определении — раньше, чем запуск.
  const definition = parseGraphDefinition(input.definition);
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('agent_graphs')
      .insert({
        name: input.name,
        version: input.version ?? 1,
        status: input.status ?? 'draft',
        definition_json: definition,
      })
      .select('*')
      .single();
    if (error) throw new Error(`agent_graphs insert failed: ${error.message}`);
    return mapGraph(data as GraphRow);
  }

  const graph: Graph = {
    id: randomUUID(),
    name: input.name,
    version: input.version ?? 1,
    status: input.status ?? 'draft',
    definition,
    createdAt: now,
    updatedAt: now,
  };
  const graphs = readJsonArray<Graph>(GRAPHS_FILE);
  writeJsonArray(GRAPHS_FILE, [graph, ...graphs].slice(0, 200));
  return graph;
}

export interface UpdateGraphInput {
  name?: string;
  status?: GraphStatus;
  definition?: GraphDefinition;
}

/**
 * Обновить определение графа с оптимистичной блокировкой по версии.
 *
 * `expectedVersion` — версия, которую редактор загрузил. Если её уже нет
 * (параллельная вкладка сохранила раньше), возвращаем null: API превратит это
 * в 409, а не перезапишет чужую правку. Успешное сохранение всегда поднимает
 * версию на единицу.
 */
export async function updateGraph(
  id: string,
  input: UpdateGraphInput,
  expectedVersion?: number,
): Promise<Graph | null> {
  const definition = input.definition ? parseGraphDefinition(input.definition) : undefined;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');

    // Без `expectedVersion` версию берём из текущей строки. Это путь для
    // служебных вызовов; HTTP-роут всегда передаёт версию явно.
    let baseVersion = expectedVersion;
    if (baseVersion === undefined) {
      const current = await getGraph(id);
      if (!current) return null;
      baseVersion = current.version;
    }

    const row: Record<string, unknown> = {
      version: baseVersion + 1,
      updated_at: new Date().toISOString(),
    };
    if (input.name !== undefined) row.name = input.name;
    if (input.status !== undefined) row.status = input.status;
    if (definition !== undefined) row.definition_json = definition;

    const { data, error } = await client
      .from('agent_graphs')
      .update(row)
      .match(expectedVersion === undefined ? { id } : { id, version: expectedVersion })
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`agent_graphs update failed: ${error.message}`);
    return data ? mapGraph(data as GraphRow) : null;
  }

  const graphs = readJsonArray<Graph>(GRAPHS_FILE);
  const index = graphs.findIndex((graph) => graph.id === id);
  if (index === -1) return null;

  const current = graphs[index];
  if (expectedVersion !== undefined && current.version !== expectedVersion) return null;

  const next: Graph = {
    ...current,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(definition !== undefined ? { definition } : {}),
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
  };
  graphs[index] = next;
  writeJsonArray(GRAPHS_FILE, graphs);
  return next;
}

export async function getGraph(id: string): Promise<Graph | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('agent_graphs')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`agent_graphs read failed: ${error.message}`);
    return data ? mapGraph(data as GraphRow) : null;
  }

  return readJsonArray<Graph>(GRAPHS_FILE).find((graph) => graph.id === id) ?? null;
}

export async function listGraphs(limit = 20): Promise<Graph[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('agent_graphs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) throw new Error(`agent_graphs read failed: ${error.message}`);
    return ((data || []) as GraphRow[]).map(mapGraph);
  }

  return readJsonArray<Graph>(GRAPHS_FILE)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit);
}

/* -------------------------------------------------------------------------- */
/* Прогоны графов                                                             */
/* -------------------------------------------------------------------------- */

export interface CreateGraphRunInput {
  graphId: string;
  status?: GraphRunStatus;
  currentNodeId?: string | null;
  state?: Record<string, unknown>;
  history?: GraphNodeRun[];
  pendingInterrupt?: GraphPendingInterrupt | null;
  error?: string | null;
}

export async function createGraphRun(input: CreateGraphRunInput): Promise<GraphRun> {
  const now = new Date().toISOString();
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('agent_graph_runs')
      .insert({
        graph_id: input.graphId,
        status: input.status ?? 'queued',
        current_node_id: input.currentNodeId ?? null,
        state_json: input.state ?? {},
        history_json: input.history ?? [],
        pending_interrupt_json: input.pendingInterrupt ?? null,
        error: input.error ?? null,
      })
      .select('*')
      .single();
    if (error) throw new Error(`agent_graph_runs insert failed: ${error.message}`);
    return mapGraphRun(data as GraphRunRow);
  }

  const run: GraphRun = {
    id: randomUUID(),
    graphId: input.graphId,
    status: input.status ?? 'queued',
    currentNodeId: input.currentNodeId ?? null,
    state: input.state ?? {},
    history: input.history ?? [],
    pendingInterrupt: input.pendingInterrupt ?? null,
    error: input.error ?? null,
    createdAt: now,
    updatedAt: now,
  };
  const runs = readJsonArray<GraphRun>(RUNS_FILE);
  writeJsonArray(RUNS_FILE, [run, ...runs].slice(0, 500));
  return run;
}

export async function getGraphRun(id: string): Promise<GraphRun | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('agent_graph_runs')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`agent_graph_runs read failed: ${error.message}`);
    return data ? mapGraphRun(data as GraphRunRow) : null;
  }

  return readJsonArray<GraphRun>(RUNS_FILE).find((run) => run.id === id) ?? null;
}

export interface UpdateGraphRunPatch {
  status?: GraphRunStatus;
  currentNodeId?: string | null;
  state?: Record<string, unknown>;
  history?: GraphNodeRun[];
  pendingInterrupt?: GraphPendingInterrupt | null;
  error?: string | null;
}

/**
 * Обновление прогона.
 *
 * `expectedStatus` — оптимистичная блокировка для будущих роутов (одобрение,
 * resume): переход применит только тот запрос, который застал нужный статус.
 */
export async function updateGraphRun(
  id: string,
  patch: UpdateGraphRunPatch,
  expectedStatus?: GraphRunStatus,
): Promise<GraphRun | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const row: Record<string, unknown> = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.currentNodeId !== undefined) row.current_node_id = patch.currentNodeId;
    if (patch.state !== undefined) row.state_json = patch.state;
    if (patch.history !== undefined) row.history_json = patch.history;
    if (patch.pendingInterrupt !== undefined) row.pending_interrupt_json = patch.pendingInterrupt;
    if (patch.error !== undefined) row.error = patch.error;
    if (Object.keys(row).length === 0) return getGraphRun(id);
    row.updated_at = new Date().toISOString();

    const { data, error } = await client
      .from('agent_graph_runs')
      .update(row)
      .match(expectedStatus ? { id, status: expectedStatus } : { id })
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`agent_graph_runs update failed: ${error.message}`);
    return data ? mapGraphRun(data as GraphRunRow) : null;
  }

  const runs = readJsonArray<GraphRun>(RUNS_FILE);
  const index = runs.findIndex((run) => run.id === id);
  if (index === -1) return null;
  if (expectedStatus && runs[index].status !== expectedStatus) return null;

  const next: GraphRun = { ...runs[index], ...patch, updatedAt: new Date().toISOString() };
  runs[index] = next;
  writeJsonArray(RUNS_FILE, runs);
  return next;
}

export async function listGraphRuns(graphId?: string, limit = 20): Promise<GraphRun[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('agent_graph_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (graphId) query = query.eq('graph_id', graphId);
    const { data, error } = await query;
    if (error) throw new Error(`agent_graph_runs read failed: ${error.message}`);
    return ((data || []) as GraphRunRow[]).map(mapGraphRun);
  }

  return readJsonArray<GraphRun>(RUNS_FILE)
    .filter((run) => !graphId || run.graphId === graphId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit);
}
