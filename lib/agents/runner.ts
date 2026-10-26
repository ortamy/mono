import { logAdminAction } from '@/lib/admin/audit';
import { HANDLERS } from './handlers';
import { computeNextRunAt } from './schedule';
import * as store from './store';
import type { Task, TaskRun } from './types';

/**
 * Исполнитель задач.
 *
 * Сценарий: проверить задачу → занять её (нет другого running) → выполнить
 * обработчик с таймаутом → записать run и пересчитать следующее окно.
 *
 * Гонка между двумя одновременными запусками закрыта проверкой running-run
 * перед созданием нового. Для одного администратора этого достаточно; при
 * нескольких воркерах понадобится атомарный UPDATE ... WHERE status <> 'running'.
 */

const RUN_TIMEOUT_MS = 90_000;
const MAX_RESULT_CHARS = 200_000;

export type RunErrorCode = 'not_found' | 'already_running' | 'no_handler' | 'timeout';

export class TaskRunError extends Error {
  constructor(
    public readonly code: RunErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TaskRunError';
  }
}

class TimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`Задача не уложилась в ${ms} мс`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

function nextRunFor(task: Task): string | null {
  return computeNextRunAt(task.schedule, new Date());
}

export async function runTask(
  taskId: string,
  triggeredBy: 'manual' | 'schedule',
  actor = 'admin',
): Promise<TaskRun> {
  const task = await store.getTask(taskId);
  if (!task) throw new TaskRunError('not_found', 'Задача не найдена');

  const handler = HANDLERS[task.type];
  if (!handler) throw new TaskRunError('no_handler', `Нет обработчика для типа "${task.type}"`);

  const running = await store.findRunningRun(task.id);
  if (running) throw new TaskRunError('already_running', 'Задача уже выполняется');

  const run = await store.createRun({
    taskId: task.id,
    agentId: task.agentId,
    triggeredBy,
  });

  try {
    const result = await withTimeout(handler(task), RUN_TIMEOUT_MS);
    const finished = await store.finishRun(
      run.id,
      'success',
      result.summary,
      result.markdown.slice(0, MAX_RESULT_CHARS),
      null,
    );
    await store.updateTask(task.id, {
      lastRunId: run.id,
      nextRunAt: nextRunFor(task),
    });
    await logAdminAction({
      actor,
      action: 'task.run',
      entityType: 'task',
      entityId: task.id,
      details: { runId: run.id, type: task.type, trigger: triggeredBy },
    });
    return finished ?? run;
  } catch (error) {
    const timedOut = error instanceof TimeoutError;
    const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
    const finished = await store.finishRun(
      run.id,
      timedOut ? 'timeout' : 'failed',
      timedOut ? 'Таймаут выполнения' : 'Ошибка выполнения',
      '',
      message.slice(0, 4000),
    );
    await store.updateTask(task.id, {
      lastRunId: run.id,
      nextRunAt: nextRunFor(task),
    });
    await logAdminAction({
      actor,
      action: 'task.run_failed',
      entityType: 'task',
      entityId: task.id,
      details: { runId: run.id, error: message, trigger: triggeredBy },
    });
    return finished ?? run;
  }
}

export interface DueRunResult {
  taskId: string;
  taskName: string;
  status: TaskRun['status'];
  summary: string;
  error?: string;
}

/** Планировщик: запускает все задачи, у которых next_run_at уже наступил. */
export async function runDueTasks(now = new Date()): Promise<DueRunResult[]> {
  const due = await store.listDueTasks(now);
  const results: DueRunResult[] = [];

  for (const task of due) {
    try {
      const run = await runTask(task.id, 'schedule', 'scheduler');
      results.push({
        taskId: task.id,
        taskName: task.name,
        status: run.status,
        summary: run.summary,
        error: run.error ?? undefined,
      });
    } catch (error) {
      results.push({
        taskId: task.id,
        taskName: task.name,
        status: 'failed',
        summary: 'Запуск не состоялся',
        error: error instanceof Error ? error.message : 'Неизвестная ошибка',
      });
    }
  }

  return results;
}
