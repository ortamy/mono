import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getContentCenterPayload } from '@/lib/admin/content-center';

/**
 * GET /api/admin/content — единый экран Контент-центра.
 *
 * Отдаёт правило, очередь, 4 недели слотов и последние публикации одним
 * запросом: экран рисуется сразу, без водопада «сначала календарь, потом
 * инбокс». Тела статей сюда не попадают — только заголовки, статусы и даты.
 *
 * Данные собирает `lib/admin/content-center.ts`: Supabase, а при отсутствии
 * миграции/БД — честный fallback из blog_posts и content/blog. Поэтому роут
 * не 500-ит на неприменённой миграции; UI покажет баннер.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const payload = await getContentCenterPayload();
    return NextResponse.json(payload, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[api/admin/content] failed:', error);
    return NextResponse.json(
      { ok: false, error: 'Не удалось собрать данные Контент-центра' },
      { status: 500 },
    );
  }
}
