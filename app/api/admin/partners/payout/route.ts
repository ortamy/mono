import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { PartnerError, listPartnersForAdmin, markPartnerPaid } from '@/lib/partners/server';

/**
 * POST /api/admin/partners/payout — «Отметить как выплачено».
 *
 * Действие денежное, поэтому: админ-сессия обязательна, id партнёра — только из
 * тела с валидацией UUID, все неоплаченные комиссии помечаются paid, баланс
 * обнуляется, в audit log пишется сумма. Сумма возвращается в ответе, чтобы
 * админка показала «выплачено N GEL», а не молча обновила таблицу.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  partnerId: z.string().uuid('Некорректный id партнёра'),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!isAdminRequest(request) || !actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Некорректный партнёр' },
      { status: 400 },
    );
  }

  try {
    const { paid } = await markPartnerPaid(parsed.data.partnerId);
    const snapshot = await listPartnersForAdmin();

    await logAdminAction({
      actor,
      action: 'partner_paid',
      entityType: 'partner',
      entityId: parsed.data.partnerId,
      details: { amount: paid, currency: 'GEL' },
    });

    const response = NextResponse.json({ ok: true, paid, snapshot });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof PartnerError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/admin/partners/payout]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось отметить выплату' }, { status: 500 });
  }
}
