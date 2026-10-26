import { NextResponse, type NextRequest } from 'next/server';

import { clearPartnerSessionCookie, partnerTokenFrom } from '@/lib/partners/auth';
import { logoutPartner } from '@/lib/partners/server';

/**
 * POST /api/partners/logout — завершение сессии партнёра.
 *
 * Удаляем серверную сессию, а не только куку: иначе украденный токен продолжал
 * бы работать после «выхода». Ошибка удаления всё равно чистит куку — иначе
 * пользователь застрянет в кабинете.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    await logoutPartner(partnerTokenFrom(request));
  } catch (error) {
    console.error('[api/partners/logout]', error instanceof Error ? error.message : error);
  }

  const response = NextResponse.json({ ok: true });
  clearPartnerSessionCookie(response);
  response.headers.set('cache-control', 'no-store');
  return response;
}
