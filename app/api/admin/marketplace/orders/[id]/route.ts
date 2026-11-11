import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { accountById } from '@/lib/accounts/server';
import { findOrderById } from '@/lib/marketplace/orders';

/**
 * GET /api/admin/marketplace/orders/[id] — lookup заказа для модалки AEO-запуска.
 *
 * Зачем отдельный роут: админ вводит `order_id` из Telegram, и система должна
 * сама показать сайт/email/статус, а не заставлять копировать UUID аккаунта.
 * Источник владельца — `orders.account_id`; JOIN к `entitlements` не нужен.
 *
 * Только чтение и только админ. Секретов не отдаёт: id, email, название,
 * статус заказа, сайт и сумма.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: 'Некорректный id заказа' }, { status: 400 });
  }

  try {
    const order = await findOrderById(id);
    if (!order) {
      return NextResponse.json({ ok: false, error: 'Заказ не найден' }, { status: 404 });
    }

    const account = await accountById(order.accountId).catch(() => null);

    const response = NextResponse.json({
      ok: true,
      order: {
        id: order.id,
        accountId: order.accountId,
        skuId: order.skuId ?? null,
        status: order.status,
        siteUrl: order.siteUrl,
        amountUsd: order.amountUsd,
        tier: order.tier,
        createdAt: order.createdAt,
        paidAt: order.paidAt,
        grantedAt: order.grantedAt,
      },
      account: account
        ? {
            id: account.id,
            email: account.email,
            clinicName: account.clinicName,
          }
        : null,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/marketplace/orders/[id]]',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать заказ' },
      { status: 500 },
    );
  }
}
