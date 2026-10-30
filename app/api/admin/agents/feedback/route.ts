import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { buildExecutivePrompt, generateAgentLesson } from '@/lib/agents/executive';
import * as store from '@/lib/agents/store';
import type { AgentLesson } from '@/lib/agents/types';

/**
 * POST /api/admin/agents/feedback — оценка отчёта человеком.
 *
 * 1 — «полезно»: только сохраняем оценку.
 * -1 — «плохо»: сохраняем оценку и запускаем рефлексию. Модель формулирует
 * одно правило, оно попадает в `agent_lessons` и в системный промпт следующих
 * запусков этого агента. Ошибка рефлексии не отменяет уже сохранённую оценку:
 * фидбек важнее, урок можно пересоздать повторной отрицательной оценкой.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const schema = z.object({
  runId: z.string().uuid('Некорректный id отчёта'),
  rating: z.union([z.literal(1), z.literal(-1)]),
  text: z.string().trim().max(2000).optional(),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Проверьте runId, rating и text',
      },
      { status: 400 },
    );
  }

  const { runId, rating } = parsed.data;
  const feedbackText = parsed.data.text?.trim() || null;

  const run = await store.getAgentRun(runId);
  if (!run) {
    return NextResponse.json({ ok: false, error: 'Отчёт не найден' }, { status: 404 });
  }

  const updated = await store.updateAgentRunFeedback(runId, rating, feedbackText);
  if (!updated) {
    return NextResponse.json({ ok: false, error: 'Отчёт не найден' }, { status: 404 });
  }

  let lesson: AgentLesson | null = null;
  let lessonError: string | null = null;

  if (rating === -1) {
    try {
      const agent = await store.getAgent(run.agentId);
      if (!agent) {
        lessonError = 'Агент отчёта не найден';
      } else {
        // «Оригинальный промпт» восстанавливаем из роли и задачи по умолчанию:
        // отдельно в `agent_runs` он не хранится, а без него рефлексии не хватает
        // контекста, что именно просили у модели.
        const tasks = await store.listTasks();
        const agentTasks = tasks.filter((row) => row.agentId === agent.id);
        const task =
          agentTasks.find(
            (row) =>
              typeof row.config.instruction === 'string' &&
              row.config.instruction.trim().length > 0,
          ) ??
          agentTasks[0] ??
          null;
        const prompt = buildExecutivePrompt(agent, task);

        lesson = await generateAgentLesson(
          agent.id,
          `${prompt.system}\n\n${prompt.user}`,
          run.outputText,
          feedbackText ?? '',
        );
      }
    } catch (error) {
      lessonError = error instanceof Error ? error.message.slice(0, 300) : 'Рефлексия не удалась';
      console.warn('[api/admin/agents/feedback] lesson failed:', lessonError);
    }
  }

  await logAdminAction({
    actor,
    action: rating === -1 ? 'agent.feedback_negative' : 'agent.feedback_positive',
    entityType: 'agent',
    entityId: run.agentId,
    details: {
      runId,
      rating,
      hasText: Boolean(feedbackText),
      lessonId: lesson?.id ?? null,
      lessonError,
    },
  });

  return NextResponse.json({ ok: true, run: updated, lesson, lessonError });
}
