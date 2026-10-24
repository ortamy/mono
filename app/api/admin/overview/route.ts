import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { buildAdminOverview } from '@/lib/admin/overview';

/**
 * POST /api/admin/overview — клиенты и аналитика для админки.
 *
 * Это единственный источник данных для таблицы клиентов: сам HTML-каркас
 * /admin не содержит ни одного аккаунта, поэтому обычный посетитель не увидит
 * их даже в исходнике страницы. Без валидной куки — 401.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, overview: await buildAdminOverview() });
  response.headers.set('cache-control', 'no-store');
  return response;
}
