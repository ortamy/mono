import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { buildWatchdogStatus } from '@/lib/admin/watchdog';

/**
 * POST /api/admin/watchdog — состояние Watchdog для баннера на «Обзоре».
 *
 * Отдаёт ровно тот объект, из которого cron собирает Telegram-сообщение:
 * один расчёт на два канала, поэтому баннер и сообщение не могут разойтись.
 * Форма ответа повторяет `/api/admin/cro`: POST с админ-кукой, `no-store`.
 *
 * Ошибка здесь локальная — баннер исчезает, остальные сигналы обзора остаются.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const watchdog = await buildWatchdogStatus();
    const response = NextResponse.json({ ok: true, watchdog });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/watchdog]',
      error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
    );
    return NextResponse.json(
      { ok: false, error: 'Watchdog не смог прочитать состояние системы. Повторите запрос.' },
      { status: 500 },
    );
  }
}
