import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatStoreError,
  ADMIN_CHAT_MAX_PARTICIPANTS,
  ADMIN_CHAT_TITLE_MAX,
  createAdminChatThread,
  listAdminChatThreads,
  listChatPersonas,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * /api/admin/chat/threads — комнаты чата: список и создание.
 *
 * Режим `duo` в интерфейсе подписан «Команда»: от двух до трёх агентов.
 * Верхняя граница — константа `ADMIN_CHAT_MAX_PARTICIPANTS` (3), её же проверяет
 * CHECK в миграции 125. Больше не нужно: стоимость растёт на каждую реплику, а
 * человек перестаёт удерживать ветки разговора.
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
    const unique = Array.from(new Set(parsed.data.participants ?? []));
    if (unique.length < 2 || unique.length > ADMIN_CHAT_MAX_PARTICIPANTS) {
      return noStore(
        {
          ok: false,
          code: 'duo_participants',
          error: `Для комнаты команды выберите от 2 до ${ADMIN_CHAT_MAX_PARTICIPANTS} разных агентов.`,
        },
        400,
      );
    }

    const personas = await listChatPersonas();
    const unknown = unique.filter((slug) => !personas.has(slug));
    if (unknown.length > 0) {
      return noStore(
        { ok: false, code: 'unknown_agent', error: `Агент не найден: ${unknown.join(', ')}` },
        400,
      );
    }

    try {
      const thread = await createAdminChatThread({
        title: parsed.data.title ?? 'Новая комната',
        mode: 'duo',
        participants: unique,
        createdBy: login,
      });
      return noStore({ ok: true, thread }, 201);
    } catch (error) {
      if (error instanceof AdminChatStoreError) {
        return noStore({ ok: false, code: 'store', error: error.message }, 503);
      }
      console.warn(
        '[api/admin/chat/threads] duo create failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      return noStore({ ok: false, code: 'unknown', error: 'Не удалось создать комнату' }, 500);
    }
  }

  try {
    const thread = await createAdminChatThread({
      title: parsed.data.title ?? 'Новая комната',
      mode: 'direct',
      participants: [],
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
