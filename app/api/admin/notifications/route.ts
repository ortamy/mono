import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { buildNotifications } from '@/lib/admin/notifications';

/**
 * GET /api/admin/notifications — лента уведомлений для вкладки «Уведомления».
 *
 * Форма ответа повторяет `/api/admin/agents/audit` (GET + `limit`), а не
 * `/api/admin/watchdog` (POST): параметры у запроса только читающие, тело не
 * нужно. Ошибка локальная — вкладка покажет баннер, остальная админка живёт.
 *
 * `limit` необязателен: мусор и отсутствие значения дают дефолт, а не 400.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

function parseLimit(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const limit = parseLimit(request.nextUrl.searchParams.get('limit'));

  try {
    const feed = await buildNotifications(limit);
    const response = NextResponse.json({ ok: true, feed });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    // Наружу — только безопасный текст: сообщение Supabase может содержать
    // имена таблиц и детали конфигурации.
    console.warn(
      '[api/admin/notifications] read failed:',
      error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать уведомления. Повторите запрос.' },
      { status: 500 },
    );
  }
}
