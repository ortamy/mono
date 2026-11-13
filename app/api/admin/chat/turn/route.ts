import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatBudgetError,
  AdminChatLlmError,
  AdminChatStoreError,
  ADMIN_CHAT_HISTORY_LIMIT,
  ADMIN_CHAT_MAX_MESSAGE_CHARS,
  appendAdminChatMessage,
  chooseDuoSpeaker,
  listChatPersonas,
  personaOf,
  readAdminChatMessages,
  readAdminChatThread,
  replyToAdminChatThread,
  type AdminChatPersona,
} from '@/lib/admin/chat';
import { withAdmin } from '@/lib/admin/guard';

/**
 * POST /api/admin/chat/turn — один ход комнаты.
 *
 * Два режима:
 *   • `direct` — твоя реплика и ответ модели (нужен `text`);
 *   • `duo` — ответ одного из двух агентов. `text` добавляет твою реплику и
 *     просит ответить последнего говорившего (или явного адресата); без `text`
 *     и с `continue: true` — следующий ход автообмена, отвечает второй агент.
 *
 * Автообмен запускает клиент и ограничивает его восемью репликами: сервер
 * остаётся stateless, каждый запрос короткий, а «Стоп» — это просто
 * прекращение цикла. Защита от бесконечного цикла всё равно есть — бюджет
 * комнаты в 150k токенов и потолок одного хода.
 *
 * Роутер детерминированный (см. `chooseDuoSpeaker`): никакой LLM не решает,
 * кому говорить, иначе стоимость и зацикливание были бы непредсказуемы.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Лестница провайдеров может занять до минуты на попытку; Render даёт 300 с. */
export const maxDuration = 120;

const turnSchema = z
  .object({
    threadId: z.string().uuid('Некорректный id комнаты'),
    text: z
      .string()
      .trim()
      .min(1, 'Сообщение пустое')
      .max(ADMIN_CHAT_MAX_MESSAGE_CHARS, `Максимум ${ADMIN_CHAT_MAX_MESSAGE_CHARS} символов`)
      .optional(),
    /** Явный адресат в duo: слаг участника. */
    targetSlug: z.string().trim().min(1).max(80).optional(),
    /** Автоход duo без реплики человека. */
    continue: z.boolean().optional(),
  })
  .refine((value) => Boolean(value.text) || value.continue === true, {
    message: 'Нужен текст сообщения или continue: true',
    path: ['text'],
  });

function noStore(payload: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(payload, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/** `@slug` в тексте — ручной адресат; незнакомый слаг игнорируется. */
function mentionedParticipant(
  text: string | undefined,
  participants: readonly string[],
): string | null {
  if (!text) return null;
  const match = /@([a-z0-9][a-z0-9-]{0,79})/i.exec(text);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  return participants.find((participant) => participant.toLowerCase() === slug) ?? null;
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

  const wantContinue = parsed.data.continue === true;
  const text = parsed.data.text;

  try {
    const thread = await readAdminChatThread(parsed.data.threadId);
    if (!thread) {
      return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
    }

    if (thread.mode === 'direct') {
      if (wantContinue) {
        return noStore(
          { ok: false, code: 'continue_direct', error: 'Автообмен доступен только в комнате двух агентов.' },
          400,
        );
      }
      if (!text) {
        return noStore({ ok: false, code: 'bad_request', error: 'Сообщение пустое' }, 400);
      }
    }

    try {
      const personas: Map<string, AdminChatPersona> | null =
        thread.mode === 'duo' ? await listChatPersonas() : null;

      let speakerSlug: string | null = null;
      if (thread.mode === 'duo') {
        if (thread.participants.length !== 2) {
          return noStore(
            {
              ok: false,
              code: 'duo_participants',
              error: 'В комнате должны быть ровно два агента. Создайте комнату заново.',
            },
            400,
          );
        }

        const requested =
          parsed.data.targetSlug ?? mentionedParticipant(text, thread.participants);

        speakerSlug = chooseDuoSpeaker({
          participants: thread.participants,
          history: await readAdminChatMessages(thread.id, ADMIN_CHAT_HISTORY_LIMIT),
          requestedSlug: requested,
          mode: wantContinue ? 'continue' : 'reply',
        });

        if (!speakerSlug) {
          return noStore(
            { ok: false, code: 'duo_participants', error: 'Не удалось выбрать говорящего.' },
            400,
          );
        }
      }

      const user = text
        ? await appendAdminChatMessage(thread.id, { role: 'user', content: text })
        : null;

      const history = await readAdminChatMessages(thread.id, ADMIN_CHAT_HISTORY_LIMIT);
      const reply = await replyToAdminChatThread({
        thread,
        history,
        actor: login,
        speakerSlug,
        personas: personas ?? undefined,
      });

      const assistant = await appendAdminChatMessage(thread.id, {
        role: 'assistant',
        content: reply.text,
        authorSlug: speakerSlug,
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
          speaker:
            speakerSlug && personas
              ? { slug: speakerSlug, name: personaOf(personas, speakerSlug).name }
              : null,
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
  } catch (error) {
    // Сюда попадает только чтение комнаты: дальше ошибки ловит внутренний блок.
    if (error instanceof AdminChatStoreError) {
      return noStore({ ok: false, code: 'store', error: error.message }, 503);
    }
    console.warn(
      '[api/admin/chat/turn] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return noStore({ ok: false, code: 'unknown', error: 'Не удалось прочитать комнату' }, 500);
  }
});
