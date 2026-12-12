import * as store from '@/lib/agents/store';
import { classifyLlmFailure } from '@/lib/llm/failures';

/**
 * Простой агентов: «сколько часов агент не выдаёт результат».
 *
 * Зачем отдельный модуль: Watchdog знал только про молчание Hunter (и только
 * когда у него есть проспекты). Агент мог падать сутками — просроченных задач
 * нет, упавшие прогоны просто считаются «ошибками» без привязки ко времени,
 * и никто не замечал, что успеха не было вовсе.
 *
 * `agent_runs` не хранит `started_at` (запись терминальная), поэтому метрика
 * считается от `createdAt` успешных прогонов: это честное «время с последнего
 * результата», а не выдуманная длительность. Кандидаты — агенты с включённой
 * задачей или хотя бы одним прогоном в истории: иначе алерт вечно висел бы на
 * ручных ролях, которые никто и не собирался запускать. Агент, который раньше
 * работал и перестал, остаётся в отчёте помеченным `stale`, а не исчезает.
 */

function envHours(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Порог предупреждения: шесть часов без результата уже видно в течение дня. */
export const WATCHDOG_AGENT_DOWNTIME_WARN_HOURS = envHours(
  'WATCHDOG_AGENT_DOWNTIME_WARN_HOURS',
  6,
);
/** Порог критики: сутки без результата — машина стоит. */
export const WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS = envHours(
  'WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS',
  24,
);
/** Сколько прогонов читаем и за сколько дней считаем агента активным. */
export const WATCHDOG_DOWNTIME_WINDOW_DAYS = envHours('WATCHDOG_DOWNTIME_WINDOW_DAYS', 7);
/**
 * Насколько «недавно» агент должен был работать, чтобы его молчание считалось
 * сигналом.
 *
 * Без этого ограничения в отчёт попадают все роли, которые запускали когда-то:
 * на этом проекте это 43 агента из 55, и строка «43 агента не запускались»
 * превращает дайджест в шум, из которого не видно трёх реально сломавшихся.
 * Порог отвечает на вопрос «агент был в работе в этом месяце?».
 */
export const WATCHDOG_STALE_RECENT_DAYS = envHours('WATCHDOG_STALE_RECENT_DAYS', 30);
const RUN_READ_LIMIT = 200;

export type AgentDowntimeState = 'ok' | 'warn' | 'red';

export interface AgentDowntimeFacts {
  slug: string;
  name: string;
  /** Время последнего успешного прогона; null — успехов не было. */
  lastSuccessAt: string | null;
  /** Провалов после последнего успеха (или всего, если успеха не было). */
  failedSinceSuccess: number;
  /** Текст последней ошибки: нужен для подсказки в алерте. */
  lastError: string | null;
  /**
   * Агент был в работе, но за окно не запускался вовсе.
   *
   * Отдельный флаг, потому что это не «сломанное исполнение», а незакрытое
   * расписание: такой агент не должен давать красный инцидент каждые 4 часа,
   * но и исчезать из отчёта он не имеет права (иначе мёртвый месяц агент
   * выглядит как здоровый).
   */
  stale?: boolean;
}

export interface AgentDowntimeEntry extends AgentDowntimeFacts {
  state: AgentDowntimeState;
  hoursSinceSuccess: number | null;
  /** Класс отказа по тексту ошибки: баланс, лимит, ключ, недоступность. */
  lastKind: string | null;
}

export interface DowntimeThresholds {
  warnHours: number;
  criticalHours: number;
}

function parseIso(iso: string | null): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Правило простоя. Чистая функция: тест не читает ни базы, ни сети.
 *
 * Три подряд провала — красный даже раньше 24 часов: это не «опоздание»,
 * а «агент не может выполнить работу». `null` без провалов не алертит:
 * агент просто ещё не запускался, и это чужая ответственность (расписание).
 */
export function deriveAgentDowntime(
  facts: readonly AgentDowntimeFacts[],
  now: Date,
  thresholds: DowntimeThresholds = {
    warnHours: WATCHDOG_AGENT_DOWNTIME_WARN_HOURS,
    criticalHours: WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS,
  },
): AgentDowntimeEntry[] {
  const nowMs = now.getTime();
  return facts
    .map((entry) => {
      const lastMs = parseIso(entry.lastSuccessAt);
      const hoursSinceSuccess =
        lastMs === null ? null : Math.max(0, Math.round(((nowMs - lastMs) / 3_600_000) * 10) / 10);

      let state: AgentDowntimeState = 'ok';
      if (entry.stale) {
        /**
         * «Не запускался» — это настройка, а не падение: warn без инцидента.
         * Красный здесь означал бы, что один забытый агент держит канал в
         * тревоге месяцами, и настоящая авария теряется в шуме.
         */
        state = 'warn';
      } else if (hoursSinceSuccess === null) {
        if (entry.failedSinceSuccess >= 3) state = 'red';
        else if (entry.failedSinceSuccess > 0) state = 'warn';
      } else if (hoursSinceSuccess >= thresholds.criticalHours) {
        state = 'red';
      } else if (hoursSinceSuccess >= thresholds.warnHours) {
        state = 'warn';
      }
      if (!entry.stale && entry.failedSinceSuccess >= 3) state = 'red';

      return {
        ...entry,
        state,
        hoursSinceSuccess,
        lastKind: entry.lastError ? classifyLlmFailure(entry.lastError).kind : null,
      };
    })
    .sort((left, right) => {
      const rank = { red: 3, warn: 2, ok: 1 } as const;
      if (rank[left.state] !== rank[right.state]) return rank[right.state] - rank[left.state];
      return (right.hoursSinceSuccess ?? 0) - (left.hoursSinceSuccess ?? 0);
    });
}

/**
 * Собрать простой по всем активным агентам.
 *
 * Никогда не бросает: недоступный источник — предупреждение, остальные агенты
 * всё равно попадут в отчёт.
 */
export async function loadAgentDowntime(now = new Date()): Promise<{
  entries: AgentDowntimeEntry[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const nowMs = now.getTime();
  const windowMs = WATCHDOG_DOWNTIME_WINDOW_DAYS * 24 * 3_600_000;

  let agents: Awaited<ReturnType<typeof store.listAgents>> = [];
  try {
    agents = await store.listAgents();
  } catch (error) {
    warnings.push(
      `агенты не прочитаны: ${error instanceof Error ? error.message.slice(0, 120) : 'ошибка'}`,
    );
  }

  let runs: Awaited<ReturnType<typeof store.listAgentRunHeaders>> = [];
  try {
    runs = await store.listAgentRunHeaders(RUN_READ_LIMIT);
  } catch (error) {
    warnings.push(
      `прогоны агентов не прочитаны: ${error instanceof Error ? error.message.slice(0, 120) : 'ошибка'}`,
    );
  }

  /** Агенты с включённой задачей: расписание — это обещание результата. */
  const scheduledAgentIds = new Set<string>();
  try {
    const tasks = await store.listTasks();
    for (const task of tasks) {
      if (task.enabled && task.schedule !== 'manual') scheduledAgentIds.add(task.agentId);
    }
  } catch (error) {
    warnings.push(
      `задачи не прочитаны: ${error instanceof Error ? error.message.slice(0, 120) : 'ошибка'}`,
    );
  }

  const facts: AgentDowntimeFacts[] = [];
  for (const agent of agents) {
    const agentRuns = runs
      .filter((run) => run.agentId === agent.id)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const recentRuns = agentRuns.filter((run) => {
      const at = parseIso(run.createdAt);
      return at !== null && nowMs - at <= windowMs;
    });

    const active = scheduledAgentIds.has(agent.id) || agentRuns.length > 0;
    // Без задачи и без прогонов вообще агент не «простаивает» — он не в работе.
    if (!active) continue;
    /**
     * Был в работе, но за окно не запускался: это не «не смог», это «не
     * запускали». Раньше такая запись молча выпадала из отчёта — и через
     * WATCHDOG_DOWNTIME_WINDOW_DAYS дней мёртвый агент исчезал из проверки
     * целиком, а его инцидент закрывался как «восстановлено».
     *
     * Показываем только тех, кто работал в последние
     * WATCHDOG_STALE_RECENT_DAYS: «не запускался 7 дн» у роли, которая
     * последний раз запускалась в октябре, — это не сигнал, а описание демо-стенда.
     *
     * История ограничена RUN_READ_LIMIT последними прогонами: если агент
     * настолько забыт, что его прогоны не попали в это окно, он остаётся
     * невидимым — это ограничение чтения, а не вывод «всё хорошо».
     */
    if (recentRuns.length === 0) {
      if (agentRuns.length === 0) continue;
      const lastRunMs = parseIso(agentRuns[0]?.createdAt ?? null);
      const recentlyActive =
        lastRunMs !== null && nowMs - lastRunMs <= WATCHDOG_STALE_RECENT_DAYS * 24 * 3_600_000;
      if (!recentlyActive) continue;
      const lastSuccessEver = agentRuns.find((run) => run.status === 'success') ?? null;
      facts.push({
        slug: agent.slug,
        name: agent.name,
        lastSuccessAt: lastSuccessEver?.createdAt ?? null,
        failedSinceSuccess: 0,
        lastError: null,
        stale: true,
      });
      continue;
    }

    const lastSuccess = recentRuns.find((run) => run.status === 'success') ?? null;
    const lastSuccessMs = lastSuccess ? parseIso(lastSuccess.createdAt) : null;
    const failures = recentRuns.filter((run) => run.status === 'failed' || run.status === 'timeout');
    const failedSinceSuccess =
      lastSuccessMs === null
        ? failures.length
        : failures.filter((run) => {
            const at = parseIso(run.createdAt);
            return at !== null && at > lastSuccessMs;
          }).length;

    facts.push({
      slug: agent.slug,
      name: agent.name,
      lastSuccessAt: lastSuccess?.createdAt ?? null,
      failedSinceSuccess,
      lastError: failures[0]?.error ?? null,
    });
  }

  return {
    entries: deriveAgentDowntime(facts, now),
    warnings: Array.from(new Set(warnings)).slice(0, 3),
  };
}
