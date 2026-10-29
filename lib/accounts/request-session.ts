import { cookies } from 'next/headers';

import { ACCOUNT_COOKIE_NAME } from './session-cookie';

/**
 * Токен сессии из запроса. Только сервер: `next/headers` в клиентский бандл не
 * попадает (эти функции импортируют route handlers и серверная шапка).
 *
 * Два носителя одного и того же токена:
 *  - `Authorization: Bearer …` — как было, его использует клиентский слой
 *    кабинета (`lib/accounts/browser.ts`) и статические сборки без куки;
 *  - HttpOnly-кука `mono_account` — для SSR-шапки и запросов без JS.
 *
 * Приоритет у Bearer: если клиент прислал явный токен, спорить с ним незачем.
 */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/** Значение куки сессии или null. Не бросает, если куки недоступны. */
export async function sessionCookieToken(): Promise<string | null> {
  try {
    const jar = await cookies();
    return jar.get(ACCOUNT_COOKIE_NAME)?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * Токен сессии запроса: Bearer, затем кука.
 *
 * `null` — запрос анонимный. Пустая строка как токен не считается: иначе
 * `accountByToken('')` выглядел бы как «сессия не найдена» вместо «не входил».
 */
export async function accountTokenFromRequest(request: Request): Promise<string | null> {
  const headerToken = bearerToken(request);
  if (headerToken) return headerToken;
  return sessionCookieToken();
}
