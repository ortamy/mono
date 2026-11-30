import {
  DEFAULT_LIMITS,
  END_NODE_ID,
  GRAPH_INPUT_KEY,
  GRAPH_RESERVED_KEY,
  type GraphDefinition,
  type GraphLimits,
  type GraphNode,
  type GraphNodeKind,
  type GraphStatus,
  type RetryPolicy,
  type WhenPredicate,
} from './schema';

/**
 * Чистый адаптер между доменным `GraphDefinition` и состоянием React Flow.
 *
 * Здесь нет React и DOM: только формы данных, генерация id, BFS-раскладка и
 * сериализация. Компонент холста отвечает за координаты мыши и стили, а этот
 * модуль — за то, чтобы в `definition_json` не попали `measured`, `selected`
 * и прочие runtime-поля React Flow (схема узла строгая).
 */

export type EditorKind = GraphNodeKind | 'end';

export type EditorNodeData = {
  kind: EditorKind;
  agent?: string;
  task?: string;
  retry?: RetryPolicy;
  title?: string;
  options?: string[];
  /** Подпись на карточке: title, slug агента или id. */
  label: string;
};

export interface EditorNode {
  id: string;
  type: EditorKind;
  position: { x: number; y: number };
  data: EditorNodeData;
  selected?: boolean;
}

export type EditorEdgeData = {
  when?: WhenPredicate;
};

export interface EditorEdge {
  id: string;
  source: string;
  target: string;
  data: EditorEdgeData;
  selected?: boolean;
}

export type EditorSelection = { kind: 'node' | 'edge'; id: string } | null;

export interface EditorGraphSource {
  id: string;
  name: string;
  version: number;
  status: GraphStatus;
  definition: GraphDefinition;
}

export interface EditorGraphState {
  nodes: EditorNode[];
  edges: EditorEdge[];
  entry: string | null;
  limits: GraphLimits;
}

/** Стартовые координаты для click-to-add: без DOM и без знания viewport. */
export const DEFAULT_NODE_POSITION = { x: 80, y: 80 };
export const NODE_X_GAP = 280;
export const NODE_Y_GAP = 120;

export function isValidNodeId(id: string): boolean {
  return /^[a-z0-9_-]{1,64}$/i.test(id);
}

/** `end`, `input` и `__graph` заняты движком: id узла не может с ними совпасть. */
export function isReservedNodeId(id: string): boolean {
  return id === END_NODE_ID || id === GRAPH_INPUT_KEY || id === GRAPH_RESERVED_KEY;
}

/** Слаг агента → безопасный id; коллизии разводим суффиксом. */
export function uniqueNodeId(base: string, used: ReadonlySet<string>): string {
  const normalized =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'node';

  let candidate = normalized;
  let index = 2;
  while (used.has(candidate) || isReservedNodeId(candidate)) {
    candidate = `${normalized}-${index}`;
    index += 1;
  }
  return candidate;
}

let edgeSeq = 0;

/** Уникальный id ребра: React Flow требует стабильный ключ даже для параллельных рёбер. */
export function createEdgeId(source: string, target: string): string {
  edgeSeq += 1;
  return `${source}->${target}-${Date.now().toString(36)}-${edgeSeq}`;
}

function positionOf(node: GraphNode, fallback: { x: number; y: number }) {
  const position = node.position;
  if (
    position &&
    Number.isFinite(position.x) &&
    Number.isFinite(position.y)
  ) {
    return { x: position.x, y: position.y };
  }
  return fallback;
}

/**
 * Послойная раскладка для графов без сохранённых `position`.
 *
 * BFS от entry по X, соседи уровня по Y — та же детерминированная схема, что
 * рисовал старый просмотрщик. Недостижимые узлы ставим после последнего слоя,
 * чтобы они не накладывались на основной поток.
 */
export function computePositions(definition: GraphDefinition): Map<string, { x: number; y: number }> {
  const outgoing = new Map<string, string[]>();
  for (const edge of definition.edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge.to);
    outgoing.set(edge.from, list);
  }

  const levels = new Map<string, number>();
  const queue: Array<{ id: string; depth: number }> = [{ id: definition.entry, depth: 0 }];
  while (queue.length > 0) {
    const { id, depth } = queue.shift() as { id: string; depth: number };
    if (levels.has(id) || id === END_NODE_ID) continue;
    levels.set(id, depth);
    for (const to of outgoing.get(id) ?? []) {
      if (to !== END_NODE_ID && !levels.has(to)) queue.push({ id: to, depth: depth + 1 });
    }
  }

  const maxLevel = Math.max(0, ...Array.from(levels.values()));
  for (const node of definition.nodes) {
    if (!levels.has(node.id)) levels.set(node.id, maxLevel + 1);
  }

  const byLevel = new Map<number, string[]>();
  for (const node of definition.nodes) {
    const level = levels.get(node.id) ?? 0;
    const list = byLevel.get(level) ?? [];
    list.push(node.id);
    byLevel.set(level, list);
  }

  const positions = new Map<string, { x: number; y: number }>();
  byLevel.forEach((ids, level) => {
    ids.forEach((id, index) => {
      positions.set(id, {
        x: level * NODE_X_GAP,
        y: index * NODE_Y_GAP - (ids.length - 1) * (NODE_Y_GAP / 2),
      });
    });
  });
  return positions;
}

export function graphToEditor(
  definition: GraphDefinition,
): Pick<EditorGraphState, 'nodes' | 'edges' | 'entry' | 'limits'> {
  const positions = computePositions(definition);
  const nodes: EditorNode[] = definition.nodes.map((node) => ({
    id: node.id,
    type: node.kind,
    position: positionOf(node, positions.get(node.id) ?? DEFAULT_NODE_POSITION),
    data: {
      kind: node.kind,
      agent: node.agent,
      task: node.task,
      retry: node.retry,
      title: node.title,
      options: node.options,
      label: node.title ?? node.agent ?? node.id,
    },
  }));

  const hasEnd = definition.edges.some((edge) => edge.to === END_NODE_ID);
  if (hasEnd) {
    const maxX = Math.max(0, ...nodes.map((node) => node.position.x));
    nodes.push({
      id: END_NODE_ID,
      type: 'end',
      position: { x: maxX + NODE_X_GAP, y: 0 },
      data: { kind: 'end', label: END_NODE_ID },
    });
  }

  const edges: EditorEdge[] = definition.edges.map((edge, index) => ({
    id: `${edge.from}->${edge.to}-${index}`,
    source: edge.from,
    target: edge.to,
    data: edge.when ? { when: edge.when } : {},
  }));

  return {
    nodes,
    edges,
    entry: definition.entry || null,
    limits: definition.limits ?? { ...DEFAULT_LIMITS },
  };
}

/**
 * Состояние редактора → строгий `GraphDefinition`.
 *
 * Виртуальный `end` и runtime-поля React Flow отбрасываются; позиции попадают
 * только как конечные `x/y`. Рёбра на несуществующие узлы отфильтровываются,
 * чтобы не отдавать серверу заведомо невалидную ссылку.
 */
export function editorToDefinition(
  nodes: EditorNode[],
  edges: EditorEdge[],
  entry: string | null,
  limits: GraphLimits,
): GraphDefinition {
  const domainNodes: GraphNode[] = nodes
    .filter((node) => node.data.kind !== 'end')
    .map((node) => {
      const data = node.data;
      const kind: GraphNodeKind = data.kind === 'hitl' ? 'hitl' : 'agent';
      const graphNode: GraphNode = { id: node.id, kind };
      if (data.agent) graphNode.agent = data.agent;
      if (data.task) graphNode.task = data.task;
      if (data.retry) graphNode.retry = { ...data.retry };
      if (data.title) graphNode.title = data.title;
      if (data.options && data.options.length > 0) graphNode.options = [...data.options];
      if (Number.isFinite(node.position.x) && Number.isFinite(node.position.y)) {
        graphNode.position = { x: node.position.x, y: node.position.y };
      }
      return graphNode;
    });

  const ids = new Set(domainNodes.map((node) => node.id));
  const domainEdges = edges
    .filter(
      (edge) =>
        edge.source !== END_NODE_ID &&
        ids.has(edge.source) &&
        (edge.target === END_NODE_ID || ids.has(edge.target)),
    )
    .map((edge) => {
      const result: GraphDefinition['edges'][number] = {
        from: edge.source,
        to: edge.target,
      };
      if (edge.data.when) result.when = edge.data.when;
      return result;
    });

  return {
    entry: entry ?? '',
    nodes: domainNodes,
    edges: domainEdges,
    limits: { ...limits },
  };
}

export function createAgentNode(
  agent: { slug: string; name: string },
  position: { x: number; y: number },
  used: ReadonlySet<string>,
): EditorNode {
  const id = uniqueNodeId(agent.slug, used);
  return {
    id,
    type: 'agent',
    position,
    data: {
      kind: 'agent',
      agent: agent.slug,
      label: agent.name,
    },
  };
}

export function createHitlNode(
  title: string,
  position: { x: number; y: number },
  used: ReadonlySet<string>,
): EditorNode {
  const id = uniqueNodeId('approval', used);
  return {
    id,
    type: 'hitl',
    position,
    data: {
      kind: 'hitl',
      title,
      options: ['approve', 'reject'],
      label: title,
    },
  };
}

export function whenLabel(when: WhenPredicate | undefined): string | undefined {
  if (!when) return undefined;
  if (when.op === 'exists') return `${when.path} ${when.op}`;
  return `${when.path} ${when.op} ${formatWhenValue(when.value)}`.trim();
}

/** Для формы: `undefined` показываем пустой строкой, объект — JSON. */
export function formatWhenValue(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Значение из поля формы.
 *
 * Строка остаётся строкой, числа и `true/false/null` становятся примитивами,
 * JSON-объект/массив разбирается. Это компромисс без отдельного селектора типа:
 * `"123"` в кавычках останется строкой, `123` — числом.
 */
export function parseWhenValue(raw: string): unknown {
  const value = raw.trim();
  if (!value) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
  if (value.startsWith('{') || value.startsWith('[') || value.startsWith('"')) {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }
  return value;
}

export function nextNodePosition(nodes: EditorNode[]): { x: number; y: number } {
  const offset = nodes.filter((node) => node.data.kind !== 'end').length;
  return {
    x: DEFAULT_NODE_POSITION.x + (offset % 3) * NODE_X_GAP,
    y: DEFAULT_NODE_POSITION.y + Math.floor(offset / 3) * NODE_Y_GAP,
  };
}
