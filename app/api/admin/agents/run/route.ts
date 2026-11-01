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
import {
  HUNTER_SLUG,
  OUTREACH_RUN_DEADLINE_MS,
  runOutreachAgent,
} from '@/lib/outreach/admin-run';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { storageMode } from '@/lib/store/supabase';

/**
 * POST /api/admin/agents/run — отчёт агента из карточки (Agent Command Center).
 *
 * Роут синхронный: ждёт модель, сохраняет `agent_runs` и отдаёт полный текст
 * отчёта. Никаких инструментов и побочных действий модель не получает —
 * только Markdown. «Ценность» карточки считается по успешным записям
 * `agent_runs` (value_generated = true).
 *
 * Исключение — `outreach-hunter`: его карточка запускает пакет черновиков
 * (несколько LLM-вызовов), поэтому роут держит запас по времени и уходит в
 * `lib/outreach/admin-run.ts` вместо `runAgentReport`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Запуск аутрича — тяжёлая операция с несколькими LLM-вызовами. Два таба или
 * два администратора не должны запускать один и тот же пайплайн параллельно:
 * дедупликация черновиков спасёт от дублей в очереди, но не от двойной оплаты
 * токенов. Это in-process lock, как `activeExecutions` у оркестратора; для
 * одного инстанса Render этого достаточно.
 */
const activeOutreachRuns = new Set<string>();

/**
 * Бриф «Разведчика выручки»: отрасль и город плюс необязательные факты.
 *
 * `icpCount` — проверенное человеком число клиентов. Если оно есть, промпт
 * запрещает модели «уточнять» его оценкой. `note` может содержать данные
 * клиента, поэтому в аудит уходит только длина, а не текст.
 */
const revenueScoutBriefSchema = z.object({
  industry: z.string().trim().min(2, 'Укажите отрасль').max(80),
  city: z.string().trim().min(2, 'Укажите город').max(80),
  icpCount: z.number().int().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(300).optional(),
});

const schema = z.object({
  agentId: z.string().uuid('Некорректный id агента'),
  /**
   * Тенант для клиентского агента (миграция 041): чей сайт и чью базу знаний
   * читать. Необязателен: без него агент отработает по fallback-сайту студии и
   * запишет предупреждение в лог — это отладочный режим, а не боевой запуск.
   */
  accountId: z.string().uuid('Некорректный accountId').optional(),
  /**
   * Бриф карточки «Разведчик выручки». Другие роли поле игнорируют; без брифа
   * роль честно скажет, что нужны отрасль и город (или возьмёт их из
   * инструкции — например, при запуске оркестратором).
   */
  brief: revenueScoutBriefSchema.optional(),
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
    /**
     * Аутрич — не «отчёт по роли», а пакет черновиков в Action Queue.
     *
     * Пайплайн живёт в `lib/outreach/hunter.ts`; здесь только проверка
     * готовности схемы, запуск с дедлайном и детерминированный summary в
     * `agent_runs.output_text`. `runAgentReport` не вызывается: иначе модель
     * написала бы обычный Markdown-отчёт и ничего не попало бы в очередь.
     */
    if (agent.slug === HUNTER_SLUG) {
      if (activeOutreachRuns.has(agent.id)) {
        return NextResponse.json(
          { ok: false, error: 'Аутрич уже выполняется. Дождитесь завершения текущего запуска.' },
          { status: 409 },
        );
      }

      activeOutreachRuns.add(agent.id);
      try {
        const mode = await storageMode();
        if (mode !== 'supabase') {
          return NextResponse.json(
            {
              ok: false,
              error:
                'Аутрич из админки работает только с Supabase: черновики должны попасть в Action Queue, а не в локальный файл. Задайте SUPABASE_URL и SUPABASE_SERVICE_KEY.',
            },
            { status: 503 },
          );
        }

        const schema = await checkOutreachSchema({ needDedupe: true });
        if (!schema.ok) {
          return NextResponse.json(
            {
              ok: false,
              error: `Схема аутрича не готова: ${schema.problems.join('; ')}`,
            },
            { status: 503 },
          );
        }

        const batch = await runOutreachAgent({
          agentId: agent.id,
          deadlineAt: Date.now() + OUTREACH_RUN_DEADLINE_MS,
        });

        /**
         * Пакет без единого созданного черновика, где были ошибки провайдера,
         * честно пишем как failed: иначе история показывала бы успех при
         * нескольких упавших проспектах. Отчёт всё равно отдаём в outputText,
         * чтобы админ видел причины.
         */
        const batchFailed = batch.result.created === 0 && batch.result.failed > 0;
        const run = await store.createAgentRun({
          agentId: agent.id,
          status: batchFailed ? 'failed' : 'success',
          outputText: batch.summary,
          // Новые черновики — это ценность запуска; «уже было» — не новая работа.
          valueGenerated: batch.result.created > 0,
          error: batchFailed ? batch.summary.slice(0, 2000) : null,
        });

        await logAdminAction({
          actor,
          action: 'agent.run',
          entityType: 'agent',
          entityId: agent.id,
          details: {
            runId: run.id,
            taskId: task?.id ?? null,
            valueGenerated: run.valueGenerated,
            outreach: batch.stats,
          },
        });

        return NextResponse.json({ ok: true, run, outreach: batch.stats });
      } finally {
        activeOutreachRuns.delete(agent.id);
      }
    }

    const report = await runAgentReport(agent, task, {
      accountId: parsed.data.accountId ?? null,
      brief: parsed.data.brief ?? null,
    });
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
        // Аудит skill-гайдов: какие методики включились и почему. Отдельной
        // колонки в `agent_runs` нет, а `admin_actions.details` уже хранит
        // разбор запуска — миграция ради одного поля не нужна.
        skills: report.skills ?? [],
        // Бриф разведки: отрасль и город не секрет, заметка может содержать
        // данные клиента — поэтому в журнал уходит только её длина.
        scout: parsed.data.brief
          ? {
              industry: parsed.data.brief.industry.slice(0, 80),
              city: parsed.data.brief.city.slice(0, 80),
              icpCount: parsed.data.brief.icpCount ?? null,
              noteChars: parsed.data.brief.note?.length ?? 0,
            }
          : null,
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
