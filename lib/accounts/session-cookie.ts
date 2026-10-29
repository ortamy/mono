import type { NextResponse } from 'next/server';

/**
 * HttpOnly-кука серверной сессии клиента.
 *
 * Зачем она появилась, если вход уже возвращает Bearer-токен:
 *  - шапка рендерится на сервере (components/site-header-server.tsx), а
 *    localStorage серверу не виден — без куки первый HTML всегда содержал бы
 *    кнопки «Войти», и профиль подменял бы их после гидратации («мигание»);
 *  - значение куки — тот же непрозрачный токен из `account_sessions`, что и в
 *    `Authorization: Bearer`, поэтому проверка остаётся одна: `accountByToken`;
 *  - HttpOnly и SameSite=Lax: токен нельзя прочитать из JS, а сторонний сайт
 *    не отправит его POST-запросом (CSRF на выход и профиль закрыт).
 *
 * localStorage остаётся источником для статического экспорта, где сервера и
 * Supabase нет (lib/accounts/browser.ts), и как запасной путь, если браузер
 * блокирует куки.
 */
export const ACCOUNT_COOKIE_NAME = 'mono_account';

/** Совпадает с TTL сессии в lib/accounts/server.ts (30 дней). */
export const ACCOUNT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function cookieOptions(maxAge: number) {
  return {
    name: ACCOUNT_COOKIE_NAME,
    value: '',
    maxAge,
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    // На localhost (http) secure-куку браузер не сохранит.
    secure: process.env.NODE_ENV === 'production',
  };
}

/** Поставить куку сессии в ответ входа/регистрации. */
export function setAccountSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set({ ...cookieOptions(ACCOUNT_COOKIE_MAX_AGE), value: token });
}

/**
 * Стереть куку сессии. Ставим maxAge: 0, а не delete: так кука гарантированно
 * удаляется и на пути `/`, и при уже истёкшем сроке.
 */
export function clearAccountSessionCookie(response: NextResponse): void {
  response.cookies.set({ ...cookieOptions(0), value: '' });
}
