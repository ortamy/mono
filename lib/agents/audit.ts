import { listAgentRuns, listAgents } from './store';
import type { AgentRun } from './types';

/**
 * Журнал аудита агентов: плоская проекция `agent_runs` + `agents`.
 *
 * Отдельный модуль, а не роут: запись нужна и серверному GET /api/admin/agents/audit,
 * и потенциально серверным отчётам/тестам. Клиентский слой знает только тип
 * `AgentAuditEntry` (через `import type`) — сам файл тянет node:fs и Supabase,
 * в браузерный бандл он попасть не должен.
 */

export type AgentAuditAction =
  | 'generated_report'
  | 'completed_run'
  | 'failed_run'
  | 'timed_out'
  | 'running';

export interface AgentAuditEntry {
  id: string;
  agentName: string;
  agentSlug: string;
  action: AgentAuditAction;
  status: AgentRun['status'];
  createdAt: string;
  error: string | null;
}

/** Границы `limit`: больше 200 строк админке не нужно, 1 — защита от пустого списка. */
const MIN_LIMIT = 1;
const MAX_LIMIT = 200;

/** Действие выводим из статуса: отдельной колонки `action` в `agent_runs` нет. */
function actionFor(run: AgentRun): AgentAuditAction {
  if (run.status === 'success') {
    return run.valueGenerated ? 'generated_report' : 'completed_run';
  }
  if (run.status === 'failed') return 'failed_run';
  if (run.status === 'timeout') return 'timed_out';
  return 'running';
}

/**
 * Последние записи журнала, новые сверху.
 *
 * Агентов читаем параллельно с прогонами и маппим по id: join в Supabase не
 * гарантирован (старые строки без FK), а два независимых запроса дешевле, чем
 * ещё один поход в базу за именами.
 */
export async function listAgentAuditLog(limit = 50): Promise<AgentAuditEntry[]> {
  // Отличаем «ноль» от «мусора»: 0 — валидное число, которое обязано стать 1,
  // а NaN — повод взять дефолт. `Math.trunc(limit) || 50` склеивал эти случаи
  // и молча отдавал 50 строк вместо одной.
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : 50;
  const safeLimit = Math.min(Math.max(normalized, MIN_LIMIT), MAX_LIMIT);

  const [agents, runs] = await Promise.all([
    listAgents(),
    listAgentRuns({ limit: safeLimit }),
  ]);

  const agentById = new Map(agents.map((agent) => [agent.id, agent]));

  // Сортировку стор уже делает, но полагаться на это в UI-контракте не стоит:
  // файловый fallback и Supabase — разные кодовые пути.
  return [...runs]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit)
    .map((run) => {
      const agent = agentById.get(run.agentId);
      return {
        id: run.id,
        // Агента могли удалить после запуска. Полный id честнее прочерка: по нему
        // ещё можно найти запись в базе и восстановить, чей это был прогон.
        agentName: agent?.name ?? run.agentId,
        agentSlug: agent?.slug ?? '—',
        action: actionFor(run),
        status: run.status,
        createdAt: run.createdAt,
        error: run.error,
      };
    });
}
