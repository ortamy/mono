import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from './auth';

/**
 * Централизованная защита API админки.
 *
 * Зачем обёртка, а не проверка в каждом route.ts: роутов около десяти, и
 * забыть `isAdminRequest` в одном из них — вопрос времени. Тогда
 * /api/admin/overview молча отдаёт лиды, а /api/admin/accounts/plan — ещё и
 * меняет тариф клиента любому, кто знает URL. Клиентский AdminGate здесь не
 * помогает: он закрывает только страницы, а fetch к API идёт мимо него.
 *
 * Проверка синхронная: подпись куки — HMAC, в БД ходить не нужно, поэтому
 * guard не добавляет роутам ни одного запроса к базе.
 */

/**
 * Обработчик, который получает уже проверенный запрос и логин администратора.
 * Логин пробрасываем дальше, чтобы роуты писали его в аудит, не разбирая куку
 * повторно (и не расходясь с guard в том, что считать валидной сессией).
 */
export type AdminHandler = (request: NextRequest, login: string) => Promise<Response>;

const UNAUTHORIZED_MESSAGE = 'Требуется вход в админку';

/**
 * 401 с запретом кэширования.
 *
 * `no-store` здесь не формальность: без него браузер или CDN может сохранить
 * ответ на GET /api/admin/session, и после успешного входа админка продолжит
 * получать 401, пока пользователь не сделает hard refresh. Ломается это ровно
 * в самый неудобный момент — сразу после логина.
 */
function unauthorized(): NextResponse {
  return NextResponse.json(
    { ok: false, error: UNAUTHORIZED_MESSAGE },
    {
      status: 401,
      headers: {
        'cache-control': 'no-store',
      },
    },
  );
}

/**
 * Оборачивает обработчик: без валидной HttpOnly-куки admin_token он не
 * вызывается. Ответ 401 одинаковый для «куки нет», «подпись не сходится» и
 * «сессия истекла» — по нему нельзя понять, подобрал ли атакующий логин.
 */
export function withAdmin(handler: AdminHandler): (request: NextRequest) => Promise<Response> {
  return async function adminGuarded(request: NextRequest): Promise<Response> {
    const login = adminRequestLogin(request);
    if (!login) return unauthorized();

    return handler(request, login);
  };
}

/**
 * То же, но для POST-роутов. Метод здесь сознательно не проверяется: по одному
 * пути часто живут несколько методов (GET /api/admin/tasks и
 * POST /api/admin/tasks), и «разрешить только POST» внутри общей обёртки либо
 * сломало бы GET, либо потребовало бы второй обёртки рядом с первой. Метод
 * объявляет сам роут — у Next это отдельный экспорт, и там видно, какие методы
 * он реально обслуживает.
 */
export function withAdminPost(handler: AdminHandler): (request: NextRequest) => Promise<Response> {
  return withAdmin(handler);
}

/** Параметры динамического роута Next: `params` — Promise (Next 15+). */
export interface AdminRouteParams<P> {
  params: Promise<P>;
}

export type AdminParamsHandler<P> = (
  request: NextRequest,
  login: string,
  params: P,
) => Promise<Response>;

/**
 * `withAdmin` для динамических роутов (`/api/admin/chat/threads/[id]`).
 *
 * Next передаёт params вторым аргументом, а `withAdmin` занимает его логином.
 * Отдавать роуту `any` и разбирать params внутри обработчика было бы проще, но
 * тогда `id` приходит невалидированным из URL и каждый роут обязан помнить про
 * `await params` — забывается ровно один раз.
 */
export function withAdminParams<P>(
  handler: AdminParamsHandler<P>,
): (request: NextRequest, context: AdminRouteParams<P>) => Promise<Response> {
  return async function adminGuardedParams(request, context) {
    const login = adminRequestLogin(request);
    if (!login) return unauthorized();
    const params = await context.params;
    return handler(request, login, params);
  };
}
