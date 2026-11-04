import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { listDevProposals } from '@/lib/admin/dev-mode-store';

/**
 * GET /api/admin/dev-mode/proposals — предложения правок для листа.
 *
 * Отдельный ресурс, а не часть SSE: листу нужен снимок в момент открытия, даже
 * если поток ещё не поднялся (или откатился к опросу). Форма ответа повторяет
 * `/api/admin/action-queue`: `{ ok, proposals }` и `no-store`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, proposals: listDevProposals() });
  // Список меняется после каждого решения — кэшировать нельзя.
  response.headers.set('cache-control', 'no-store');
  return response;
}
