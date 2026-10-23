import rawLog from '@/data/robots-log.json';

/**
 * Данные пульта /robots: дерево агентов и лента их действий.
 *
 * Источник — data/robots-log.json, чтобы страница оставалась статической (её
 * публикует GitHub Pages, где серверной части нет). Пока это моковые записи:
 * когда появится настоящий трекер, форма JSON не изменится, поменяется только
 * способ его получения.
 */

export type LogStatus = 'ok' | 'error';

export interface RobotAgent {
  id: string;
  name: string;
  role: string;
  /** id начальника; null только у корня дерева. */
  parent: string | null;
}

export interface RobotLogEntry {
  /** Подпись времени «ЧЧ:ММ» — страница печатает её как есть, без парсинга TZ. */
  time: string;
  agent: string;
  action: string;
  status: LogStatus;
}

interface RobotsLogFile {
  agents: RobotAgent[];
  logs: RobotLogEntry[];
}

/**
 * Приведение JSON к безопасным типам. Файл правят руками, поэтому проверяем
 * то, что ломает вёрстку: неизвестный агент в логе, второй корень дерева,
 * отсутствующий родитель. Битые записи отбрасываем — пустой узел выглядел бы
 * хуже, чем узел без истории.
 */
function normalize(file: RobotsLogFile): { agents: RobotAgent[]; logs: RobotLogEntry[] } {
  const agents = file.agents.map((agent) => ({
    ...agent,
    parent: agent.parent ?? null,
  }));

  const knownIds = new Set(agents.map((agent) => agent.id));
  const logs = file.logs.filter((entry) => knownIds.has(entry.agent));

  return { agents, logs };
}

const normalized = normalize(rawLog as RobotsLogFile);

export const AGENTS: RobotAgent[] = normalized.agents;

/** Корень дерева: агент без родителя. Если его нет — первый в файле. */
export const ROOT_AGENT: RobotAgent = AGENTS.find((agent) => agent.parent === null) ?? AGENTS[0];

/** Дети узла в порядке объявления в JSON — он же порядок карточек слева направо. */
export function childrenOf(agentId: string): RobotAgent[] {
  return AGENTS.filter((agent) => agent.parent === agentId);
}

export const AGENT_BY_ID = new Map(AGENTS.map((agent) => [agent.id, agent]));

/**
 * Лента идёт сверху вниз от свежего к старому, а в JSON записи лежат в
 * хронологическом порядке: сортируем по подписи времени (для «ЧЧ:ММ»
 * сравнение строк совпадает с хронологией). Сортировка не мутирует импорт.
 */
export const LOGS: RobotLogEntry[] = [...normalized.logs].sort((a, b) => b.time.localeCompare(a.time));

/** Сводка для шапки: сколько всего агентов, действий и сбоев. */
export const LOG_STATS = {
  agents: AGENTS.length,
  actions: LOGS.length,
  errors: LOGS.filter((entry) => entry.status === 'error').length,
};

/** Сколько действий у конкретного агента — подпись в карточке дерева. */
export function actionCount(agentId: string): number {
  return LOGS.filter((entry) => entry.agent === agentId).length;
}

/** Сколько сбоев у конкретного агента — красная метка в карточке дерева. */
export function errorCount(agentId: string): number {
  return LOGS.filter((entry) => entry.agent === agentId && entry.status === 'error').length;
}
