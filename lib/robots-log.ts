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

// --- Дашборд -----------------------------------------------------------------

/** Час из подписи «ЧЧ:ММ»; NaN, если запись пришла битой. */
function hourOf(entry: RobotLogEntry): number {
  return Number(entry.time.slice(0, 2));
}

/**
 * Часы, которые вообще встречаются в данных. Ось графика строится по ним, а не
 * по отфильтрованному срезу: иначе при включении фильтра столбики прыгали бы
 * по ширине, хотя масштаб времени не менялся.
 */
export const ACTIVITY_HOURS: number[] = (() => {
  const hours = LOGS.map(hourOf).filter((hour) => Number.isFinite(hour));
  if (hours.length === 0) return [];

  const from = Math.min(...hours);
  const to = Math.max(...hours);
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
})();

export interface HourBucket {
  /** Час начала интервала: 10 — это 10:00–11:00. */
  hour: number;
  /** Подпись оси: «10:00». */
  label: string;
  count: number;
}

/**
 * Раскладка действий по часам для спарклайна над лентой.
 *
 * Диапазон — от минимального до максимального часа среди файла и переданных
 * записей: мок-запуск ставит время «сейчас» (например, 22:03), и без его часов
 * столбик просто не появился бы на графике. Часы идут подряд, включая пустые:
 * разрыв должен быть виден как нулевой столбик, а не как «11:00, 22:00» через
 * запятую — иначе десять часов простоя выглядят как соседние минуты.
 */
export function activityByHour(entries: RobotLogEntry[]): HourBucket[] {
  const counts = new Map<number, number>();

  for (const entry of entries) {
    const hour = hourOf(entry);
    if (!Number.isFinite(hour)) continue;
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
  }

  const known = [...ACTIVITY_HOURS, ...Array.from(counts.keys())];
  if (known.length === 0) return [];

  const from = Math.min(...known);
  const to = Math.max(...known);

  return Array.from({ length: to - from + 1 }, (_, index) => {
    const hour = from + index;
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      count: counts.get(hour) ?? 0,
    };
  });
}

/**
 * Сколько ручной работы заменяет одно действие агента. Число условное (15
 * минут), но оно одно на весь дашборд: карточка экономии и тест считают от
 * него, а не от «магической» константы в разметке.
 */
export const HOURS_PER_ACTION = 0.25;

/** Экономия времени в часах: каждое действие ленты — четверть часа. */
export function savedHours(actions: number): number {
  return actions * HOURS_PER_ACTION;
}

/**
 * Часы в подписи карточки: «3,75 ч». Русская запятая и без хвостовых нулей,
 * чтобы 4 часа не печатались как «4,00 ч».
 */
export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  const text = rounded.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  return `${text} ч`;
}
