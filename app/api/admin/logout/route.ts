import { NextResponse } from 'next/server';

import { ADMIN_COOKIE_NAME } from '@/lib/admin/auth';

/**
 * POST /api/admin/logout — выход из админки.
 *
 * Кука удаляется на сервере: подпись нельзя «отозвать» иначе, если только не
 * менять пароль, поэтому выход обязан стирать сам токен у браузера.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
