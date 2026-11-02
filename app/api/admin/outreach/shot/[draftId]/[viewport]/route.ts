import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { isVisualViewport } from '@/lib/agents/action-types';
import { getActionDraft } from '@/lib/agents/store';
import { downloadShot } from '@/lib/outreach/visual/storage';

/**
 * /api/admin/outreach/shot/[draftId]/[viewport] — скриншот проспекта для очереди.
 *
 * Зачем прокси-роут, а не прямая ссылка на Storage:
 *   • бакет приватный, и подписанная ссылка истекла бы через час, а черновик
 *     живёт в очереди днями;
 *   • публичный бакет означал бы утечку: чужой сайт попал бы в индекс вместе с
 *     тем, что мы о нём думаем;
 *   • путь берётся из payload черновика, а не из query, поэтому нельзя
 *     попросить произвольный объект хранилища.
 *
 * Авторизация — первая строка: это админские данные, как у `/api/admin/*`.
 * Проверка `SHOT_PATH_PATTERN` живёт в `downloadShot`: путь из JSONB могли
 * поправить руками, и `../../` не должен стать чтением чужого объекта.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ draftId: string; viewport: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function notFound(): NextResponse {
  // Одинаковый ответ на «нет черновика», «нет скриншота» и «кривой id»: роут не
  // должен работать как оракул существования чужих черновиков.
  return new NextResponse('Not found', { status: 404 });
}

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  if (!isAdminRequest(request)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const { draftId, viewport } = await params;
  if (!UUID.test(draftId) || !isVisualViewport(viewport)) return notFound();

  const draft = await getActionDraft(draftId);
  if (!draft || draft.payload.kind !== 'send_telegram') return notFound();

  const shot = draft.payload.battleCard?.visualAudit?.[viewport] ?? null;
  if (!shot) return notFound();

  const buffer = await downloadShot(shot.path);
  if (!buffer || buffer.length === 0) return notFound();

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(buffer.length),
      // Приватно: кэш только админского браузера, не CDN. Скриншот неизменяем
      // для своего пути (перезапись идёт при новом запуске с тем же id шага).
      'cache-control': 'private, max-age=600',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    },
  });
}
