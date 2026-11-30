import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  GRAPH_ERROR_STATUS,
  GraphEngineError,
  continueGraphRun,
  resolveGraphInterrupt,
} from '@/lib/agents/graph/engine';
import { runAgentNode } from '@/lib/agents/graph/nodes';

/**
 * POST /api/admin/graph/runs/[id]/approve — HITL: записать решение и продолжить.
 *
 * Граф, дошедший до узла `kind: "hitl"`, стоит в `interrupted` с
 * `pendingInterrupt`. Этот роут применяет решение человека (`state[nodeId] =
 * decision`), вычисляет переход по рёбрам HITL-узла и запускает исполнение
 * фоном — так HTTP-ответ возвращается сразу, а тяжёлые узлы идут дальше.
 * Клиент опрашивает `GET /api/admin/graph/runs/[id]`.
 *
 * `decision` — одно из `pendingInterrupt.options` (по умолчанию approve/reject).
 * Невалидное решение — 400, чужой статус — 409; двойной approve не применится
 * дважды (оптимистичная блокировка по `expectedStatus: 'interrupted'`).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  decision: z.string().trim().min(1, 'Укажите решение').max(100, 'Решение слишком длинное'),
});

export async function POST(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте решение' },
      { status: 400 },
    );
  }

  try {
    const run = await resolveGraphInterrupt(id, parsed.data.decision);

    await logAdminAction({
      actor,
      action: 'graph.approved',
      entityType: 'graph_run',
      entityId: run.id,
      details: {
        decision: parsed.data.decision,
        status: run.status,
        currentNodeId: run.currentNodeId,
      },
    });

    // Исполнение — фоном: роут отвечает до первого тяжёлого узла. Ошибка
    // фонового цикла не должна ронять HTTP-ответ, но должна быть в логе.
    if (run.status === 'running') {
      // Без runner движок бросает `no_runner` на первом агентском узле, и
      // прогон навсегда остаётся `running`. Передаём боевой исполнитель так же,
      // как стартовый роут.
      void continueGraphRun(run.id, { runNode: runAgentNode }).catch((error: unknown) => {
        console.error(
          '[api/admin/graph/runs/:id/approve] background execution:',
          error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
        );
      });
    }

    return NextResponse.json({ ok: true, runId: run.id, status: run.status });
  } catch (error) {
    if (error instanceof GraphEngineError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: GRAPH_ERROR_STATUS[error.code] },
      );
    }
    const message = error instanceof Error ? error.message : 'Не удалось применить решение';
    console.error('[api/admin/graph/runs/:id/approve]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Одобрение не удалось: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
