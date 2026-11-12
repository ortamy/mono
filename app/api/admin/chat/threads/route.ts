import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatStoreError,
  ADMIN_CHAT_MAX_PARTICIPANTS,
  ADMIN_CHAT_TITLE_MAX,
  createAdminChatThread,
  listAdminChatThreads,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * /api/admin/chat/threads — комнаты чата: список и создание.
 *
 * Режим duo пока не включается: схема готова, но маршрут хода его отклоняет до
 * следующего этапа. Здесь это видно явным 400, а не «комната создалась, но
 * молчит» — пользователь не должен ловить тишину без причины.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().max(ADMIN_CHAT_TITLE_MAX).optional(),
  mode: z.enum(['direct', 'duo']).default('direct'),
  participants: z.array(z.string().trim().min(1).max(80)).max(ADMIN_CHAT_MAX_PARTICIPANTS).optional(),
});

function noStore(payload: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(payload, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

export const GET = withAdmin(async () => {
  try {
    const threads = await listAdminChatThreads();
    return noStore({ ok: true, threads });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, code: 'store', error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat/threads] list failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, code: 'unknown', error: 'Не удалось прочитать комнаты' }, 500);
  }
});

export const POST = withAdmin(async (request: NextRequest, login: string) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return noStore({ ok: false, code: 'bad_request', error: 'Ожидается JSON' }, 400);
  }

  const parsed = createSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return noStore(
      { ok: false, code: 'bad_request', error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      400,
    );
  }

  if (parsed.data.mode === 'duo') {
    return noStore(
      {
        ok: false,
        code: 'duo_not_ready',
        error: 'Режим двух агентов появится на следующем этапе. Пока доступен только диалог с моделью.',
      },
      400,
    );
  }

  try {
    const thread = await createAdminChatThread({
      title: parsed.data.title ?? 'Новая комната',
      mode: 'direct',
      participants: parsed.data.participants ?? [],
      createdBy: login,
    });
    return noStore({ ok: true, thread }, 201);
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, code: 'store', error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat/threads] create failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, code: 'unknown', error: 'Не удалось создать комнату' }, 500);
  }
});
