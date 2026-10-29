import { NextResponse } from 'next/server';

import { forgetHeaderSession } from '@/lib/accounts/header-session';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { logoutAccount } from '@/lib/accounts/server';
import { clearAccountSessionCookie } from '@/lib/accounts/session-cookie';

/**
 * Выход: удаляет серверную сессию и HttpOnly-куку.
 *
 * Клиент чистит localStorage в любом случае, даже если запрос не дошёл —
 * иначе после сетевой ошибки пользователь остался бы «в кабинете» без токена.
 *
 * Токен берём из Bearer или из куки: после появления куки сессии выйти можно
 * и из вкладки, где localStorage уже очищен (или где его нет вовсе — например,
 * кука осталась от другого сценария входа). Куку стираем всегда, даже если
 * сессии на сервере уже нет: иначе она продолжала бы отправляться на каждый
 * запрос и шапка пыталась бы восстановить несуществующего пользователя.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const token = await accountTokenFromRequest(request);

  if (token) {
    try {
      await logoutAccount(token);
    } catch (error) {
      // Кука всё равно уходит: сессия истечёт сама, а пользователь не должен
      // застрять с «вечным» профилем в шапке из-за сбоя БД.
      console.warn(
        '[api/account/logout] session delete failed:',
        error instanceof Error ? error.message : error,
      );
    }
    // Кэш шапки живёт в памяти процесса: без сброса она показала бы профиль
    // ещё до истечения TTL, хотя кука уже удалена.
    forgetHeaderSession(token);
  }

  const response = NextResponse.json({ ok: true });
  clearAccountSessionCookie(response);
  response.headers.set('cache-control', 'no-store');
  return response;
}
