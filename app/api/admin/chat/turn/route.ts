import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatBudgetError,
  AdminChatLlmError,
  AdminChatStoreError,
  ADMIN_CHAT_HISTORY_LIMIT,
  ADMIN_CHAT_MAX_MESSAGE_CHARS,
  appendAdminChatMessage,
  readAdminChatMessages,
  readAdminChatThread,
  replyToAdminChatThread,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * POST /api/admin/chat/turn — один ход комнаты: реплика человека и ответ модели.
 *
 * Этап: только direct. Duo отклоняется явным 400, пока не включён осознанно.
 *
 * Сообщение пишется до вызова модели. Если провайдер упал (сегодня это 402 у
 * OpenRouter/DeepSeek), реплика не теряется, а ответ приходит с `code`, по
 * которому UI показывает «нет баланса» сразу — без ожидания до таймаута.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Лестница провайдеров может занять до минуты на попытку; Render даёт 300 с. */
export const maxDuration = 120;

const turnSchema = z.object({
  threadId: z.string().uuid('Некорректный id комнаты'),
  text: z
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

export const POST = withAdmin(async (request: NextRequest, login: string) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return noStore({ ok: false, code: 'bad_request', error: 'Ожидается JSON' }, 400);
  }

  const parsed = turnSchema.safeParse(payload);
  if (!parsed.success) {
    return noStore(
      { ok: false, code: 'bad_request', error: parsed.error.issues[0]?.message ?? 'Проверьте сообщение' },
      400,
    );
  }

  try {
    const thread = await readAdminChatThread(parsed.data.threadId);
    if (!thread) {
      return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
    }

    if (thread.mode === 'duo') {
      return noStore(
        {
          ok: false,
          code: 'duo_not_ready',
          error: 'Режим двух агентов ещё не включён: заморожен до проверки структуры.',
        },
        400,
      );
    }

    const user = await appendAdminChatMessage(thread.id, {
      role: 'user',
      content: parsed.data.text,
    });
    const history = await readAdminChatMessages(thread.id, ADMIN_CHAT_HISTORY_LIMIT);
    const reply = await replyToAdminChatThread({ thread, history, actor: login });
    const assistant = await appendAdminChatMessage(thread.id, {
      role: 'assistant',
      content: reply.text,
    });

    return noStore({
      ok: true,
      user,
      reply: assistant,
      meta: {
        provider: reply.provider,
        model: reply.model,
        costUsd: reply.costUsd,
        promptTokens: reply.promptTokens,
        completionTokens: reply.completionTokens,
      },
    });
  } catch (error) {
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, code: 'store', error: error.message }, 503);
    }
    if (error instanceof AdminChatBudgetError) {
      return noStore({ ok: false, code: 'budget', error: error.message }, 429);
    }
    if (error instanceof AdminChatLlmError) {
      const status = error.kind === 'timeout' ? 504 : 503;
      return noStore({ ok: false, code: `llm_${error.kind}`, error: error.message }, status);
    }

    console.warn(
      '[api/admin/chat/turn] failed:',
      error instanceof Error ? error.message.slice(0, 300) : error,
    );
    return noStore(
      {
        ok: false,
        code: 'unknown',
        error: 'Модель не ответила. Сообщение сохранено — повторите отправку.',
      },
      502,
    );
  }
});
