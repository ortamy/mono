import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { ACTION_STATUSES, isActionStatus, type ActionStatus } from '@/lib/agents/action-types';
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
 * GET  — список черновиков (по умолчанию `pending`), свежие сверху;
 * POST — решение человека: `approve` исполняет `executeAction` (отправка в
 *        Telegram или запись базы знаний), `reject` помечает черновик
 *        отклонённым. Никакого свободного текста из тела не отправляется:
 *        исполнитель берёт payload из базы и валидирует его заново.
 *
 * Почему POST, а не PATCH: это не «правка строки», а команда, у которой есть
 * побочный эффект (сообщение клиенту). Отдельный метод делает намерение
 * явным и не даёт случайно переиспользовать роут для редактирования.
 *
 * Авторизация — HttpOnly-кука `admin_token`, как у остальных /api/admin/*.
 * Роут пишет данные, поэтому проверка стоит первой строкой обработчика.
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
