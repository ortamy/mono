import { z } from 'zod';

/**
 * Контракт Execution Graph: определение графа как данные.
 *
 * Граф описывает детерминированный поток агентов: узлы — роли или точки HITL,
 * рёбра — переходы (безусловные или с предикатом `when`). Переходы вычисляются
 * чистым кодом (`predicates.ts`), а не решаются LLM на каждом шаге — это
 * сохраняет инвариант проекта «LLM предлагает — код располагает».
 *
 * Модуль изоморфный: только типы и zod, без `node:*` и `next/server`, поэтому
 * его можно импортировать и в клиент (будущий визуальный редактор графа).
 */

/** Вид узла: исполняемая роль или прерывание HITL. */
export const GRAPH_NODE_KINDS = ['agent', 'hitl'] as const;
export type GraphNodeKind = (typeof GRAPH_NODE_KINDS)[number];

/** Операторы условного перехода. Закрытый список — произвольного кода нет. */
export const WHEN_OPS = ['eq', 'neq', 'contains', 'gt', 'lt', 'exists'] as const;
export type WhenOp = (typeof WHEN_OPS)[number];

/** Статусы прогона графа. Совпадают с констрейнтом миграции 133. */
export const GRAPH_RUN_STATUSES = [
  'queued',
  'running',
  'interrupted',
  'waiting_approval',
  'paused',
  'completed',
  'failed',
  'cancelled',
] as const;
export type GraphRunStatus = (typeof GRAPH_RUN_STATUSES)[number];

/** Статус определения графа (жизненный цикл). */
export const GRAPH_STATUSES = ['draft', 'live', 'archived'] as const;
export type GraphStatus = (typeof GRAPH_STATUSES)[number];

/** Резервный id «конца»: ребро с `to: "end"` — терминальный успех. */
export const END_NODE_ID = 'end';

/**
 * Резервный канал состояния, которым владеет движок.
 *
 * Узлы не могут писать в него: `mergeState` отбрасывает такой ключ. Внутри —
 * служебная бухгалтерия (последний узел, статус, ошибка, счётчики), по которой
 * условные рёбра маршрутизируют ветвления, а лимиты ограничивают циклы.
 */
export const GRAPH_RESERVED_KEY = '__graph';

/**
 * Канал стартового payload пользователя.
 *
 * Движок кладёт сюда `input_payload` при создании прогона, а `buildNodeContext`
 * вставляет его в контекст каждого узла (иначе первый агент не увидит задачу).
 * Узлы писать в канал не могут: `mergeState` отбрасывает ключ — входные данные
 * остаются неизменными на всём протяжении прогона.
 */
export const GRAPH_INPUT_KEY = 'input';

/** Умолчания политики повтора узла: 3 попытки (1 + 2 повтора), backoff 500 мс. */
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_BACKOFF_MS = 500;
/** Умолчания лимитов графа. */
export const DEFAULT_MAX_STEPS = 100;
export const DEFAULT_MAX_NODE_VISITS = 3;

const retryPolicySchema = z
  .object({
    maxAttempts: z.number().int().min(1).max(10).default(DEFAULT_MAX_ATTEMPTS),
    backoffMs: z.number().int().min(0).max(60_000).default(DEFAULT_BACKOFF_MS),
  })
  .strict();

/**
 * Координаты узла на холсте визуального редактора.
 *
 * Движок их не читает: поле существует только для того, чтобы редактор мог
 * восстановить раскладку после сохранения и перезагрузки. Ограничение конечных
 * значений защищает JSON от `NaN`/`Infinity`, которые не переживают JSONB.
 */
const positionSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();

const whenSchema = z
  .object({
    path: z.string().trim().min(1).max(200),
    op: z.enum(WHEN_OPS),
    value: z.unknown().optional(),
  })
  .strict();

const nodeSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9_-]+$/i, 'id узла: только буквы, цифры, _ - (точка — разделитель пути)'),
    kind: z.enum(GRAPH_NODE_KINDS),
    agent: z.string().trim().min(1).max(64).optional(),
    task: z.string().trim().max(2000).optional(),
    retry: retryPolicySchema.optional(),
    title: z.string().trim().max(200).optional(),
    options: z.array(z.string().trim().min(1).max(100)).max(10).optional(),
    position: positionSchema.optional(),
  })
  .strict();

const edgeSchema = z
  .object({
    from: z.string().trim().min(1).max(64),
    to: z.string().trim().min(1).max(64),
    when: whenSchema.optional(),
  })
  .strict();

const limitsSchema = z
  .object({
    maxSteps: z.number().int().min(1).max(1000).default(DEFAULT_MAX_STEPS),
    maxNodeVisits: z.number().int().min(1).max(100).default(DEFAULT_MAX_NODE_VISITS),
  })
  .strict();

export const graphDefinitionSchema = z
  .object({
    entry: z.string().trim().min(1).max(64),
    nodes: z.array(nodeSchema).min(1),
    edges: z.array(edgeSchema).default([]),
    limits: limitsSchema.optional(),
  })
  .strict();

export interface RetryPolicy {
  maxAttempts: number;
  backoffMs: number;
}

export interface WhenPredicate {
  path: string;
  op: WhenOp;
  value?: unknown;
}

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  /** Роль агента (slug/id) для `kind: 'agent'`. */
  agent?: string;
  /** Инструкция узла — уйдёт в промпт роли на фазе интеграции с `runAgentReport`. */
  task?: string;
  retry?: RetryPolicy;
  /** Человеческая подпись HITL-узла. */
  title?: string;
  /** Варианты решения HITL-узла. Пусто — движок подставит [approve, reject]. */
  options?: string[];
  /** Координаты на холсте редактора; движок поле игнорирует. */
  position?: { x: number; y: number };
}

export interface GraphEdge {
  from: string;
  to: string;
  when?: WhenPredicate;
}

export interface GraphLimits {
  maxSteps: number;
  maxNodeVisits: number;
}

export interface GraphDefinition {
  entry: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  limits: GraphLimits;
}

export const DEFAULT_LIMITS: GraphLimits = {
  maxSteps: DEFAULT_MAX_STEPS,
  maxNodeVisits: DEFAULT_MAX_NODE_VISITS,
};

export function isGraphNodeKind(value: unknown): value is GraphNodeKind {
  return typeof value === 'string' && (GRAPH_NODE_KINDS as readonly string[]).includes(value);
}

export function isGraphRunStatus(value: unknown): value is GraphRunStatus {
  return typeof value === 'string' && (GRAPH_RUN_STATUSES as readonly string[]).includes(value);
}

export function isGraphStatus(value: unknown): value is GraphStatus {
  return typeof value === 'string' && (GRAPH_STATUSES as readonly string[]).includes(value);
}

/**
 * Разобрать определение графа и применить умолчания.
 *
 * Бросает `z.ZodError` на структурно неверном входе. Семантические проверки
 * (ссылки на узлы, достижимость, циклы, теневые условия) живут в `compile.ts`.
 */
export function parseGraphDefinition(raw: unknown): GraphDefinition {
  const parsed = graphDefinitionSchema.parse(raw);
  return {
    entry: parsed.entry,
    nodes: parsed.nodes.map((node) => ({ ...node })),
    edges: parsed.edges.map((edge) => ({ ...edge })),
    limits: parsed.limits ?? { ...DEFAULT_LIMITS },
  };
}
