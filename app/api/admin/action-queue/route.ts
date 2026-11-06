import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { buildActionDiff } from '@/lib/agents/action-policy';
import {
  ACTION_STATUSES,
  MAX_FINANCIAL_REPORT,
  MIN_FINANCIAL_REPORT,
  isActionStatus,
  parseActionPayload,
  type ActionStatus,
  type FinancialModelActionPayload,
} from '@/lib/agents/action-types';
import * as store from '@/lib/agents/store';
import {
  executeAction,
  listActionQueue,
  rejectAction,
  type ActionErrorCode,
  type ActionExecution,
} from '@/lib/agents/tools/action-tools';

/**
 * /api/admin/action-queue — очередь черновиков агентов.
 *
 * GET   — список черновиков (по умолчанию `pending`), свежие сверху;
 * POST  — решение человека: `approve` исполняет `executeAction` (отправка в
 *         Telegram или запись базы знаний), `reject` помечает черновик
 *         отклонённым. Никакого свободного текста из тела не отправляется:
 *         исполнитель берёт payload из базы и валидирует его заново.
 * PATCH — правка черновика финансовой модели до Approve (миграция 098).
 *
 * Почему PATCH, а не «approve с новым текстом»: подпись и редактирование —
 * разные решения. Если бы Approve принимал текст, партнёр мог бы подписать
 * документ, которого не видел, — а это и есть failure mode HITL. Здесь текст
 * сначала сохраняется отдельным действием (и попадает в аудит), и только потом
 * человек нажимает Approve на том, что видит.
 *
 * Авторизация — HttpOnly-кука `admin_token`, как у остальных /api/admin/*.
 * Роуты пишут данные, поэтому проверка стоит первой строкой обработчика.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const decideSchema = z.object({
  id: z.string().uuid('Некорректный id действия'),
  decision: z.enum(['approve', 'reject']),
  /** Причина отклонения: только для аудита и уроков роли, клиенту не уходит. */
  reason: z.string().trim().max(500, 'Причина — не длиннее 500 символов').optional(),
});

/** HTTP-код по коду ошибки исполнителя. */
function statusFor(code: ActionErrorCode): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'NOT_PENDING':
      return 409;
    case 'INVALID_PAYLOAD':
      return 422;
    case 'CHANNEL_NOT_CONFIGURED':
      return 503;
    case 'EXECUTION_FAILED':
      return 502;
    // Машинный актор не может одобрять/отклонять: это нарушение HITL, а не
    // конфликт состояния.
    case 'NOT_HUMAN':
      return 403;
    case 'POLICY_BLOCKED':
      return 403;
  }
}

function failureResponse(result: Extract<ActionExecution, { ok: false }>) {
  return NextResponse.json(
    {
      ok: false,
      error: result.error,
      code: result.code,
      action: result.action ?? null,
    },
    { status: statusFor(result.code) },
  );
}

/** GET /api/admin/action-queue?status=pending — { ok, actions }. */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const rawStatus = request.nextUrl.searchParams.get('status');
  let status: ActionStatus | undefined;
  if (rawStatus !== null && rawStatus !== '') {
    if (!isActionStatus(rawStatus)) {
      return NextResponse.json(
        { ok: false, error: `status должен быть одним из: ${ACTION_STATUSES.join(', ')}` },
        { status: 400 },
      );
    }
    status = rawStatus;
  }

  try {
    const actions = await listActionQueue(status);
    const response = NextResponse.json({ ok: true, actions });
    // Очередь меняется после каждого решения — кэшировать нельзя.
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/action-queue] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить очередь' }, { status: 500 });
  }
}

/** POST /api/admin/action-queue — { id, decision, reason? }. */
export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = decideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте id и решение' },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.decision === 'approve') {
      const result = await executeAction(parsed.data.id, actor);
      if (!result.ok) return failureResponse(result);
      return NextResponse.json({ ok: true, action: result.action });
    }

    const result = await rejectAction(parsed.data.id, actor, parsed.data.reason);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ ok: true, action: result.action });
  } catch (error) {
    console.warn(
      '[api/admin/action-queue] decision failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось обработать действие' }, { status: 500 });
  }
}

/**
 * Правка черновика финансовой модели до Approve.
 *
 * Разрешено ровно одно поле — `report`: это единственный текст, который партнёр
 * подписывает. Бизнес, валюта и горизонт меняются новым прогоном роли: правка
 * шапки модели в очереди рассинхронизировала бы её с таблицами P&L и Cash Flow,
 * которые посчитаны моделью под другой горизонт. Если нужно поменять вводные —
 * это новый запуск, а не редактирование результата.
 *
 * Черновики других видов правке не подлежат: `send_telegram` и `send_email`
 * уходят клиенту, и «поправить текст в очереди» означало бы обойти проверку
 * payload, которая стоит в исполнителе.
 */
const editSchema = z.object({
  id: z.string().uuid('Некорректный id действия'),
  report: z
    .string()
    .trim()
    .min(MIN_FINANCIAL_REPORT, 'Черновик слишком короткий — это уже не модель')
    .max(MAX_FINANCIAL_REPORT, 'Черновик финансовой модели слишком длинный'),
});

/** PATCH /api/admin/action-queue — { id, report }. */
export async function PATCH(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = editSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте черновик' },
      { status: 400 },
    );
  }

  try {
    const draft = await store.getActionDraft(parsed.data.id);
    if (!draft) {
      return NextResponse.json({ ok: false, error: 'Черновик не найден' }, { status: 404 });
    }
    if (draft.status !== 'pending') {
      return NextResponse.json({ ok: false, error: 'Действие уже обработано' }, { status: 409 });
    }
    if (draft.actionType !== 'publish_financial_model') {
      return NextResponse.json(
        { ok: false, error: 'Этот вид черновика не редактируется' },
        { status: 422 },
      );
    }

    /*
     * Payload пересобирается и валидируется целиком, а не патчится полем: в
     * JSONB могли остаться поля прошлой версии схемы. Правим только `report`.
     */
    const current = parseActionPayload(draft.actionType, draft.payload);
    if (!current.ok || current.payload.kind !== 'publish_financial_model') {
      return NextResponse.json(
        { ok: false, error: `Некорректные данные: ${current.ok ? 'чужой вид действия' : current.error}` },
        { status: 422 },
      );
    }

    const payload: FinancialModelActionPayload = {
      ...(current.payload as FinancialModelActionPayload),
      report: parsed.data.report,
    };
    const checked = parseActionPayload(draft.actionType, payload);
    if (!checked.ok) {
      return NextResponse.json(
        { ok: false, error: `Некорректные данные: ${checked.error}` },
        { status: 422 },
      );
    }

    const updated = await store.updateActionDraft(draft.id, {
      payload: checked.payload,
      // diff пересчитывается: превью в карточке должно показывать правку
      // партнёра, а не исходный текст модели.
      diff: buildActionDiff(draft.actionType, checked.payload),
    });
    if (!updated) {
      return NextResponse.json({ ok: false, error: 'Черновик не найден' }, { status: 404 });
    }

    await logAdminAction({
      actor,
      action: 'action.draft_edited',
      entityType: 'agent',
      entityId: draft.agentId,
      // Текст модели в журнал не пишем: правок может быть много, а в
      // `admin_actions` достаточно факта и длины. Сам текст остаётся в payload
      // и в журнале одобрения (`financial.model.approved`).
      details: {
        draftId: draft.id,
        actionType: draft.actionType,
        reportChars: payload.report.length,
      },
    });

    return NextResponse.json({ ok: true, action: updated });
  } catch (error) {
    console.warn(
      '[api/admin/action-queue] draft edit failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось сохранить черновик' }, { status: 500 });
  }
}
