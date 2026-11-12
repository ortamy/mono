import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatStoreError,
  ADMIN_CHAT_TITLE_MAX,
  deleteAdminChatThread,
  updateAdminChatThread,
} from '@/lib/admin/chat';
import { withAdminParams } from '@/lib/admin/guard';

/**
 * /api/admin/chat/threads/[id] — переименовать/архивировать/удалить комнату.
 *
 * Удаление — жёсткое, с каскадом сообщений: «архив» для старых комнат есть
 * отдельным флагом, и смешивать его с удалением значило бы держать два
 * способа спрятать одно и то же. UI спрашивает подтверждение.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  title: z.string().trim().min(1).max(ADMIN_CHAT_TITLE_MAX).optional(),
  archived: z.boolean().optional(),
});

function noStore(payload: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(payload, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function idFrom(params: { id: string }): string | null {
  return z.string().uuid().safeParse(params.id).success ? params.id : null;
}

export const PATCH = withAdminParams<{ id: string }>(
  async (request: NextRequest, _login: string, params) => {
    const id = idFrom(params);
    if (!id) {
      return noStore({ ok: false, code: 'bad_request', error: 'Некорректный id комнаты' }, 400);
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return noStore({ ok: false, code: 'bad_request', error: 'Ожидается JSON' }, 400);
    }

    const parsed = patchSchema.safeParse(payload ?? {});
    if (!parsed.success) {
      return noStore(
        {
          ok: false,
          code: 'bad_request',
          error: parsed.error.issues[0]?.message ?? 'Проверьте данные',
        },
        400,
      );
    }

    try {
      const thread = await updateAdminChatThread(id, parsed.data);
      if (!thread) {
        return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
      }
      return noStore({ ok: true, thread });
    } catch (error) {
      if (error instanceof AdminChatStoreError) {
        return noStore({ ok: false, code: 'store', error: error.message }, 503);
      }
      console.warn(
        '[api/admin/chat/threads/[id]] update failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      return noStore({ ok: false, code: 'unknown', error: 'Не удалось обновить комнату' }, 500);
    }
  },
);

export const DELETE = withAdminParams<{ id: string }>(
  async (_request: NextRequest, _login: string, params) => {
    const id = idFrom(params);
    if (!id) {
      return noStore({ ok: false, code: 'bad_request', error: 'Некорректный id комнаты' }, 400);
    }

    try {
      const deleted = await deleteAdminChatThread(id);
      if (!deleted) {
        return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
      }
      return noStore({ ok: true });
    } catch (error) {
      if (error instanceof AdminChatStoreError) {
        return noStore({ ok: false, code: 'store', error: error.message }, 503);
      }
      console.warn(
        '[api/admin/chat/threads/[id]] delete failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      return noStore({ ok: false, code: 'unknown', error: 'Не удалось удалить комнату' }, 500);
    }
  },
);
