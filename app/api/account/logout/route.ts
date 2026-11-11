import { NextResponse } from 'next/server';

import { forgetHeaderSession } from '@/lib/accounts/header-session';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { logoutAccount } from '@/lib/accounts/server';
import { clearAccountSessionCookie } from '@/lib/accounts/session-cookie';
import { ADMIN_COOKIE_NAME } from '@/lib/admin/auth';

/**
 * Выход: удаляет серверную сессию и HttpOnly-куки.
 *
 * Клиент чистит localStorage в любом случае, даже если запрос не дошёл —
 * иначе после сетевой ошибки пользователь остался бы «в кабинете» без токена.
 *
 * Токен берём из Bearer или из куки: после появления куки сессии выйти можно
 * и из вкладки, где localStorage уже очищен (или где его нет вовсе — например,
 * кука осталась от другого сценария входа). Куку стираем всегда, даже если
 * сессии на сервере уже нет: иначе она продолжала бы отправляться на каждый
 * запрос и шапка пыталась бы восстановить несуществующего пользователя.
 *
 * Здесь же стирается `admin_token`: шапка теперь показывает профиль и для живой
 * админской сессии, поэтому «Выйти» из меню профиля обязано убирать обе куки.
 * Одного запроса достаточно — клиенту не нужно знать про две сессии.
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
  // Админская сессия живёт отдельной кукой без серверного стора: единственный
  // способ её закончить — стереть токен у браузера, как это делает и
  // /api/admin/logout.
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
