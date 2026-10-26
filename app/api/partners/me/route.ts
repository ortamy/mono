import { NextResponse, type NextRequest } from 'next/server';

import { requirePartnerSession } from '@/lib/partners/auth';
import { partnerDashboard } from '@/lib/partners/server';

/**
 * GET /api/partners/me — кабинет партнёра.
 *
 * Единственный источник данных для /partners/dashboard: страница — статический
 * каркас, в HTML нет ни почты партнёра, ни сумм. Без валидной HttpOnly-куки —
 * 401, и клиент уводит на /partners/login.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const partner = await requirePartnerSession(request);
  if (!partner) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет партнёра' }, { status: 401 });
  }

  const dashboard = await partnerDashboard(partner.id);
  if (!dashboard) {
    return NextResponse.json({ ok: false, error: 'Партнёр не найден' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, data: dashboard });
  response.headers.set('cache-control', 'no-store');
  return response;
}
