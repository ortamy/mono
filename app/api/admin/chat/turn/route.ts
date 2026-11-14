import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  AdminChatBudgetError,
  AdminChatLlmError,
  AdminChatRepeatLimitError,
  AdminChatRunLimitError,
  AdminChatStoreError,
  ADMIN_CHAT_HISTORY_LIMIT,
  ADMIN_CHAT_MAX_MESSAGE_CHARS,
  ADMIN_CHAT_MAX_PARTICIPANTS,
  appendAdminChatMessage,
  assertDiscussionContinueAllowed,
  chooseNextSpeaker,
  isDiscussionTrigger,
  listChatPersonas,
  mentionInText,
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
 *   • `duo` (в UI «Команда», 2–3 агента) — `text` добавляет твою реплику и
 *     просит ответить последнего говорившего или явного адресата; без `text`
 *     и с `continue: true` — следующий ход автообмена по round-robin.
 *
 * Автообмен запускает клиент, но потолок живёт здесь: шесть реплик агентов
 * подряд без человека, затем 409 `run_limit`. Вторая вкладка и кривой скрипт
 * не обойдут лимит, потому что счёт идёт по истории, а не по состоянию клиента.
 * Детектор повторов (Jaccard > 0,8) — тоже серверный: `repeat_limit`.
 *
 * Роутер детерминированный (см. `chooseNextSpeaker`): никакой LLM не решает,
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
    /** Явный адресат в команде: слаг участника. */
    targetSlug: z.string().trim().min(1).max(80).optional(),
    /** Автоход команды без реплики человека. */
    continue: z.boolean().optional(),
    /** Исключённые из дискуссии агенты (localStorage клиента, без БД). */
    exclude: z
      .array(z.string().trim().min(1).max(80))
      .max(ADMIN_CHAT_MAX_PARTICIPANTS)
      .optional(),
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
  const excluded = parsed.data.exclude ?? [];

  try {
    const thread = await readAdminChatThread(parsed.data.threadId);
    if (!thread) {
      return noStore({ ok: false, code: 'thread_not_found', error: 'Комната не найдена' }, 404);
    }

    if (thread.mode === 'direct') {
      if (wantContinue) {
        return noStore(
          { ok: false, code: 'continue_direct', error: 'Автообмен доступен только в комнате команды.' },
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

      const historyBefore = await readAdminChatMessages(thread.id, ADMIN_CHAT_HISTORY_LIMIT);

      let speakerSlug: string | null = null;
      if (thread.mode === 'duo') {
        if (
          thread.participants.length < 2 ||
          thread.participants.length > ADMIN_CHAT_MAX_PARTICIPANTS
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

        if (wantContinue) assertDiscussionContinueAllowed(historyBefore);

        const requested = wantContinue
          ? parsed.data.targetSlug ?? null
          : parsed.data.targetSlug ?? mentionInText(text, thread.participants);

        speakerSlug = chooseNextSpeaker({
          participants: thread.participants,
          history: historyBefore,
          requestedSlug: requested,
          excluded,
          messageText: text ?? null,
          mode: wantContinue ? 'continue' : 'reply',
        });

        if (!speakerSlug) {
          return noStore(
            {
              ok: false,
              code: 'duo_participants',
              error: 'Все агенты исключены из дискуссии: верните хотя бы одного.',
            },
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

      const suggestPlay = Boolean(
        text && thread.mode === 'duo' && !wantContinue && isDiscussionTrigger(text),
      );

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
          /** Клиент запускает Play на 3 реплики всего: этот ответ уже первый. */
          suggestPlay,
          playTurns: suggestPlay ? 3 : 0,
        },
      });
    } catch (error) {
      if (error instanceof AdminChatStoreError) {
        return noStore({ ok: false, code: 'store', error: error.message }, 503);
      }
      if (error instanceof AdminChatBudgetError) {
        return noStore({ ok: false, code: 'budget', error: error.message }, 429);
      }
      if (error instanceof AdminChatRunLimitError) {
        return noStore({ ok: false, code: 'run_limit', error: error.message }, 409);
      }
      if (error instanceof AdminChatRepeatLimitError) {
        return noStore({ ok: false, code: 'repeat_limit', error: error.message }, 409);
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
