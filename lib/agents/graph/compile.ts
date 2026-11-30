import {
  END_NODE_ID,
  GRAPH_INPUT_KEY,
  GRAPH_RESERVED_KEY,
  type GraphDefinition,
  type GraphEdge,
  type GraphNode,
  type WhenOp,
} from './schema';

/**
 * Статическая проверка графа перед сохранением и запуском.
 *
 * Ошибки — структурная невалидность (битые ссылки, дубли id, отсутствующие
 * поля); предупреждения — подозрительное, но исполнимое: недостижимые узлы,
 * циклы, теневые условия. Движок запускает только граф без ошибок.
 */

export interface CompileResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** Индексы, которые движок строит один раз и переиспользует в цикле. */
export interface GraphIndex {
  nodesById: Map<string, GraphNode>;
  edgesByFrom: Map<string, GraphEdge[]>;
}

export function indexGraph(definition: GraphDefinition): GraphIndex {
  const nodesById = new Map<string, GraphNode>();
  for (const node of definition.nodes) nodesById.set(node.id, node);

  const edgesByFrom = new Map<string, GraphEdge[]>();
  for (const edge of definition.edges) {
    const list = edgesByFrom.get(edge.from) ?? [];
    list.push(edge);
    edgesByFrom.set(edge.from, list);
  }
  return { nodesById, edgesByFrom };
}

/** Операторы, которым нужен `value` (у `exists` его нет). */
const VALUE_OPS: ReadonlySet<WhenOp> = new Set<WhenOp>(['eq', 'neq', 'contains', 'gt', 'lt']);

export function compileGraph(definition: GraphDefinition): CompileResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeIds = new Set(definition.nodes.map((node) => node.id));

  // Входная точка.
  if (!definition.entry) {
    errors.push('entry обязателен');
  } else {
    if (definition.entry === END_NODE_ID) errors.push('entry не может быть «end»');
    if (!nodeIds.has(definition.entry)) {
      errors.push(`entry ссылается на несуществующий узел «${definition.entry}»`);
    }
  }

  // Узлы: уникальность id и обязательные поля по виду.
  const seenIds = new Set<string>();
  for (const node of definition.nodes) {
    if (seenIds.has(node.id)) errors.push(`дублирующийся id узла «${node.id}»`);
    seenIds.add(node.id);

    // Id узла становится корневым ключом состояния (HITL пишет туда решение).
    // Каналы движка заняты: иначе решение HITL молча отбросит `mergeState`.
    if (node.id === GRAPH_INPUT_KEY || node.id === GRAPH_RESERVED_KEY) {
      errors.push(`id узла «${node.id}» зарезервирован движком`);
    }

    if (node.kind === 'agent' && !node.agent) {
      errors.push(`узел «${node.id}» типа agent требует поле agent`);
    }
    if (node.kind === 'hitl') {
      if (!node.title) warnings.push(`у HITL-узла «${node.id}» нет title — подпись возьмётся из id`);
      if (!node.options || node.options.length === 0) {
        warnings.push(`у HITL-узла «${node.id}» нет options — движок подставит [approve, reject]`);
      }
    }
  }

  // Рёбра: ссылки на существующие узлы и полнота условия.
  for (const edge of definition.edges) {
    if (edge.from === END_NODE_ID) {
      errors.push('ребро не может выходить из «end»');
      continue;
    }
    if (!nodeIds.has(edge.from)) errors.push(`ребро выходит из несуществующего узла «${edge.from}»`);
    if (edge.to !== END_NODE_ID && !nodeIds.has(edge.to)) {
      errors.push(`ребро ведёт в несуществующий узел «${edge.to}»`);
    }
    if (edge.from === edge.to) {
      warnings.push(`петля на узле «${edge.from}» — повторение ограничено limits.maxNodeVisits`);
    }
    if (edge.when && VALUE_OPS.has(edge.when.op) && edge.when.value === undefined) {
      errors.push(`условие «${edge.when.path} ${edge.when.op}» требует value`);
    }
  }

  // Теневые условия и отсутствие fallback-ребра.
  for (const node of definition.nodes) {
    const out = definition.edges.filter((edge) => edge.from === node.id);
    if (out.length === 0) continue; // терминальный узел

    const fallbackIndex = out.findIndex((edge) => !edge.when);
    const conditionalAfterFallback = out.some(
      (edge, index) => edge.when && fallbackIndex !== -1 && index > fallbackIndex,
    );
    if (conditionalAfterFallback) {
      warnings.push(
        `у узла «${node.id}» безусловное ребро стоит раньше условных — более поздние условия не сработают`,
      );
    }
    if (out.every((edge) => edge.when)) {
      warnings.push(
        `у узла «${node.id}» нет безусловного ребра: при успехе без совпавшего условия прогон завершится`,
      );
    }
  }

  // Достижимость: узел, до которого нельзя дойти из entry, — мёртвый код.
  const reachable = reachableNodes(definition);
  for (const node of definition.nodes) {
    if (!reachable.has(node.id)) warnings.push(`узел «${node.id}» недостижим из entry`);
  }

  if (hasCycle(definition)) {
    warnings.push('граф содержит цикл: повторение ограничено limits.maxNodeVisits');
  }

  return { ok: errors.length === 0, errors, warnings };
}

function reachableNodes(definition: GraphDefinition): Set<string> {
  const { nodesById, edgesByFrom } = indexGraph(definition);
  const visited = new Set<string>();
  const queue = [definition.entry];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (visited.has(current) || !nodesById.has(current)) continue;
    visited.add(current);
    for (const edge of edgesByFrom.get(current) ?? []) {
      if (edge.to !== END_NODE_ID && !visited.has(edge.to)) queue.push(edge.to);
    }
  }
  return visited;
}

function hasCycle(definition: GraphDefinition): boolean {
  const { edgesByFrom } = indexGraph(definition);
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  for (const node of definition.nodes) color.set(node.id, WHITE);

  const visit = (id: string): boolean => {
    color.set(id, GRAY);
    for (const edge of edgesByFrom.get(id) ?? []) {
      if (edge.to === END_NODE_ID) continue;
      const next = color.get(edge.to) ?? WHITE;
      if (next === GRAY) return true;
      if (next === WHITE && visit(edge.to)) return true;
    }
    color.set(id, BLACK);
    return false;
  };

  for (const node of definition.nodes) {
    if ((color.get(node.id) ?? WHITE) === WHITE && visit(node.id)) return true;
  }
  return false;
}
