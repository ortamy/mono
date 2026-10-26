import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';
import type { AgentSummary } from '@/lib/agents/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/agents — агенты со счётчиками и последними запусками. */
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

    const summaries: AgentSummary[] = agents.map((agent) => {
      const agentTasks = tasks.filter((task) => task.agentId === agent.id);
      const agentRuns = runs.filter((run) => run.agentId === agent.id);
      return {
        ...agent,
        status: agentRuns.some((run) => run.status === 'running') ? 'running' : 'idle',
        tasksCount: agentTasks.length,
        runsCount: agentRuns.length,
        successCount: agentRuns.filter((run) => run.status === 'success').length,
        lastRunAt: agentRuns[0]?.startedAt ?? null,
        recentRuns: agentRuns.slice(0, 5),
      };
    });

    return NextResponse.json({ ok: true, agents: summaries });
  } catch (error) {
    console.warn('[admin/agents] read failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать агентов' }, { status: 500 });
  }
}
