import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { beginDevSession } from '@/lib/admin/dev-mode-session';
import {
  ORCHESTRATOR_ERROR_STATUS,
  OrchestratorError,
  approveOrchestrator,
  rejectOrchestrator,
  runOrchestratorSteps,
} from '@/lib/agents/orchestrator';

/**
 * POST /api/admin/agents/orchestrate/approve — HITL-гейт и единственный запуск.
 *
 * `action: 'approve'` (по умолчанию) «занимает» сессию, которая ждала
 * человека: статус меняется на `executing`, HTTP-ответ возвращается сразу.
 * Шаги исполняются фоновым `runOrchestratorSteps` — клиент опрашивает
 * `GET /orchestrate/status?sessionId=...` и рисует прогресс по карточкам.
 * `action: 'reject'` закрывает сессию без запуска.
 *
 * Оба перехода — условный UPDATE по статусу `awaiting_approval`, поэтому
 * двойной клик не запустит план дважды и не спишет токены повторно.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const schema = z.object({
  sessionId: z.string().uuid('Некорректный id сессии'),
  action: z.enum(['approve', 'reject']).default('approve'),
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте sessionId' },
      { status: 400 },
    );
  }

  const { sessionId, action } = parsed.data;

  try {
    if (action === 'reject') {
      const session = await rejectOrchestrator(sessionId);

      await logAdminAction({
        actor,
        action: 'orchestrator.rejected',
        entityType: 'orchestrator_session',
        entityId: session.id,
        details: { goal: session.goal, impact: session.forecast.impact },
      });

      return NextResponse.json({ ok: true, sessionId, status: session.status });
    }

    const result = await approveOrchestrator(sessionId);

    // Контроль Developer Mode: запуск становится видимым капсуле (RUNNING),
    // иначе после «Play» она не знала бы, что пайплайн уже идёт.
    beginDevSession(result.session.id, result.session.plan.steps.length);

    // Фон: без `await` — ответ уходит сразу, а исполнение живёт своей жизнью.
    // Catch обязателен: иначе необработанный rejection уронит процесс.
    void runOrchestratorSteps(sessionId).catch((error: unknown) => {
      console.error(
        '[api/admin/agents/orchestrate/approve] background execution:',
        error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
      );
    });

    await logAdminAction({
      actor,
      action: 'orchestrator.approved',
      entityType: 'orchestrator_session',
      entityId: result.session.id,
      details: {
        goal: result.session.goal,
        impact: result.session.forecast.impact,
        steps: result.session.plan.steps.length,
        async: true,
      },
    });

    return NextResponse.json({ ok: true, sessionId, status: result.session.status });
  } catch (error) {
    if (error instanceof OrchestratorError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: ORCHESTRATOR_ERROR_STATUS[error.code] },
      );
    }

    const message = error instanceof Error ? error.message : 'Не удалось выполнить план';
    console.error('[api/admin/agents/orchestrate/approve]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Одобрение не удалось: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
