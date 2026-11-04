import { NextResponse } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { requestDevSessionResume } from '@/lib/admin/dev-mode-session';
import { readDevSessionStatus } from '@/lib/admin/dev-mode-session-status';
import { runOrchestratorSteps } from '@/lib/agents/orchestrator';

/**
 * POST /api/admin/dev-mode/session/resume — продолжить исполнение.
 *
 * Если цикл жив и ждёт в `gate`, resume просто будит его. Если процесса/цикла
 * уже нет (перезапуск), поднимаем `runOrchestratorSteps` заново: он продолжит
 * с `results.length`, повторяя только незавершённые шаги.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAdmin(async (_request, actor) => {
  await readDevSessionStatus();

  const result = requestDevSessionResume();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: 'Нет запуска, который можно продолжить', control: result.control },
      { status: 409 },
    );
  }

  const sessionId = result.control.sessionId;
  if (result.waiting === false && sessionId) {
    void runOrchestratorSteps(sessionId).catch((error: unknown) => {
      console.error(
        '[api/admin/dev-mode/session/resume] background execution:',
        error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
      );
    });
  }

  await logAdminAction({
    actor,
    action: 'dev_mode.resume',
    entityType: 'orchestrator_session',
    entityId: sessionId ?? 'unknown',
    details: { state: result.control.state, waiting: result.waiting ?? false },
  });

  const response = NextResponse.json({ ok: true, control: result.control });
  response.headers.set('cache-control', 'no-store');
  return response;
});
