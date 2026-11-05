import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { listCatalog } from '@/lib/marketplace/catalog';
import { listMarketplaceOrders } from '@/lib/marketplace/orders';
import type { MarketplaceOrderStatus } from '@/lib/marketplace/types';

/**
 * GET /api/admin/marketplace/orders — очередь заявок и покупок.
 *
 * Только чтение. Админ видит, что человек попросил, на каком тарифе, сколько
 * заплатил и что уже выдано. Суммы не пересчитываются здесь: они снапшот
 * заказа, а не текущая цена каталога.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES: readonly MarketplaceOrderStatus[] = [
  'requested',
  'pending_payment',
  'paid',
  'granted',
  'cancelled',
  'expired',
  'refunded',
];

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const requested = request.nextUrl.searchParams.get('status');
  const status =
    requested && (STATUSES as readonly string[]).includes(requested)
      ? (requested as MarketplaceOrderStatus)
      : undefined;

  try {
    const [orders, catalog] = await Promise.all([
      listMarketplaceOrders({ status, limit: 200 }),
      listCatalog({ includeDraft: true, includeInactive: true }).catch(() => []),
    ]);
    const titles = new Map(catalog.map((product) => [product.id, product.copy.ru.name]));

    const response = NextResponse.json({
      ok: true,
      orders: orders.map((order) => ({
        ...order,
        productTitle: titles.get(order.productId) ?? null,
      })),
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/marketplace/orders]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заказы' }, { status: 500 });
  }
}
