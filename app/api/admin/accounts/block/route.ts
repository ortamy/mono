import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { AccountError, accountById, setAccountBlocked } from '@/lib/accounts/server';

/**
 * POST /api/admin/accounts/block — административная блокировка клиента.
 *
 * Зачем отдельная мера, если есть `widgetEnabled`: выключатель в кабинете —
 * решение самого клиента, и снять его он волен в любой момент. Блокировка —
 * решение администратора: неплательщик или нарушитель не должны «включиться
 * обратно» галочкой в настройках.
 *
 * Что блокируется: виджет (`/api/widget/chat` отвечает 403). Кабинет остаётся
 * доступным — клиент должен видеть причину, оплатить и попросить разблокировку.
 *
 * Причина обязательна при блокировке: «заблокирован» без объяснения не даёт
 * клиенту ни одного следующего шага.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  blocked: z.boolean(),
  reason: z.string().trim().max(300).optional(),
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      { status: 400 },
    );
  }

  const { accountId, blocked, reason } = parsed.data;

  if (blocked && !reason?.trim()) {
    return NextResponse.json(
      { ok: false, error: 'Укажите причину блокировки — клиент должен понимать, что произошло' },
      { status: 400 },
    );
  }

  try {
    const existing = await accountById(accountId);
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    const account = await setAccountBlocked(accountId, blocked, reason ?? '');

    await logAdminAction({
      actor,
      action: blocked ? 'account_blocked' : 'account_unblocked',
      entityType: 'account',
      entityId: accountId,
      details: {
        email: account.email,
        reason: blocked ? reason ?? '' : '',
        previousReason: existing.blockedReason ?? '',
      },
    });

    const response = NextResponse.json({ ok: true, account });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/admin/accounts/block]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось изменить блокировку' }, { status: 500 });
  }
}
