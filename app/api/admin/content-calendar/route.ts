import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getBlogSchedule } from '@/lib/admin/content-calendar';

/**
 * GET /api/admin/content-calendar — график публикаций блога для /admin/content.
 *
 * Каталог `content/blog` читается на сервере: в браузер не попадают ни `fs`, ни
 * frontmatter-парсер. В статическом экспорте роут не публикуется, и панель
 * честно показывает «API недоступен» (lib/admin/client.ts).
 *
 * Сессия проверяется здесь, а не в layout: fetch идёт мимо AdminGate. Паттерн
 * тот же, что у остальных GET-роутов админки (lib/admin/auth.ts).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const schedule = getBlogSchedule();
    return NextResponse.json(
      { ok: true, ...schedule },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/admin/content-calendar] failed:', error);
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать график публикаций' },
      { status: 500 },
    );
  }
}
