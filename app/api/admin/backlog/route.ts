import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { getBacklog } from '@/lib/backlog/server';
/**
 * /api/admin/backlog — данные вкладки «Бэклог».
 *
 * Источник один: `docs/01-product/BACKLOG.md`. Индекс классификации —
 * `data/backlog.ts`; тела пунктов вырезаются из markdown на сервере и
 * приходят в браузер уже HTML. Так клиент не парсит markdown, не переписывает
 * ссылки и не тянет второй рендерер.
 *
 * `markdown` оставлен в ответе для старой панели до Step 2: она ещё рендерит
 * документ целиком. Новая панель использует `items` и `meta`.
 *
 * Файл читается на каждый запрос (`force-dynamic`), кэш выключен: бэклог
 * правится в репозитории и должен появляться после «Обновить» без деплоя.
 * Путь фиксирован, query и тело запроса в него не попадают.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const backlog = getBacklog();
    const response = NextResponse.json({ ok: true, ...backlog });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/backlog] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать документ бэклога' },
      { status: 500 },
    );
  }
}
