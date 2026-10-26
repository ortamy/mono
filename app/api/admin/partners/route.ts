import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { PartnerError, listPartnersForAdmin } from '@/lib/partners/server';

/**
 * POST /api/admin/partners — партнёры и задолженность для админки.
 *
 * POST, а не GET, по той же причине, что у /api/admin/session: роут читает
 * HttpOnly-куку, а статический экспорт не должен пытаться его пререндерить.
 * Без валидной админ-сессии — 401.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const snapshot = await listPartnersForAdmin();
    const response = NextResponse.json({ ok: true, snapshot });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof PartnerError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/admin/partners]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать партнёров' }, { status: 500 });
  }
}
