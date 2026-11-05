import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { grantMarketplaceOrder } from '@/lib/marketplace/activate';
import { getCatalogItemById } from '@/lib/marketplace/catalog';
import { createMarketplaceOrder } from '@/lib/marketplace/orders';

/**
 * POST /api/admin/marketplace/installations — прямая выдача доступа без заявки.
 *
 * Нужна для двух честных сценариев:
 *   • комп-доступ / тестовый аккаунт (source = admin);
 *   • клиент оплатил вне системы, и админ выдаёт агента вручную.
 *
 * Это не обход оплаты: роут закрыт админ-сессией, создаёт заказ с provider
 * 'manual' и amount 0, а вся выдача идёт через тот же grant, что и вебхук.
 * Поэтому повторный вызов не продлевает срок второй раз.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  productId: z.string().uuid('Некорректный id товара'),
  tier: z.enum(['standard', 'mindful', 'super-smart']),
  /** Переопределение срока; по умолчанию — срок тарифа. */
  termDays: z.number().int().min(1).max(3650).optional(),
  note: z.string().trim().max(1000).optional(),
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

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные выдачи' },
      { status: 400 },
    );
  }

  try {
    const product = await getCatalogItemById(parsed.data.productId, {
      includeDraft: true,
      includeInactive: true,
    });
    if (!product) {
      return NextResponse.json({ ok: false, error: 'Товар не найден' }, { status: 404 });
    }
    const tierOffer = product.tiers.find((tier) => tier.tier === parsed.data.tier);
    if (!tierOffer) {
      return NextResponse.json({ ok: false, error: 'Тариф не найден' }, { status: 404 });
    }

    const created = await createMarketplaceOrder({
      accountId: parsed.data.accountId,
      productId: product.id,
      tier: parsed.data.tier,
      status: 'requested',
      provider: 'manual',
      amountUsd: 0,
      termDays: parsed.data.termDays ?? tierOffer.termDays,
      note: parsed.data.note,
    });

    const granted = await grantMarketplaceOrder({
      orderId: created.order.id,
      actor,
      recordPayment: false,
      system: false,
    });

    const response = NextResponse.json({
      ok: true,
      status: granted.status,
      order: granted.order,
      install: granted.install,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/marketplace/installations]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось выдать доступ' }, { status: 500 });
  }
}
