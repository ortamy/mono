import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { grantMarketplaceOrder } from '@/lib/marketplace/activate';
import { findOrderById } from '@/lib/marketplace/orders';

/**
 * POST /api/admin/marketplace/orders/[id]/grant — выдать доступ по заявке.
 *
 * Действие денежное и необратимое (доступ + запись в книгу), поэтому:
 *   • админ-сессия обязательна;
 *   • id заказа — только из URL, accountId не принимается из тела;
 *   • выдача идемпотентна: повторный вызов на granted вернёт duplicate, а не
 *     продлит срок второй раз;
 *   • срок фиксируется до записи доступа (claimGrantExpiry), чтобы ретрай не
 *     добавил ещё один период.
 *
 * `recordPayment` по умолчанию false: ручная выдача может быть комп-доступом.
 * Для оплаченного счёта админ ставит true и заполняет paidAt/method.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const schema = z.object({
  recordPayment: z.boolean().optional().default(false),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата должна быть в формате YYYY-MM-DD')
    .optional(),
  method: z.enum(['bank_transfer', 'cash', 'card', 'crypto', 'other']).optional(),
});

export async function POST(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!isAdminRequest(request) || !actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: 'Некорректный id заказа' }, { status: 400 });
  }

  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные выдачи' },
      { status: 400 },
    );
  }

  try {
    const order = await findOrderById(id);
    if (!order) {
      return NextResponse.json({ ok: false, error: 'Заказ не найден' }, { status: 404 });
    }

    const result = await grantMarketplaceOrder({
      orderId: id,
      actor,
      recordPayment: parsed.data.recordPayment,
      paidAt: parsed.data.paidAt
        ? `${parsed.data.paidAt}T00:00:00.000Z`
        : new Date().toISOString(),
      method: parsed.data.method,
      system: false,
    });

    const response = NextResponse.json({
      ok: true,
      status: result.status,
      order: result.order,
      install: result.install,
      paymentId: result.paymentId,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/marketplace/orders/grant]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось выдать доступ' },
      { status: 500 },
    );
  }
}
