import { runAgentReport } from '../executive';
import * as store from '../store';
import type { Agent, Task } from '../types';
import type { NodeRunner } from './engine';
import { executionFromError, type NodeExecution } from './retry';
import type { GraphNode } from './schema';
import { getGraphInput, type GraphState } from './state';

/**
 * Реальные узлы Execution Graph: `NodeRunner`, который исполняет роль через
 * `runAgentReport`, и передача контекста между узлами.
 *
 * Контекст живёт в состоянии, а не в истории прогона. Узел кладёт в общий канал
 * `nodeOutputs` **компактный JSON**, а следующий узел получает только его.
 * Сырой Markdown-отчёт остаётся в `history_json` для человека (HITL, аудит), но
 * в `state_json` и в промпт следующего узла не попадает: эссе на 4 000 символов
 * стоит токенов на каждом шаге и почти не несёт машинно-читаемого смысла.
 */

/** Канал состояния, куда узлы складывают компактные результаты (по id узла). */
export const GRAPH_NODE_OUTPUTS_KEY = 'nodeOutputs';

/** Версия формата выхода: по ней отличаем свой JSON от наследия и битой формы. */
export const GRAPH_NODE_OUTPUT_VERSION = 1;

/** Потолки компактного выхода: один узел — один короткий JSON-объект. */
const SUMMARY_CHARS = 280;
const POINT_CHARS = 160;
const MAX_POINTS = 5;
const MAX_ACTIONS = 4;

/**
 * Результат узла в `state_json`.
 *
 * Полей ровно столько, сколько нужно следующему узлу для решения: что сделано,
 * какие факты важны, какие действия остались. Ни `report`, ни `markdown` здесь
 * нет намеренно — иначе сжатие состояния обходилось бы одной строкой.
 */
export interface CompactNodeOutput {
  /** Версия формата (`GRAPH_NODE_OUTPUT_VERSION`). */
  v: number;
  nodeId: string;
  agent: string | null;
  status: 'ok';
  /** Один смысловой абзац — замена эссе. */
  summary: string;
  /** Ключевые пункты отчёта без Markdown-разметки. */
  points: string[];
  /** Явные следующие действия, если отчёт их называет. */
  actions: string[];
}

interface LegacyNodeOutput {
  status?: unknown;
  report?: unknown;
}

/** Убрать Markdown-разметку: JSON состояния должен содержать факты, а не эссе. */
function plainText(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[>*_#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BULLET_LINE = /^([-*+]|\d+[.)])\s+/;

/** Строки-пункты: из них собираются `points` и `actions`. */
function bulletLines(markdown: string): string[] {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => BULLET_LINE.test(line))
    .map((line) => plainText(line.replace(BULLET_LINE, '')))
    .filter((line) => line.length >= 12);
}

/** Первые предложения до потолка: сводка без обрыва посередине слова. */
function firstSentences(text: string, maxChars: number): string {
  const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text];
  let result = '';
  for (const sentence of sentences) {
    if (result && result.length + sentence.length > maxChars) break;
    result += sentence;
    if (result.length >= maxChars) break;
  }
  return (result || text).trim().slice(0, maxChars).trim();
}

/** Сводка: первый содержательный абзац отчёта, без заголовков и разметки. */
function summarizeReport(markdown: string): string {
  const paragraphs = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => plainText(paragraph))
    .filter((paragraph) => paragraph.length >= 20);
  return firstSentences(paragraphs[0] ?? plainText(markdown), SUMMARY_CHARS);
}

/** Глаголы действия в начале пункта: только они попадают в `actions`. */
const ACTION_PREFIX =
  /^(сделать|добавить|исправить|убрать|проверить|настроить|внедрить|обновить|удалить|заменить|переписать|сократить|уточнить|подготовить|запустить|рекомендую|нужно|следует|next|add|fix|update|check|implement|remove|review)/i;

/**
 * Сжать Markdown-отчёт в компактный JSON.
 *
 * Это детерминированное сжатие, а не второй вызов модели: узел уже заплатил за
 * отчёт, и просить дешёвую модель пересказать его — значит удвоить стоимость
 * шага. Достаточно убрать разметку, оставить лид-абзац, пункты и действия.
 */
export function compactNodeOutput(
  nodeId: string,
  agent: string | null,
  report: string,
): CompactNodeOutput {
  const bullets = bulletLines(report);
  const actionLines = bullets.filter((line) => ACTION_PREFIX.test(line));
  return {
    v: GRAPH_NODE_OUTPUT_VERSION,
    nodeId,
    agent,
    status: 'ok',
    summary: summarizeReport(report),
    points: bullets
      .filter((line) => !ACTION_PREFIX.test(line))
      .slice(0, MAX_POINTS)
      .map((line) => line.slice(0, POINT_CHARS)),
    actions: actionLines.slice(0, MAX_ACTIONS).map((line) => line.slice(0, POINT_CHARS)),
  };
}

/** Проверить форму выхода защитно: битый JSON из БД не должен ломать узел. */
export function isCompactNodeOutput(value: unknown): value is CompactNodeOutput {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.v === GRAPH_NODE_OUTPUT_VERSION &&
    typeof record.nodeId === 'string' &&
    (record.agent === null || typeof record.agent === 'string') &&
    record.status === 'ok' &&
    typeof record.summary === 'string' &&
    Array.isArray(record.points) &&
    record.points.every((point) => typeof point === 'string') &&
    Array.isArray(record.actions) &&
    record.actions.every((action) => typeof action === 'string')
  );
}

/**
 * Прочитать выходы узлов защитно.
 *
 * Прогоны, записанные до сжатия состояния, хранят `{ status, report }` строкой.
 * Такие отчёты сжимаются на чтении: следующий узел не должен получить сырое
 * эссе только потому, что прогон стартовал вчера.
 */
function collectOutputs(state: GraphState): Record<string, CompactNodeOutput> {
  const raw = state[GRAPH_NODE_OUTPUTS_KEY];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};

  const result: Record<string, CompactNodeOutput> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isCompactNodeOutput(value)) {
      result[key] = value;
      continue;
    }
    const legacy = value as LegacyNodeOutput | null;
    if (legacy && typeof legacy.report === 'string' && legacy.report.trim()) {
      result[key] = compactNodeOutput(key, null, legacy.report);
    }
  }
  return result;
}

/**
 * Собрать контекст для узла: стартовый вход и компактные выходы прошлых узлов.
 *
 * Каждый блок — одна строка JSON. Никакого Markdown: только структурированные
 * данные, поэтому следующий узел не может «переписать» чужое эссе в свой промпт.
 * Вход идёт первым и присутствует на каждом шаге — задача пользователя не
 * теряется, даже если узел не первый. Порядок выходов — порядок исполнения.
 */
export function buildNodeContext(state: GraphState): string {
  const blocks: string[] = [];
  const input = getGraphInput(state);
  if (input && Object.keys(input).length > 0) {
    blocks.push(`### Вход\n${JSON.stringify(input)}`);
  }
  for (const [nodeId, output] of Object.entries(collectOutputs(state))) {
    blocks.push(`### Узел «${nodeId}»\n${JSON.stringify(output)}`);
  }
  return blocks.join('\n\n');
}

/** Умолчание инструкции: узел без `task` не должен валить граф. */
const DEFAULT_TASK_INSTRUCTION = 'Проанализируй контекст и выполни свою роль.';

/**
 * Собрать синтетическую задачу для `runAgentReport`.
 *
 * Шаг графа — не запись в `tasks`: задача живёт в БД и имеет расписание. Здесь
 * нужна разовая задача с инструкцией, чтобы executive-промпт увидел и название,
 * и `config.instruction` (тот же приём, что `buildPlanTask` в оркестраторе).
 */
function buildNodeTask(agent: Agent, node: GraphNode): Task {
  const now = new Date().toISOString();
  const instruction =
    node.task && node.task.trim().length >= 3 ? node.task.trim() : DEFAULT_TASK_INSTRUCTION;
  return {
    id: `graph-${node.id}-${agent.id}`,
    name: instruction.slice(0, 120),
    agentId: agent.id,
    agentName: agent.name,
    agentSlug: agent.slug,
    type: 'manual',
    schedule: 'manual',
    enabled: true,
    config: { instruction },
    lastRunId: null,
    nextRunAt: null,
    createdBy: 'graph',
    createdAt: now,
    updatedAt: now,
  };
}

/** Подмена зависимостей: тест не должен ходить в сеть и в живой каталог. */
export interface AgentNodeDeps {
  listAgents?: () => Promise<Agent[]>;
  runReport?: (
    agent: Agent,
    task: Task,
    options: { context: string; traceId?: string },
  ) => Promise<{ text: string }>;
}

/** Боевой путь: реальный `runAgentReport` с контекстом предыдущих узлов. */
async function defaultRunReport(
  agent: Agent,
  task: Task,
  options: { context: string; traceId?: string },
): Promise<{ text: string }> {
  const report = await runAgentReport(agent, task, {
    context: options.context,
    ...(options.traceId ? { traceId: options.traceId } : {}),
  });
  return { text: report.text };
}

/**
 * Собрать `NodeRunner` для агентских узлов.
 *
 * Ошибка резолва агента и сбой самого отчёта возвращаются как `status: 'error'`
 * (движок решит, повторять ли узел). В `state_json` пишется только компактный
 * JSON; сырой отчёт уходит в `report` — движок сохранит его в историю прогона,
 * но следующий узел его не увидит.
 */
export function createAgentNodeRunner(deps: AgentNodeDeps = {}): NodeRunner {
  return async (node, state): Promise<NodeExecution> => {
    if (node.kind !== 'agent') {
      return { status: 'error', patch: {}, error: `Узел «${node.id}» не является агентом` };
    }
    if (!node.agent) {
      return { status: 'error', patch: {}, error: `У узла «${node.id}» не задан agent` };
    }

    let agents: Agent[];
    try {
      agents = await (deps.listAgents ?? store.listAgents)();
    } catch (error) {
      return executionFromError(error);
    }

    const agent = agents.find(
      (candidate) => candidate.slug === node.agent || candidate.id === node.agent,
    );
    if (!agent) {
      return { status: 'error', patch: {}, error: `Агент «${node.agent}» не найден в каталоге` };
    }

    const context = buildNodeContext(state);
    const task = buildNodeTask(agent, node);

    try {
      const result = await (deps.runReport ?? defaultRunReport)(agent, task, { context });
      const text = (result.text ?? '').trim();
      if (!text) {
        return {
          status: 'error',
          patch: {},
          error: 'Модель вернула пустой ответ',
          errorKind: 'bad_response',
        };
      }

      const outputs = collectOutputs(state);
      outputs[node.id] = compactNodeOutput(node.id, node.agent, text);
      return {
        status: 'ok',
        patch: { [GRAPH_NODE_OUTPUTS_KEY]: outputs },
        report: text,
      };
    } catch (error) {
      return executionFromError(error);
    }
  };
}

/** Готовый исполнитель для продакшена: `runAgentReport` + каталог из стора. */
export const runAgentNode = createAgentNodeRunner();
