import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { isStubAgent } from '@/lib/agents/types';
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
import { getAccessSnapshot, getSubscription, isSubscriptionLive } from '@/lib/marketplace/subscriptions';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import { isAgentOpsPlanSku } from '@/lib/agentops/plans';
import { assertPublicHttpUrl, IntegrationUrlError } from '@/lib/integrations/url-policy';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/marketplace/orders — создать заказ в единой книге `orders`.
 *
 * После Большого взрыва здесь три разных входа:
 *   • подписка Agent OS (`kind='subscription'`, SKU `os-base`) — её можно купить
 *     без активной ОС; второй живой период не создаётся;
 *   • агент/связка (`kind='agent'|'bundle'`) — только с живой ОС. Проверка идёт
 *     через Postgres-функцию `account_access_snapshot` (108), а не через
 *     `accounts.plan`: после 105 этого поля нет;
 *   • разовый товар (`isOneTimeProduct`, сейчас AEO-аудитор) — платят за отчёт,
 *     ОС не нужна; блокировка аккаунта закрывает покупку и здесь.
 *
 * Цена и срок — снапшот тарифа на момент заказа; клиент не присылает сумму.
 * `accountId` берётся из сессии.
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
  /**
   * Сайт из сканера в карточке. Принимаем только для разового товара: у
   * подписки/агента сайт — не часть заказа, и хранить его там нечего.
   */
  siteUrl: z.string().trim().max(500).optional(),
});

/**
 * Публичный адрес сайта для разового отчёта.
 *
 * Повторяем политику сканера: «clinic.ge» → https, hash отбрасываем, приватные
 * и односоставные хосты запрещаем. Клиент уже прошёл эту проверку в виджете,
 * но сервер не доверяет браузеру — в заказ должен попасть только публичный URL.
 */
function publicSiteUrl(raw: string): string {
  const normalized = normalizeAuditUrl(raw);
  assertPublicHttpUrl(normalized);
  return normalized;
}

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

    /*
     * Заглушка — опубликованная карточка без рантайма (`STUB_AGENT_SLUGS`,
     * миграция 118). Она `live` и с ценой, поэтому обычные проверки ниже её не
     * остановили бы. Гейт стоит до создания заказа: иначе появился бы мёртвый
     * заказ, который нельзя выдать, но можно оплатить.
     */
    if (isStubAgent(product.slug)) {
      return NextResponse.json(
        {
          ok: false,
          code: 'STUB_NOT_SELLABLE',
          error: 'Агент в разработке — купить его пока нельзя',
        },
        { status: 409 },
      );
    }

    const isSubscription = product.kind === 'subscription';
    const isBundle = product.kind === 'bundle';
    /** Разовый товар: заказ создаётся и без живой Agent OS. */
    const oneTime = isOneTimeProduct(product.slug);
    /**
     * AgentOps-тариф — самостоятельная подписка, как и разовый товар: он не
     * открывает кабинет Agent OS и не должен требовать её покупки. Иначе
     * клиент, который пришёл именно за AgentOps, упирался бы в OS_REQUIRED.
     */
    const standalonePlan = isAgentOpsPlanSku(product.slug);

    /*
     * Сайт принимаем только у разового товара. Для остальных SKU поле
     * игнорируем: это не их контракт, а молчаливое сохранение чужого URL
     * превратило бы `orders` в свалку.
     */
    let siteUrl: string | null = null;
    if (oneTime && parsed.data.siteUrl) {
      try {
        siteUrl = publicSiteUrl(parsed.data.siteUrl);
      } catch (error) {
        const message =
          error instanceof IntegrationUrlError
            ? error.message
            : 'Некорректный адрес сайта';
        return NextResponse.json(
          {
            ok: false,
            code: 'BAD_SITE_URL',
            field: 'siteUrl',
            error: message,
          },
          { status: 400 },
        );
      }
    }

    /*
     * Agent OS: подписка продаётся первой и не требует ОС. Но второй живой
     * период не создаём — это была бы двойная подписка и двойной спрос.
     */
    if (isSubscription) {
      const subscription = await getSubscription(account.id);
      if (isSubscriptionLive(subscription)) {
        return NextResponse.json(
          {
            ok: false,
            code: 'SUBSCRIPTION_ALREADY_ACTIVE',
            error: 'Agent OS уже подключён',
            subscription,
          },
          { status: 409 },
        );
      }
    } else {
      /*
       * Агент/связка: гейт Agent OS. Считает Postgres (108):
       * trial/active/past_due + os-entitlement + не blocked. `null` — база/функция
       * недоступны, это fail closed, а не «пропустим».
       *
       * Исключение — разовые товары (`isOneTimeProduct`, AEO-аудитор): клиент
       * платит за отчёт, а не за место в ОС, поэтому `canBuyAgents` ему не
       * нужен. Снимок всё равно читаем: без него не отличить блокировку, а
       * `blocked` закрывает покупку и для разового товара.
       */
      const snapshot = await getAccessSnapshot(account.id);
      if (!snapshot) {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_UNAVAILABLE',
            error: 'Не удалось проверить подписку — попробуйте позже',
          },
          { status: 503 },
        );
      }

      if (snapshot.blocked) {
        return NextResponse.json(
          {
            ok: false,
            code: 'ACCOUNT_BLOCKED',
            error: 'Аккаунт заблокирован — обратитесь в поддержку',
          },
          { status: 403 },
        );
      }

      if (!snapshot.canBuyAgents && !oneTime && !standalonePlan) {
        return NextResponse.json(
          {
            ok: false,
            code: snapshot.state === 'none' ? 'OS_REQUIRED' : 'OS_INACTIVE',
            error: 'Сначала подключите Agent OS — без подписки кабинет и агенты закрыты',
            access: snapshot,
          },
          { status: 403 },
        );
      }
    }

    // Карточка без runtime-роли — «скоро», а не товар: заявку не принимаем.
    // У связки/подписки роли нет по определению.
    if (!isBundle && !isSubscription && !product.agentId && !product.agentSlug) {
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
       * Активный компонент блокирует покупку связки. Проверяем до создания
       * заказа: иначе останется мёртвый заказ, который нельзя выдать, но можно
       * оплатить.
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

    const orderKind = isSubscription ? 'subscription' : isBundle ? 'bundle' : 'agent';

    const { order, reused } = await createMarketplaceOrder({
      accountId: account.id,
      productId: product.id,
      kind: orderKind,
      skuId: product.slug,
      tier: tier.tier,
      status: 'requested',
      provider: 'manual',
      amountUsd: tier.priceUsd,
      termDays: tier.termDays,
      note: parsed.data.note,
      siteUrl,
      itemsSnapshot,
      bundleProductId: isBundle ? product.id : null,
      source: 'web',
    });

    const response = NextResponse.json({
      ok: true,
      reused,
      order: {
        id: order.id,
        kind: order.kind ?? orderKind,
        skuId: order.skuId ?? product.slug,
        status: order.status,
        tier: order.tier,
        amountUsd: order.amountUsd,
        termDays: order.termDays ?? tier.termDays,
        siteUrl: order.siteUrl ?? null,
        createdAt: order.createdAt,
        /*
         * Способ уже выставленного счёта. Клиент закрыл модалку на экране
         * оплаты и вернулся: без этих полей он снова выбрал бы крипту и
         * получил 409 «по заказу уже выставлен ручной счёт».
         */
        provider: order.provider,
        pending: Boolean(order.providerRef || order.providerInvoiceUrl),
      },
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof MarketplaceOrderStoreError && error.code === 'MISSING_TABLE') {
      return NextResponse.json(
        { ok: false, error: 'Маркетплейс ещё не настроен: примените миграцию 106' },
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

/** GET — свои заказы: кабинет показывает, что уже запрошено/выдано. */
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
        kind: order.kind ?? null,
        skuId: order.skuId ?? null,
        tier: order.tier,
        status: order.status,
        amountUsd: order.amountUsd,
        termDays: order.termDays,
        createdAt: order.createdAt,
        grantedAt: order.grantedAt,
        grantExpiresAt: order.grantExpiresAt,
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
