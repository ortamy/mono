import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { getCatalogItemBySlug } from '@/lib/marketplace/catalog';
import {
  buildItemsSnapshot,
  bundleOwnershipConflict,
  ownBundleInstall,
  validateBundleItems,
} from '@/lib/marketplace/bundle';
import { listInstalls } from '@/lib/marketplace/entitlements';
import {
  createMarketplaceOrder,
  listMarketplaceOrders,
  MarketplaceOrderStoreError,
} from '@/lib/marketplace/orders';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/marketplace/orders — заявка на подключение агента.
 *
 * MVP без оплаты: заказ создаётся в `requested`, админ выдаёт доступ в
 * /admin/marketplace. Цена и срок — снапшот тарифа на момент заявки; клиент не
 * присылает сумму. `accountId` берётся из сессии, не из тела.
 *
 * Повторный клик идемпотентен: открытый заказ на тот же продукт/тариф
 * возвращается, а не создаёт второй.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  productSlug: z.string().trim().min(2).max(64),
  tier: z.enum(['standard', 'mindful', 'super-smart']),
  note: z.string().trim().max(500).optional(),
});

const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 20 };

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const limit = await checkRateLimit(`marketplace-order:${account.id}`, RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много заявок подряд — попробуйте позже' },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте тариф' },
      { status: 400 },
    );
  }

  try {
    // Публичная карточка: live + активный тариф. Черновик/архив не продаём.
    const product = await getCatalogItemBySlug(parsed.data.productSlug);
    if (!product) {
      return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 404 });
    }

    const isBundle = product.kind === 'bundle';

    // Карточка без runtime-роли — «скоро», а не товар: заявку не принимаем.
    // У связки роли нет по определению: её проверку заменяет состав и цена.
    if (!isBundle && !product.agentId && !product.agentSlug) {
      return NextResponse.json(
        { ok: false, error: 'Агент ещё не подключён к исполнению' },
        { status: 409 },
      );
    }

    const tier = product.tiers.find((item) => item.tier === parsed.data.tier);
    if (!tier) {
      return NextResponse.json({ ok: false, error: 'Тариф не найден' }, { status: 404 });
    }

    let itemsSnapshot: ReturnType<typeof buildItemsSnapshot> | null = null;

    if (isBundle) {
      const validation = validateBundleItems(product.bundleItems ?? []);
      if (!validation.ok) {
        return NextResponse.json(
          {
            ok: false,
            code: 'BUNDLE_NOT_READY',
            reason: validation.reason,
            error: 'Состав связки не готов к продаже',
          },
          { status: 409 },
        );
      }
      if (tier.priceUsd <= 0) {
        return NextResponse.json(
          { ok: false, code: 'PRODUCT_UNAVAILABLE', error: 'Цена связки не утверждена' },
          { status: 409 },
        );
      }

      /*
       * Правило D11: активный компонент блокирует покупку связки. Проверяем
       * здесь, до создания заказа: иначе останется мёртвый заказ, который
       * нельзя выдать, но можно оплатить.
       */
      const installs = await listInstalls(account.id);

      const activeBundle = ownBundleInstall(installs, product.id);
      if (activeBundle) {
        return NextResponse.json(
          {
            ok: false,
            code: 'BUNDLE_ALREADY_ACTIVE',
            error: 'Связка уже активна',
            expiresAt: activeBundle.expiresAt,
          },
          { status: 409 },
        );
      }

      const conflict = bundleOwnershipConflict(installs, validation.items);
      if (conflict) {
        return NextResponse.json(
          {
            ok: false,
            code: 'BUNDLE_COMPONENT_ACTIVE',
            error: `В связке уже есть активный агент: ${conflict.slug}`,
            components: [conflict],
          },
          { status: 409 },
        );
      }

      itemsSnapshot = buildItemsSnapshot(validation.items, tier.tier);
    }

    const { order, reused } = await createMarketplaceOrder({
      accountId: account.id,
      productId: product.id,
      tier: tier.tier,
      status: 'requested',
      provider: 'manual',
      amountUsd: tier.priceUsd,
      termDays: tier.termDays,
      note: parsed.data.note,
      itemsSnapshot,
    });

    const response = NextResponse.json({
      ok: true,
      reused,
      order: {
        id: order.id,
        status: order.status,
        tier: order.tier,
        amountUsd: order.amountUsd,
        termDays: order.termDays,
        createdAt: order.createdAt,
        /*
         * Способ уже выставленного счёта. Клиент закрыл модалку на экране
         * оплаты и вернулся: без этих полей он снова выбрал бы крипту и
         * получил 409 «по заказу уже выставлен ручной счёт».
         */
        provider: order.provider,
        pending: Boolean(order.paymentIntentId || order.providerPaymentId),
      },
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof MarketplaceOrderStoreError && error.code === 'MISSING_TABLE') {
      return NextResponse.json(
        { ok: false, error: 'Маркетплейс ещё не настроен: примените миграцию 080' },
        { status: 503 },
      );
    }
    console.error(
      '[api/marketplace/orders] create failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось создать заявку' }, { status: 500 });
  }
}

/** GET — свои заявки: кабинет показывает, что уже запрошено/выдано. */
export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const orders = await listMarketplaceOrders({ accountId: account.id, limit: 100 });
    const response = NextResponse.json({
      ok: true,
      orders: orders.map((order) => ({
        id: order.id,
        productId: order.productId,
        tier: order.tier,
        status: order.status,
        amountUsd: order.amountUsd,
        termDays: order.termDays,
        createdAt: order.createdAt,
        grantedAt: order.grantedAt,
      })),
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/marketplace/orders] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заявки' }, { status: 500 });
  }
}
