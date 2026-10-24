import { NextResponse, type NextRequest } from 'next/server';

import { adminConfigured, adminRequestLogin } from '@/lib/admin/auth';

/**
 * POST /api/admin/session — проверка сессии для клиентского AdminGate.
 *
 * Намеренно POST: статический экспорт не публикует GET-роуты, читающие куки, а
 * POST-обработчики сборку не ломают. Ответ всегда 200 — «не авторизован» это не
 * ошибка клиента, а нормальный результат проверки.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const login = adminRequestLogin(request);

  const response = NextResponse.json({
    ok: true,
    authenticated: Boolean(login),
    configured: adminConfigured(),
    login: login ?? undefined,
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
