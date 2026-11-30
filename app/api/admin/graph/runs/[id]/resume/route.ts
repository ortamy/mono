import { NextResponse, type NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { continueGraphRun } from '@/lib/agents/graph/engine';
import { runAgentNode } from '@/lib/agents/graph/nodes';
import { getGraphRun } from '@/lib/agents/graph/store';

/**
 * POST /api/admin/graph/runs/[id]/resume — продолжить прогон без решения HITL.
 *
 * Нужен для восстановления: прогон остался в `running`/`queued` (рестарт
 * процесса, оборванный запрос) — роут поднимает цикл с `currentNodeId`.
 * Прерванный на HITL граф сюда не идёт: он ждёт решения человека и
 * обрабатывается `/approve`. Терминальные прогоны не переигрываются.
 *
 * Исполнение — фоном, как у `/approve`: ответ сразу, клиент опрашивает
 * `GET /api/admin/graph/runs/[id]`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const run = await getGraphRun(id);
    if (!run) {
      return NextResponse.json({ ok: false, error: 'Прогон графа не найден' }, { status: 404 });
    }

    if (run.status === 'interrupted' || run.status === 'waiting_approval') {
      return NextResponse.json(
        { ok: false, error: 'Граф ждёт решения человека — используйте /approve' },
        { status: 409 },
      );
    }

    if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') {
      return NextResponse.json({ ok: true, runId: run.id, status: run.status });
    }

    await logAdminAction({
      actor,
      action: 'graph.resumed',
      entityType: 'graph_run',
      entityId: run.id,
      details: { fromStatus: run.status, currentNodeId: run.currentNodeId },
    });

    // Восстановление без runner падало бы в `no_runner` на первом агенте.
    void continueGraphRun(run.id, { runNode: runAgentNode }).catch((error: unknown) => {
      console.error(
        '[api/admin/graph/runs/:id/resume] background execution:',
        error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
      );
    });

    return NextResponse.json({ ok: true, runId: run.id, status: 'running' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось продолжить прогон';
    console.error('[api/admin/graph/runs/:id/resume]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Продолжение не удалось: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
