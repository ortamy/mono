import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  actionTypeForLifecycleAgent,
  isLifecycleAgentSlug,
  MAX_ACTION_TEXT,
  type AgentDraft,
} from '@/lib/agents/action-types';
import { runAgentReport } from '@/lib/agents/executive';
import * as store from '@/lib/agents/store';
import { draftAction } from '@/lib/agents/tools/action-tools';

/**
 * POST /api/admin/agents/run — отчёт агента из карточки (Agent Command Center).
 *
 * Роут синхронный: ждёт модель, сохраняет `agent_runs` и отдаёт полный текст
 * отчёта. Никаких инструментов и побочных действий модель не получает —
 * только Markdown. «Ценность» карточки считается по успешным записям
 * `agent_runs` (value_generated = true).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const schema = z.object({
  agentId: z.string().uuid('Некорректный id агента'),
  /**
   * Тенант для клиентского агента (миграция 041): чей сайт и чью базу знаний
   * читать. Необязателен: без него агент отработает по fallback-сайту студии и
   * запишет предупреждение в лог — это отладочный режим, а не боевой запуск.
   */
  accountId: z.string().uuid('Некорректный accountId').optional(),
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте agentId' },
      { status: 400 },
    );
  }

  const agent = await store.getAgent(parsed.data.agentId);
  if (!agent) {
    return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 404 });
  }

  // «Системный промпт» агента живёт в его задаче по умолчанию: название и
  // config.instruction. Если у агента несколько задач, предпочитаем ту, где
  // инструкция действительно заполнена. Задачи нет — остаётся роль из описания.
  const tasks = await store.listTasks();
  const agentTasks = tasks.filter((row) => row.agentId === agent.id);
  const task =
    agentTasks.find(
      (row) => typeof row.config.instruction === 'string' && row.config.instruction.trim().length > 0,
    ) ??
    agentTasks[0] ??
    null;

  try {
    const report = await runAgentReport(agent, task, { accountId: parsed.data.accountId ?? null });
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: report.text,
      valueGenerated: report.text.trim().length > 0,
      error: null,
    });

    /**
     * Агент жизненного цикла не отправляет сообщение сам: его ответ — черновик
     * для очереди действий. Отправка произойдёт только после одобрения
     * человеком через /api/admin/action-queue (executeAction).
     *
     * Ошибка записи черновика не отменяет отчёт: run уже сохранён, и
     * пользователь должен увидеть текст.
     */
    let draft: AgentDraft | null = null;
    if (isLifecycleAgentSlug(agent.slug) && report.text.trim().length > 0) {
      try {
        draft = await draftAction(
          agent.id,
          report.targetAccountId ?? null,
          actionTypeForLifecycleAgent(agent.slug),
          {
            kind: 'send_telegram',
            text: report.text.trim().slice(0, MAX_ACTION_TEXT),
          },
        );
      } catch (draftError) {
        console.warn(
          '[api/admin/agents/run] draft create failed:',
          draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
        );
      }
    }

    await logAdminAction({
      actor,
      action: 'agent.run',
      entityType: 'agent',
      entityId: agent.id,
      details: {
        runId: run.id,
        provider: report.provider,
        taskId: task?.id ?? null,
        accountId: report.targetAccountId ?? parsed.data.accountId ?? null,
        draftId: draft?.id ?? null,
        valueGenerated: run.valueGenerated,
      },
    });

    return NextResponse.json({ ok: true, run, draft });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить агента';
    console.error('[api/admin/agents/run]', message.slice(0, 300));

    // Failed-run пишем best-effort: ошибка записи не должна маскировать причину.
    try {
      const failed = await store.createAgentRun({
        agentId: agent.id,
        status: 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
      });
      await logAdminAction({
        actor,
        action: 'agent.run_failed',
        entityType: 'agent',
        entityId: agent.id,
        details: {
          runId: failed.id,
          taskId: task?.id ?? null,
          error: message.slice(0, 300),
        },
      });
    } catch (writeError) {
      console.warn(
        '[api/admin/agents/run] failed run write:',
        writeError instanceof Error ? writeError.message : writeError,
      );
    }

    return NextResponse.json(
      {
        ok: false,
        // Текст провайдера полезен админу («insufficient credits»), но полный
        // ответ OpenRouter бывает на килобайты — обрезаем.
        error: `Запуск не удался: ${message.slice(0, 200)}`,
      },
      { status: 502 },
    );
  }
}
