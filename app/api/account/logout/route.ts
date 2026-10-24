import { NextResponse } from 'next/server';

import { logoutAccount } from '@/lib/accounts/server';

/**
 * Выход: удаляет серверную сессию.
 *
 * Клиент чистит localStorage в любом случае, даже если запрос не дошёл —
 * иначе после сетевой ошибки пользователь остался бы «в кабинете» без токена.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  await logoutAccount(match ? match[1].trim() : null);
  return NextResponse.json({ ok: true });
}
