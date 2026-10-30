import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';
import type { AgentRun, AgentSummary } from '@/lib/agents/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Позже из двух дат: «последний запуск» общий для задач и отчётов агента. */
function latest(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return left > right ? left : right;
}

/** GET /api/admin/agents — агенты, ценность и последние запуски. */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const [agents, tasks, runs] = await Promise.all([
      store.listAgents(),
      store.listTasks(),
      store.listRuns({ limit: 200 }),
    ]);

    // До миграции 026 таблицы agent_runs нет. Карточки должны открываться и в
    // этом случае: ценность честно покажет 0, а не 500 на всю вкладку.
    let reports: AgentRun[] = [];
    try {
      reports = await store.listAgentRuns({ limit: 500 });
    } catch (error) {
      console.warn(
        '[admin/agents] agent runs read failed:',
        error instanceof Error ? error.message : error,
      );
    }

    const summaries: AgentSummary[] = agents.map((agent) => {
      const agentTasks = tasks.filter((task) => task.agentId === agent.id);
      const taskRuns = runs.filter((run) => run.agentId === agent.id);
      const agentReports = reports.filter((run) => run.agentId === agent.id);
      return {
        ...agent,
        status: taskRuns.some((run) => run.status === 'running') ? 'running' : 'idle',
        tasksCount: agentTasks.length,
        runsCount: taskRuns.length,
        successCount: taskRuns.filter((run) => run.status === 'success').length,
        lastRunAt: latest(taskRuns[0]?.startedAt ?? null, agentReports[0]?.createdAt ?? null),
        recentRuns: taskRuns.slice(0, 5),
        valueCount: agentReports.filter((run) => run.status === 'success' && run.valueGenerated)
          .length,
      };
    });

    return NextResponse.json({ ok: true, agents: summaries });
  } catch (error) {
    console.warn('[admin/agents] read failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать агентов' }, { status: 500 });
  }
}
