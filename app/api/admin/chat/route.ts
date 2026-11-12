import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  ADMIN_CHAT_HISTORY_LIMIT,
  ADMIN_CHAT_MAX_MESSAGE_CHARS,
  AdminChatStoreError,
  appendAdminChatMessage,
  clearAdminChat,
  readAdminChatHistory,
  replyToAdminChat,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * /api/admin/chat — история и один ход чата основателя с ИИ.
 *
 * Роут намеренно тонкий: валидация входа, авторизация и перевод ошибок в
 * статусы. Вся работа с базой и моделью — в `lib/admin/chat.ts`, чтобы Phase 5
 * заменила оркестрацию, а не HTTP-контракт.
 *
 * Гейт — `withAdmin`, а не `scannerAccessOf`: второе про квоту сканера и
 * возвращает `unlimited: false`, а не отказ. Доступ к переписке — это доступ к
 * панели, и он проверяется один раз на входе (тест
 * `tests/admin-routes-guard.test.mts` требует маркер guard в каждом роуте).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const postSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Сообщение пустое')
    .max(ADMIN_CHAT_MAX_MESSAGE_CHARS, `Максимум ${ADMIN_CHAT_MAX_MESSAGE_CHARS} символов`),
});

function noStore(payload: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(payload, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/** История для треда. `limit` зажимается в `readAdminChatHistory`. */
export const GET = withAdmin(async (request) => {
  const raw = new URL(request.url).searchParams.get('limit');
  const limit = raw ? Number(raw) : 80;

  try {
    const messages = await readAdminChatHistory(limit);
    return noStore({ ok: true, messages });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat] history read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, error: 'Не удалось прочитать историю чата' }, 500);
  }
});

/**
 * Один ход: сохранить реплику, собрать контекст, получить ответ, сохранить его.
 *
 * Порядок важен: сообщение пользователя пишется до вызова модели. Если модель
 * упала, реплика не теряется — человек видит свой вопрос и может повторить,
 * а не набирать текст заново. Дубликата при повторе не будет: клиент шлёт
 * только новую реплику, а не весь тред.
 */
export const POST = withAdmin(async (request: NextRequest, login: string) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return noStore({ ok: false, error: 'Ожидается JSON' }, 400);
  }

  const parsed = postSchema.safeParse(payload);
  if (!parsed.success) {
    return noStore(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте сообщение' },
      400,
    );
  }

  try {
    const user = await appendAdminChatMessage('user', parsed.data.message);
    const history = await readAdminChatHistory(ADMIN_CHAT_HISTORY_LIMIT);
    const reply = await replyToAdminChat({ history, actor: login });
    const assistant = await appendAdminChatMessage('assistant', reply.text);

    return noStore({
      ok: true,
      user,
      reply: assistant,
      meta: { provider: reply.provider, model: reply.model, costUsd: reply.costUsd },
    });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat] turn failed:',
      error instanceof Error ? error.message.slice(0, 300) : error,
    );
    return noStore(
      {
        ok: false,
        error: 'Модель не ответила. Сообщение сохранено — отправьте его ещё раз.',
      },
      502,
    );
  }
});

/** Очистка переписки: без неё контекст копится вечно и начинает мешать. */
export const DELETE = withAdmin(async () => {
  try {
    await clearAdminChat();
    return noStore({ ok: true });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat] clear failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, error: 'Не удалось очистить историю' }, 500);
  }
});
