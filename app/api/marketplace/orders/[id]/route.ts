import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { getInstall } from '@/lib/marketplace/entitlements';
import { findOrderById } from '@/lib/marketplace/orders';
import type { OrderStatusResponse } from '@/lib/marketplace/api-types';

/**
 * GET /api/marketplace/orders/[id] — статус заказа для экрана оплаты.
 *
 * Браузер не должен сам решать, что платёж прошёл: модалка только спрашивает
 * сервер, а сервер читает заказ, который обновляют вебхук и админская выдача.
 * Здесь же лежит срок доступа, чтобы шаг «Готово» показал реальную дату, а не
 * посчитанную на клиенте.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Params) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: 'Некорректный id заказа' }, { status: 400 });
  }

  try {
    const order = await findOrderById(id);
    if (!order || order.accountId !== account.id) {
      return NextResponse.json({ ok: false, error: 'Заказ не найден' }, { status: 404 });
    }

    const install = await getInstall(order.accountId, order.productId);

    const payload: OrderStatusResponse = {
      ok: true,
      order: {
        id: order.id,
        status: order.status,
        tier: order.tier,
        provider: order.provider,
        amountUsd: order.amountUsd,
        discountUsd: order.discountUsd,
        promoCode: order.promoCode,
        termDays: order.termDays,
        siteUrl: order.siteUrl,
        createdAt: order.createdAt,
        grantedAt: order.grantedAt,
        grantExpiresAt: order.grantExpiresAt,
      },
      install: install
        ? { status: install.status, expiresAt: install.expiresAt }
        : null,
    };

    const response = NextResponse.json(payload);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/marketplace/orders/[id]]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заказ' }, { status: 500 });
  }
}
