import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  GRAPH_ERROR_STATUS,
  GraphEngineError,
  beginGraphRun,
  continueGraphRun,
} from '@/lib/agents/graph/engine';
import { runAgentNode } from '@/lib/agents/graph/nodes';

/**
 * POST /api/admin/graph/runs — запустить прогон графа.
 *
 * Создаёт прогон и сразу отвечает `{ runId }`; исполнение идёт фоном с реальным
 * `runAgentNode` (агенты + передача контекста). Клиент опрашивает
 * `GET /api/admin/graph/runs/[id]`. Если граф доходит до HITL — прогон замирает
 * в `interrupted`, и решение отправляется в `/approve`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const schema = z.object({
  graphId: z.string().uuid('Некорректный id графа'),
  input: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте запрос' },
      { status: 400 },
    );
  }

  try {
    const run = await beginGraphRun(parsed.data.graphId, parsed.data.input ?? {});

    await logAdminAction({
      actor,
      action: 'graph.run_started',
      entityType: 'graph_run',
      entityId: run.id,
      details: { graphId: parsed.data.graphId },
    });

    // Фон: роут отвечает сразу, клиент опрашивает статус.
    void continueGraphRun(run.id, { runNode: runAgentNode }).catch((error: unknown) => {
      console.error(
        '[api/admin/graph/runs] background execution:',
        error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
      );
    });

    return NextResponse.json({ ok: true, runId: run.id, status: 'queued' });
  } catch (error) {
    if (error instanceof GraphEngineError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: GRAPH_ERROR_STATUS[error.code] },
      );
    }
    const message = error instanceof Error ? error.message : 'Не удалось запустить граф';
    console.error('[api/admin/graph/runs] start failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Запуск не удался: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
