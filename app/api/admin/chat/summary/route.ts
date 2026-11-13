import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatBudgetError,
  AdminChatLlmError,
  AdminChatStoreError,
  ADMIN_CHAT_HISTORY_LIMIT,
  ADMIN_CHAT_MAX_PARTICIPANTS,
  appendAdminChatMessage,
  listChatPersonas,
  readAdminChatMessages,
  readAdminChatThread,
  summarizeAdminChatThread,
  type AdminChatPersona,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * POST /api/admin/chat/summary — «Итог комнаты»: один вызов модели, который
 * сводит обсуждение к решению, аргументам и следующему шагу.
 *
 * Результат сохраняется в тред как обычное сообщение ассистента с префиксом
 * «Итог обсуждения:». Отдельная таблица/поле не нужны: итог должен жить там же,
 * где дискуссия, иначе через неделю его никто не найдёт.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const summarySchema = z.object({
  threadId: z.string().uuid('Некорректный id комнаты'),
  lang: z.enum(['ru', 'en']).default('ru'),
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

  const parsed = summarySchema.safeParse(payload);
  if (!parsed.success) {
    return noStore(
      { ok: false, code: 'bad_request', error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      400,
    );
  }

  try {
    const thread = await readAdminChatThread(parsed.data.threadId);
    if (!thread) {
      return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
    }

    if (
      thread.mode === 'duo' &&
      (thread.participants.length < 2 ||
        thread.participants.length > ADMIN_CHAT_MAX_PARTICIPANTS)
    ) {
      return noStore(
        {
          ok: false,
          code: 'duo_participants',
          error: `В комнате команды должно быть от 2 до ${ADMIN_CHAT_MAX_PARTICIPANTS} агентов. Создайте комнату заново.`,
        },
        400,
      );
    }

    const history = await readAdminChatMessages(thread.id, ADMIN_CHAT_HISTORY_LIMIT);
    const personas: ReadonlyMap<string, AdminChatPersona> =
      thread.mode === 'duo' ? await listChatPersonas() : new Map();

    const summary = await summarizeAdminChatThread({
      thread,
      history,
      actor: login,
      lang: parsed.data.lang,
      personas,
    });

    const prefix = parsed.data.lang === 'en' ? 'Summary' : 'Итог обсуждения';
    const reply = await appendAdminChatMessage(thread.id, {
      role: 'assistant',
      content: `${prefix}:\n\n${summary.text}`,
    });

    return noStore({
      ok: true,
      reply,
      meta: {
        provider: summary.provider,
        model: summary.model,
        costUsd: summary.costUsd,
        promptTokens: summary.promptTokens,
        completionTokens: summary.completionTokens,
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
      '[api/admin/chat/summary] failed:',
      error instanceof Error ? error.message.slice(0, 300) : error,
    );
    return noStore(
      { ok: false, code: 'unknown', error: 'Не удалось собрать итог. Попробуйте ещё раз.' },
      502,
    );
  }
});
