import { NextResponse } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { requestDevSessionPause } from '@/lib/admin/dev-mode-session';
import { readDevSessionStatus } from '@/lib/admin/dev-mode-session-status';

/**
 * POST /api/admin/dev-mode/session/pause — пауза исполнения.
 *
 * Меняет контроль на `PAUSING`: оркестратор завершит текущий шаг (вызов модели
 * не прерывается) и встанет на `PAUSED` перед следующим. Ответ возвращает
 * фактическое состояние — клиент не рисует паузу, пока сервер её не подтвердил.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAdmin(async (_request, actor) => {
  // Сначала примирение: если пайплайн запущен из другой вкладки, контроль ещё
  // мог быть пустым — иначе пауза вернула бы «нет активного запуска».
  await readDevSessionStatus();

  const result = requestDevSessionPause();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: 'Нет активного запуска, который можно поставить на паузу', control: result.control },
      { status: 409 },
    );
  }

  await logAdminAction({
    actor,
    action: 'dev_mode.pause',
    entityType: 'orchestrator_session',
    entityId: result.control.sessionId ?? 'unknown',
    details: { state: result.control.state, currentStep: result.control.currentStep },
  });

  const response = NextResponse.json({ ok: true, control: result.control });
  response.headers.set('cache-control', 'no-store');
  return response;
});
