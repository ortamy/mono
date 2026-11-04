import { NextResponse } from 'next/server';

import { withAdmin } from '@/lib/admin/guard';
import { readDevSessionStatus } from '@/lib/admin/dev-mode-session-status';

/**
 * GET /api/admin/dev-mode/session/state — контроль исполнения для капсулы.
 *
 * Один дешёвый запрос на монтирование панели. Не SSE: поток открывается только
 * по Play, а состояние пайплайна нужно знать сразу — он мог быть запущен из
 * вкладки «Агенты», пока Developer Mode стоял на паузе.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAdmin(async () => {
  const payload = await readDevSessionStatus();
  const response = NextResponse.json({ ok: true, ...payload });
  response.headers.set('cache-control', 'no-store');
  return response;
});
