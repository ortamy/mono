import { NextResponse } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { requestDevSessionStop } from '@/lib/admin/dev-mode-session';
import { readDevSessionStatus } from '@/lib/admin/dev-mode-session-status';
import { getOrchestratorSession, updateOrchestratorSession } from '@/lib/agents/store';

/**
 * POST /api/admin/dev-mode/session/stop — остановить исполнение.
 *
 * Контроль становится `STOPPED` навсегда до следующего запуска. Если цикл жив,
 * `gate` после текущего шага сам закроет сессию. Если процесса уже нет — сессию
 * закрываем здесь, чтобы она не осталась в `executing` и UI не опрашивал вечно.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAdmin(async (_request, actor) => {
  await readDevSessionStatus();

  const result = requestDevSessionStop();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: 'Нет активного запуска, который можно остановить', control: result.control },
      { status: 409 },
    );
  }

  const sessionId = result.control.sessionId;
  if (result.waiting === false && sessionId) {
    try {
      const session = await getOrchestratorSession(sessionId);
      if (session && session.status === 'executing') {
        // Отчёты не трогаем: `stopped` в enum сессии нет, поэтому честный
        // терминальный статус — failed; причина видна в контроле (STOPPED).
        await updateOrchestratorSession(sessionId, { status: 'failed' });
      }
    } catch (error) {
      console.warn(
        '[api/admin/dev-mode/session/stop] session close failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

  await logAdminAction({
    actor,
    action: 'dev_mode.stop',
    entityType: 'orchestrator_session',
    entityId: sessionId ?? 'unknown',
    details: { state: result.control.state, currentStep: result.control.currentStep },
  });

  const response = NextResponse.json({ ok: true, control: result.control });
  response.headers.set('cache-control', 'no-store');
  return response;
});
