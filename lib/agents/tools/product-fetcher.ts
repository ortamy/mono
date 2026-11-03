/**
 * «Зрение» продакт-менеджера: сигналы платформы агентов.
 *
 * Отдельной таблицы «фидбэк на продукт» в проекте нет, поэтому сигналы берутся
 * из того, что уже пишется: `agent_runs` (оценки отчётов и упавшие прогоны) и
 * `agent_lessons` (уроки из отклонённых отчётов). Это не исследование
 * пользователей — так роль и должна сказать в отчёте, а не выдавать домыслы за
 * интервью.
 */

import { listAgentLessons, listAgentRuns, listAgents } from '@/lib/agents/store';
import type { AgentLesson, AgentRun } from '@/lib/agents/types';

const MAX_RUNS = 100;
const MAX_ROWS = 8;

function oneLine(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').replace(/\|/g, '/').trim().slice(0, max);
}

function dateOf(iso: string): string {
  return iso.slice(0, 10);
}

export async function fetchProductManagerData(): Promise<string> {
  try {
    const [runs, agents] = await Promise.all([listAgentRuns({ limit: MAX_RUNS }), listAgents()]);
    const nameById = new Map(agents.map((agent) => [agent.id, agent.name]));
    const nameOf = (run: AgentRun): string => oneLine(nameById.get(run.agentId) ?? run.agentId, 60);

    const negative = runs.filter((run) => run.feedbackRating === -1);
    const failed = runs.filter((run) => run.status === 'failed' || run.status === 'timeout');
    const valuable = runs.filter((run) => run.valueGenerated);

    const header = [
      `Отчётов в выборке: ${runs.length} (последние ${MAX_RUNS}).`,
      `С ценностью: ${valuable.length}. Негативных оценок: ${negative.length}. Упавших/таймаутов: ${failed.length}.`,
    ].join('\n');

    if (runs.length === 0) {
      return `${header}\n\nОтчётов ещё нет: платформа не накопила сигналов. Собирать бэклог из воздуха нельзя.`;
    }

    const feedbackRows = negative.slice(0, MAX_ROWS).map(
      (run) =>
        `| ${nameOf(run)} | ${dateOf(run.createdAt)} | -1 | ${oneLine(run.feedbackText ?? '(без комментария)', 240)} |`,
    );
    const failedRows = failed.slice(0, MAX_ROWS).map(
      (run) =>
        `| ${nameOf(run)} | ${dateOf(run.createdAt)} | ${run.status} | ${oneLine(run.error ?? '(без текста ошибки)', 200)} |`,
    );

    const lessonRows: string[] = [];
    for (const agent of agents.slice(0, 24)) {
      const lessons: AgentLesson[] = await listAgentLessons(agent.id, 3);
      for (const lesson of lessons) {
        lessonRows.push(
          `| ${oneLine(agent.name, 60)} | ${dateOf(lesson.createdAt)} | ${oneLine(lesson.lesson, 240)} |`,
        );
        if (lessonRows.length >= MAX_ROWS) break;
      }
      if (lessonRows.length >= MAX_ROWS) break;
    }

    return [
      header,
      '',
      '## Негативный фидбэк',
      feedbackRows.length > 0
        ? ['| Агент | Дата | Оценка | Комментарий |', '|---|---|---|---|', ...feedbackRows].join('\n')
        : 'Негативных оценок нет.',
      '',
      '## Упавшие прогоны',
      failedRows.length > 0
        ? ['| Агент | Дата | Статус | Ошибка |', '|---|---|---|---|', ...failedRows].join('\n')
        : 'Упавших прогонов нет.',
      '',
      '## Уроки агентов',
      lessonRows.length > 0
        ? ['| Агент | Дата | Урок |', '|---|---|---|', ...lessonRows].join('\n')
        : 'Уроков нет.',
      '',
      'Ограничение: это внутренние сигналы платформы, а не интервью с клиентами. Число клиентов и их сегменты в данных отсутствуют.',
    ].join('\n');
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[agents/product-manager] platform signals read failed:', message);
    return `Сигналы платформы недоступны: ${message}. Не выдумывай бэклог — проверь хранилище и повтори запуск.`;
  }
}
