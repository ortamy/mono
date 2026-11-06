import { logAdminAction, logSystemEvent } from '@/lib/admin/audit';
import { createPayment } from '@/lib/admin/payments';
import type { PaymentMethod } from '@/lib/admin/types';
import { intelligenceRank } from '@/lib/agents/intelligence';
import {
  createCommissionForPayment,
  type CommissionResult,
} from '@/lib/partners/server';

import { getCatalogItemById } from './catalog';
import { getInstall, revokeInstall, upsertInstall } from './entitlements';
import {
  claimGrantExpiry,
  createMarketplaceOrder,
  findOrderById,
  findOrderByNote,
  updateMarketplaceOrder,
} from './orders';
import {
  installIsUsable,
  type AccountInstalledAgent,
  type MarketplaceOrder,
  type MarketplaceTier,
} from './types';

/**
 * Выдача доступа по заказу — детерминированный код, не модель.
 *
 * Порядок:
 *   1. зафиксировать срок (`grant_expires_at`) ДО записи доступа;
 *   2. записать/обновить установку;
 *   3. закрыть заказ `granted`;
 *   4. записать платёж в общую книгу (если это оплата);
 *   5. аудит.
 *
 * Пункты 1 и 2 дают идемпотентность: повторный вебхук видит `granted` или уже
 * зафиксированный срок и не продлевает доступ второй раз.
 */

export interface GrantOrderInput {
  orderId: string;
  actor: string;
  /** Для вебхука/сверки: true. Для ручной выдачи без денег: false. */
  recordPayment?: boolean;
  paidAt?: string;
  method?: PaymentMethod;
  paymentId?: string | null;
  system?: boolean;
}

export interface GrantOrderResult {
  status: 'granted' | 'duplicate';
  order: MarketplaceOrder;
  install: AccountInstalledAgent;
  paymentId: string | null;
}

function dateOnly(iso: string): string {
  const parsed = Date.parse(iso);
  return (Number.isFinite(parsed) ? new Date(parsed) : new Date()).toISOString().slice(0, 10);
}

function expiryFromNow(termDays: number | null, now: number): string | null {
  if (termDays === null) return null;
  return new Date(now + termDays * 24 * 60 * 60 * 1000).toISOString();
}

function nextExpiry(options: {
  existing: AccountInstalledAgent | null;
  tier: MarketplaceTier;
  termDays: number | null;
  now: number;
}): string | null {
  const { existing, tier, termDays, now } = options;
  if (termDays === null) return null;

  const isRenewal =
    existing &&
    installIsUsable(existing, now) &&
    existing.tier === tier &&
    typeof existing.expiresAt === 'string' &&
    Number.isFinite(Date.parse(existing.expiresAt));

  if (isRenewal) {
    const base = Math.max(now, Date.parse(existing.expiresAt as string));
    return new Date(base + termDays * 24 * 60 * 60 * 1000).toISOString();
  }

  return expiryFromNow(termDays, now);
}

async function audit(input: {
  actor: string;
  action: string;
  accountId: string;
  orderId: string;
  productId: string;
  tier: MarketplaceTier;
  details?: Record<string, unknown>;
  system?: boolean;
}): Promise<void> {
  const payload = {
    orderId: input.orderId,
    productId: input.productId,
    tier: input.tier,
    ...input.details,
  };

  if (input.system) {
    await logSystemEvent({
      actor: input.actor,
      action: input.action,
      entityType: 'account',
      entityId: input.accountId,
      details: payload,
    }).catch((error: unknown) => {
      console.warn(
        '[marketplace/activate] system audit failed:',
        error instanceof Error ? error.message : error,
      );
    });
    return;
  }

  await logAdminAction({
    actor: input.actor,
    action: input.action,
    entityType: 'account',
    entityId: input.accountId,
    details: payload,
  }).catch((error: unknown) => {
    console.warn(
      '[marketplace/activate] admin audit failed:',
      error instanceof Error ? error.message : error,
    );
  });
}

/**
 * Партнёрская комиссия с покупки Маркетплейса.
 *
 * До этой правки комиссию создавали только тарифный (`lib/payments/activate`)
 * и админский контуры: клиент, пришедший от партнёра и купивший агента в
 * магазине, не приносил партнёру ничего, хотя `/partners` обещает 25% с
 * подписок. Ключ идемпотентности — `payments.id`: повторный вебхук или
 * повторная выдача вернут существующее начисление, а не создадут второе.
 *
 * Ошибка комиссии не отменяет доступ: деньги уже приняты, установка выдана.
 * Лог нужен, чтобы расхождение поймал «Сторож», а не клиент.
 */
async function ensurePartnerCommission(input: {
  accountId: string;
  amountUsd: number;
  productSlug: string;
  paymentId: string | null;
}): Promise<CommissionResult | null> {
  if (!input.paymentId || input.amountUsd <= 0) return null;

  try {
    return await createCommissionForPayment({
      accountId: input.accountId,
      amount: input.amountUsd,
      currency: 'USD',
      product: input.productSlug,
      paymentId: input.paymentId,
    });
  } catch (error) {
    console.error(
      '[marketplace/activate] partner commission failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export async function grantMarketplaceOrder(input: GrantOrderInput): Promise<GrantOrderResult> {
  const order = await findOrderById(input.orderId);
  if (!order) throw new Error('Заказ не найден');

  const product = await getCatalogItemById(order.productId, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) throw new Error('Товар не найден');

  if (order.status === 'granted') {
    const install = await getInstall(order.accountId, order.productId);
    if (!install) throw new Error('Заказ выдан, но установка не найдена');
    // Повторная выдача — тоже повод добрать комиссию: если первый вызов упал
    // на комиссии, доступ уже есть, а начисления нет. Движок идемпотентен.
    await ensurePartnerCommission({
      accountId: order.accountId,
      amountUsd: order.amountUsd,
      productSlug: product.slug,
      paymentId: order.paymentId,
    });
    return { status: 'duplicate', order, install, paymentId: order.paymentId };
  }

  if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'expired') {
    throw new Error(`Заказ в статусе ${order.status} — выдача невозможна`);
  }

  const tierOffer = product.tiers.find((tier) => tier.tier === order.tier);
  if (!tierOffer) throw new Error('Тариф не найден');

  const now = Date.now();
  const termDays = order.termDays ?? tierOffer.termDays ?? null;
  const existing = await getInstall(order.accountId, order.productId);

  /*
   * Оплата младшего тарифа при активном старшем не понижает доступ. Деньги
   * приняты, заказ закрыт `granted`, но клиент продолжает пользоваться тем, что
   * уже оплатил; факт фиксируется в аудите.
   */
  const downgradeIgnored =
    existing !== null &&
    installIsUsable(existing, now) &&
    intelligenceRank(existing.tier) > intelligenceRank(order.tier);
  const effectiveTier = downgradeIgnored && existing ? existing.tier : order.tier;

  const intended = order.grantExpiresAt
    ? order.grantExpiresAt
    : downgradeIgnored && existing
      ? existing.expiresAt
      : nextExpiry({ existing, tier: effectiveTier, termDays, now });

  // Первый победитель: повторный вебхук получит уже зафиксированный срок.
  const expiresAt = await claimGrantExpiry(order.id, intended);

  const install = await upsertInstall({
    accountId: order.accountId,
    productId: order.productId,
    tier: effectiveTier,
    status: 'active',
    source: order.provider === 'manual' ? 'manual_grant' : 'purchase',
    orderId: order.id,
    paymentId: input.paymentId ?? order.paymentId,
    expiresAt,
  });

  let paymentId = input.paymentId ?? order.paymentId ?? null;
  const paidAt = input.paidAt ?? order.paidAt ?? new Date(now).toISOString();

  if (input.recordPayment && !paymentId && order.amountUsd > 0) {
    try {
      const payment = await createPayment({
        accountId: order.accountId,
        plan: 'agent',
        productId: order.productId,
        tier: order.tier,
        amount: order.amountUsd,
        currency: 'USD',
        paidAt: dateOnly(paidAt),
        method: input.method ?? 'crypto',
        note: order.note,
        createdBy: input.actor,
        provider: order.provider,
        providerPaymentId: order.providerPaymentId ?? undefined,
      });
      paymentId = payment.id;
    } catch (error) {
      // Доступ уже выдан: деньги приняты, повтор вебхука допишет книгу.
      // Не откатываем установку из-за сбоя книги — иначе клиент потеряет доступ.
      console.error(
        '[marketplace/activate] payment row not written:',
        error instanceof Error ? error.message : error,
      );
    }
  }

  const partnerCommission = await ensurePartnerCommission({
    accountId: order.accountId,
    amountUsd: order.amountUsd,
    productSlug: product.slug,
    paymentId,
  });

  const updated =
    (await updateMarketplaceOrder(order.id, {
      status: 'granted',
      paymentId,
      paidAt: order.paidAt ?? paidAt,
      grantedAt: new Date(now).toISOString(),
      grantExpiresAt: expiresAt,
      error: null,
    })) ?? { ...order, status: 'granted' as const, paymentId, grantExpiresAt: expiresAt };

  await audit({
    actor: input.actor,
    action: 'marketplace_order_granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: order.productId,
    tier: order.tier,
    system: input.system,
    details: {
      expiresAt,
      termDays,
      amountUsd: order.amountUsd,
      paymentId,
      provider: order.provider,
      productTitle: product.copy.ru.name,
      paidTier: order.tier,
      effectiveTier,
      downgradeIgnored,
      partnerCommissionId: partnerCommission?.commissionId ?? null,
      partnerCommissionDuplicate: partnerCommission?.duplicate ?? false,
      partnerCommissionAmountUsd: partnerCommission?.amount ?? null,
    },
  });

  return { status: 'granted', order: updated, install, paymentId };
}

export interface ActivateAgentPaymentInput {
  accountId: string;
  productId: string;
  tier: MarketplaceTier;
  amountUsd: number;
  note: string;
  /**
   * Id заказа из подписанного токена счёта. Основной способ найти заказ:
   * `note` меняется вместе с адресом счёта и до оплаты ещё не известен.
   */
  orderId?: string | null;
  provider: 'blockbee';
  providerPaymentId: string;
  paidAt: string;
  source: 'webhook' | 'reconcile';
  paymentIntentId?: string | null;
  termDays?: number | null;
}

/**
 * Оплата пришла по заказу, который уже закрыт (отменён/возвращён/истёк) или не
 * совпадает с токеном счёта.
 *
 * Это не «повторите вебхук»: повтор не поможет, а деньги уже в блокчейне.
 * Callback по этому классу отвечает 200 и зовёт админа — иначе BlockBee будет
 * ретраить вечно, а доступ не появится ни у кого.
 */
export class MarketplaceOrderStateError extends Error {
  readonly reason: 'closed' | 'mismatch';
  readonly orderId: string;

  constructor(reason: 'closed' | 'mismatch', orderId: string, message: string) {
    super(message);
    this.name = 'MarketplaceOrderStateError';
    this.reason = reason;
    this.orderId = orderId;
  }
}

/**
 * Активация оплаченного агента из вебхука/сверки.
 *
 * Деньги уже пришли — доступ обязан быть выдан, даже если продукт успели снять
 * с продажи. Поэтому архивный продукт здесь допустим; пометка уходит в аудит.
 */
export async function activateAgentPayment(
  input: ActivateAgentPaymentInput,
): Promise<{ status: 'activated' | 'duplicate'; order: MarketplaceOrder; install: AccountInstalledAgent }> {
  const product = await getCatalogItemById(input.productId, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) throw new Error('Товар оплаченного агента не найден');
  const tierOffer = product.tiers.find((tier) => tier.tier === input.tier);
  if (!tierOffer) throw new Error('Тариф оплаченного агента не найден');

  const existingOrder =
    (input.orderId ? await findOrderById(input.orderId) : null) ??
    (await findOrderByNote(input.note));
  let order: MarketplaceOrder;

  if (existingOrder) {
    /*
     * Заказ, найденный по id из токена, обязан совпасть с токеном по
     * аккаунту/товару/тарифу. Несовпадение — это либо подмена, либо баг
     * сборки счёта; в обоих случаях деньги уже пришли и нужен человек.
     */
    if (input.orderId && existingOrder.id === input.orderId) {
      if (
        existingOrder.accountId !== input.accountId ||
        existingOrder.productId !== input.productId ||
        existingOrder.tier !== input.tier
      ) {
        throw new MarketplaceOrderStateError(
          'mismatch',
          existingOrder.id,
          'Счёт не совпадает с заказом: аккаунт, товар или тариф',
        );
      }
    }

    if (
      existingOrder.status === 'cancelled' ||
      existingOrder.status === 'refunded' ||
      existingOrder.status === 'expired'
    ) {
      throw new MarketplaceOrderStateError(
        'closed',
        existingOrder.id,
        `Заказ в статусе ${existingOrder.status} — выдача невозможна`,
      );
    }

    order = existingOrder;
  } else {
    const created = await createMarketplaceOrder({
      accountId: input.accountId,
      productId: input.productId,
      tier: input.tier,
      status: 'pending_payment',
      provider: input.provider,
      amountUsd: input.amountUsd,
      termDays: input.termDays ?? tierOffer.termDays,
      note: input.note,
    });
    order = created.order;
  }

  if (order.status === 'granted') {
    const install = await getInstall(order.accountId, order.productId);
    if (!install) throw new Error('Заказ выдан, но установка не найдена');
    return { status: 'duplicate', order, install };
  }

  const paidOrder =
    (await updateMarketplaceOrder(order.id, {
      status: 'paid',
      provider: input.provider,
      paidAt: input.paidAt,
      providerPaymentId: input.providerPaymentId,
      paymentIntentId: input.paymentIntentId ?? order.paymentIntentId,
      amountUsd: input.amountUsd,
      termDays: input.termDays ?? order.termDays,
    })) ?? order;

  if (product.status === 'archived') {
    await audit({
      actor: 'system:marketplace',
      action: 'marketplace_archived_product_paid',
      accountId: input.accountId,
      orderId: order.id,
      productId: input.productId,
      tier: input.tier,
      system: true,
      details: { note: input.note, source: input.source },
    });
  }

  const granted = await grantMarketplaceOrder({
    orderId: paidOrder.id,
    actor: `system:payments:${input.provider}`,
    recordPayment: true,
    paidAt: input.paidAt,
    method: 'crypto',
    system: true,
  });

  return {
    status: granted.status === 'duplicate' ? 'duplicate' : 'activated',
    order: granted.order,
    install: granted.install,
  };
}

export async function revokeMarketplaceInstall(input: {
  accountId: string;
  productId: string;
  actor: string;
  reason?: string;
}): Promise<AccountInstalledAgent | null> {
  const revoked = await revokeInstall(input.accountId, input.productId);
  if (!revoked) return null;

  await audit({
    actor: input.actor,
    action: 'marketplace_install_revoked',
    accountId: input.accountId,
    orderId: revoked.orderId ?? '',
    productId: input.productId,
    tier: revoked.tier,
    details: { reason: input.reason ?? null },
  });

  return revoked;
}
