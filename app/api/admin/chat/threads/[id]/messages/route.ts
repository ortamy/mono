import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatStoreError,
  clearAdminChatThread,
  readAdminChatMessages,
  readAdminChatThread,
} from '@/lib/admin/chat';
import { withAdminParams } from '@/lib/admin/guard';

/**
 * /api/admin/chat/threads/[id]/messages — история комнаты и её очистка.
 *
 * Комната проверяется отдельно: пустой список сообщений у несуществующей
 * комнаты выглядел бы как «тред без переписки», и UI не смог бы отличить
 * опечатку в URL от новой комнаты.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function noStore(payload: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(payload, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function idFrom(raw: string): string | null {
  return z.string().uuid().safeParse(raw).success ? raw : null;
}

export const GET = withAdminParams<{ id: string }>(async (request: NextRequest, _login, params) => {
  const id = idFrom(params.id);
  if (!id) {
    return noStore({ ok: false, code: 'bad_request', error: 'Некорректный id комнаты' }, 400);
  }

  const raw = new URL(request.url).searchParams.get('limit');
  const limit = raw ? Number(raw) : 80;

  try {
    const thread = await readAdminChatThread(id);
    if (!thread) {
      return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
    }

    const messages = await readAdminChatMessages(id, limit);
    return noStore({ ok: true, thread, messages });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, code: 'store', error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat/threads/[id]/messages] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, code: 'unknown', error: 'Не удалось прочитать историю' }, 500);
  }
});

export const DELETE = withAdminParams<{ id: string }>(
  async (_request: NextRequest, _login, params) => {
    const id = idFrom(params.id);
    if (!id) {
      return noStore({ ok: false, code: 'bad_request', error: 'Некорректный id комнаты' }, 400);
    }

    try {
      const thread = await readAdminChatThread(id);
      if (!thread) {
        return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
      }

      await clearAdminChatThread(id);
      return noStore({ ok: true });
    } catch (error) {
      if (error instanceof AdminChatStoreError) {
        return noStore({ ok: false, code: 'store', error: error.message }, 503);
      }
      console.warn(
        '[api/admin/chat/threads/[id]/messages] clear failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      return noStore({ ok: false, code: 'unknown', error: 'Не удалось очистить комнату' }, 500);
    }
  },
);
