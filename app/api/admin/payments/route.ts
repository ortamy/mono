import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { AdminOrderStoreError, listAdminOrders } from '@/lib/admin/orders';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { listCatalog } from '@/lib/marketplace/catalog';
import {
  ADMIN_ORDER_STATUSES,
  type AdminOrderRow,
  type AdminOrderSummary,
} from '@/lib/admin/types';

/**
 * POST /api/admin/payments — книга заказов для вкладки «Платежи».
 *
 * После Большого взрыва единственная книга денег — `orders` (миграция 106):
 * `payments`, `payment_intents` и `marketplace_orders` удалены. Роут читает
 * заказы через `lib/admin/orders`, поэтому вкладка открывается без ошибок и
 * после удаления старых таблиц.
 *
 * Имя клиента и название товара подставляются здесь, а не в сторе: стор заказов
 * намеренно не знает про аккаунты и каталог — он знает только деньги.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  /** 0 — всё время. Ограничено сверху: больше года админке не нужно. */
  days: z.number().int().min(0).max(366).optional(),
  accountId: z.string().uuid().optional(),
  status: z.enum(ADMIN_ORDER_STATUSES).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400 },
    );
  }

  try {
    const [result, accounts, catalog] = await Promise.all([
      listAdminOrders(parsed.data),
      listAccountsForAdmin(),
      listCatalog({ includeDraft: true, includeInactive: true }).catch(() => []),
    ]);

    const byId = new Map(accounts.map((account) => [account.id, account]));
    const productTitles = new Map(catalog.map((product) => [product.id, product.copy.ru.name]));

    const orders: AdminOrderRow[] = result.orders.map((order) => {
      const account = order.accountId ? byId.get(order.accountId) : undefined;
      return {
        ...order,
        accountEmail: account?.email ?? '',
        accountName: account?.clinicName ?? '',
        productTitle: order.productId ? (productTitles.get(order.productId) ?? null) : null,
      };
    });

    const summary: AdminOrderSummary = result.summary;

    const response = NextResponse.json({ ok: true, orders, summary });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AdminOrderStoreError) {
      // MISSING_TABLE — не 500 «что-то сломалось», а конкретное действие:
      // применить миграцию 106. UI покажет текст как есть.
      console.error('[api/admin/payments]', error.message);
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.code === 'MISSING_TABLE' ? 503 : 500 },
      );
    }

    console.error('[api/admin/payments]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заказы' }, { status: 500 });
  }
}
