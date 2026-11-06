import { logAdminAction, logSystemEvent } from '@/lib/admin/audit';
import { createPayment, findPaymentByNote } from '@/lib/admin/payments';
import type { PaymentMethod } from '@/lib/admin/types';
import { intelligenceRank } from '@/lib/agents/intelligence';
import {
  createCommissionForPayment,
  type CommissionResult,
} from '@/lib/partners/server';

import { getCatalogItemById } from './catalog';
import { BUNDLE_MIN_COMPONENTS, buildItemsSnapshot, bundleInstallPlan } from './bundle';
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
  type MarketplaceCatalogItem,
  type MarketplaceOrder,
  type MarketplaceOrderProvider,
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
  /** Все установки заказа: у связки их N, у агента одна. */
  installs?: AccountInstalledAgent[];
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

  /*
   * Связка не выдаётся как одиночный агент: у неё нет runtime-роли, а доступ
   * должен появиться у компонентов. Ручная/банковская выдача идёт тем же
   * путём по снимку состава — иначе админ поставил бы установку на сам bundle.
   */
  if (product.kind === 'bundle') {
    return grantBundleOrder(order, product, input);
  }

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

  return { status: 'granted', order: updated, install, paymentId, installs: [install] };
}

/**
 * Ручная (админская/банковская) выдача связки.
 *
 * Отличается от вебхука только источником: заказ мог быть создан админом без
 * снимка состава, тогда состав фиксируется здесь — до выдачи, а не после.
 * Платёж и комиссия остаются по одной на заказ.
 */
async function grantBundleOrder(
  initialOrder: MarketplaceOrder,
  product: MarketplaceCatalogItem,
  input: GrantOrderInput,
): Promise<GrantOrderResult> {
  const now = Date.now();
  let order = initialOrder;

  if (!order.itemsSnapshot || order.itemsSnapshot.length < BUNDLE_MIN_COMPONENTS) {
    const built = buildItemsSnapshot(product.bundleItems ?? [], order.tier);
    if (built.length < BUNDLE_MIN_COMPONENTS) {
      throw new Error('Состав связки не настроен — выдача невозможна');
    }
    order =
      (await updateMarketplaceOrder(order.id, { itemsSnapshot: built })) ?? {
        ...order,
        itemsSnapshot: built,
      };
  }

  const tierOffer = product.tiers.find((item) => item.tier === order.tier) ?? null;
  const termDays = order.termDays ?? tierOffer?.termDays ?? null;
  const expiresAt =
    order.grantExpiresAt ?? (await claimGrantExpiry(order.id, expiryFromNow(termDays, now)));

  const paidAt = input.paidAt ?? new Date(now).toISOString();
  const paymentId = await writeBundlePayment(order, {
    paidAt,
    method: input.method ?? 'crypto',
    provider: order.provider,
    providerPaymentId: order.providerPaymentId,
    actor: input.actor,
    recordPayment: input.recordPayment === true,
  });

  const granted = await grantBundleComponents({ order, expiresAt, paymentId, now });
  const commission = await ensurePartnerCommission({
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
    action: 'marketplace_bundle_granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: order.productId,
    tier: order.tier,
    system: input.system,
    details: {
      components: (order.itemsSnapshot ?? []).map((item) => item.slug),
      installed: granted.installs.map((install) => install.productId),
      conflicts: granted.conflicts,
      expiresAt,
      termDays,
      amountUsd: order.amountUsd,
      paymentId,
      productTitle: product.copy.ru.name,
      partnerCommissionId: commission?.commissionId ?? null,
      partnerCommissionDuplicate: commission?.duplicate ?? false,
      partnerCommissionAmountUsd: commission?.amount ?? null,
      source: 'manual_grant',
    },
  });

  const install = granted.installs[0];
  if (!install) throw new Error('Связка не выдана: ни одна установка не создана');

  return {
    status: order.status === 'granted' ? 'duplicate' : 'granted',
    order: updated,
    install,
    paymentId,
    installs: granted.installs,
  };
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

/* -------------------------------------------------------------------------- */
/* Связка: один платёж, N доступов                                            */
/* -------------------------------------------------------------------------- */

export interface ActivateBundlePaymentInput {
  accountId: string;
  productId: string;
  tier: MarketplaceTier;
  amountUsd: number;
  note: string;
  /** Id заказа из подписанного токена счёта. */
  orderId?: string | null;
  provider: 'blockbee';
  providerPaymentId: string;
  paidAt: string;
  source: 'webhook' | 'reconcile';
  paymentIntentId?: string | null;
  termDays?: number | null;
}

export interface BundleGrantResult {
  status: 'granted' | 'duplicate';
  order: MarketplaceOrder;
  installs: AccountInstalledAgent[];
}

interface GrantComponentsInput {
  order: MarketplaceOrder;
  expiresAt: string | null;
  paymentId: string | null;
  now: number;
}

/**
 * Записать установки по снимку состава.
 *
 * Идемпотентно по построению: для каждого компонента вызывается upsert и
 * проверяется, что он не понижает тариф и не сокращает уже оплаченный срок.
 * Существующие установки не пропускаются — иначе частичная выдача (упали после
 * первого компонента) никогда не добралась бы до остальных.
 *
 * Конфликт — это не отказ: деньги уже приняты, поэтому установку оставляем как
 * есть, пишем аудит и отдаём список конфликтов вызывающему.
 */
async function grantBundleComponents(input: GrantComponentsInput): Promise<{
  installs: AccountInstalledAgent[];
  conflicts: string[];
}> {
  const { order, expiresAt, paymentId, now } = input;
  const snapshot = order.itemsSnapshot ?? [];
  const installs: AccountInstalledAgent[] = [];
  const conflicts: string[] = [];

  for (const item of snapshot) {
    const existing = await getInstall(order.accountId, item.productId);
    const plan = bundleInstallPlan({
      existing,
      tier: order.tier,
      expiresAt,
      now,
    });

    if (plan.action === 'conflict') {
      conflicts.push(item.slug);
      continue;
    }

    /*
     * Чужую установку не переприсваиваем: компонент, купленный отдельно,
     * остаётся оплаченным отдельно. Иначе отзыв связки отнял бы покупку.
     * `bundle_product_id` — тоже происхождение: его не ставим чужой строке,
     * иначе аналитика и отзыв связки начнут трогать не свою установку.
     */
    const keepOwner = plan.preserveOwner;
    const install = await upsertInstall({
      accountId: order.accountId,
      productId: item.productId,
      tier: plan.tier,
      status: 'active',
      source: order.provider === 'manual' ? 'manual_grant' : 'purchase',
      orderId: keepOwner ? (existing?.orderId === order.id ? order.id : undefined) : order.id,
      paymentId: keepOwner ? undefined : paymentId,
      bundleProductId: keepOwner ? undefined : order.productId,
      expiresAt: plan.expiresAt,
    });
    installs.push(install);
  }

  return { installs, conflicts };
}

interface BundlePaymentContext {
  paidAt: string;
  method: PaymentMethod;
  provider: MarketplaceOrderProvider;
  providerPaymentId?: string | null;
  actor: string;
  recordPayment: boolean;
}

/**
 * Ровно одна строка платежа на заказ и немедленная фиксация её id.
 *
 * Две ловушки, которые здесь закрыты:
 *  1. Платёж создавался в конце, а `paymentId` попадал в заказ только финальным
 *     апдейтом. Падение между ними → повтор вебхука видел `paymentId = null`,
 *     писал вторую строку в книгу и вторую комиссию (другой payment_id — дедуп
 *     по платежу не спасал).
 *  2. Обратная ситуация: строка в книге есть, а id до заказа не долетел.
 *     Повторная выдача не должна создавать вторую — сначала ищем платёж по
 *     `note` (он уникален), и только потом создаём.
 */
async function writeBundlePayment(
  order: MarketplaceOrder,
  ctx: BundlePaymentContext,
): Promise<string | null> {
  if (order.paymentId) return order.paymentId;
  if (!ctx.recordPayment || order.amountUsd <= 0) return null;

  let paymentId: string | null = null;
  try {
    const known = await findPaymentByNote(order.note);
    if (known) paymentId = known.id;
  } catch (error) {
    console.warn(
      '[marketplace/activate] bundle payment lookup failed:',
      error instanceof Error ? error.message : error,
    );
  }

  if (!paymentId) {
    try {
      const payment = await createPayment({
        accountId: order.accountId,
        plan: 'agent',
        productId: order.productId,
        tier: order.tier,
        amount: order.amountUsd,
        currency: 'USD',
        paidAt: dateOnly(ctx.paidAt),
        method: ctx.method,
        note: order.note,
        createdBy: ctx.actor,
        provider: ctx.provider,
        providerPaymentId: ctx.providerPaymentId ?? undefined,
      });
      paymentId = payment.id;
    } catch (error) {
      // Гонка: соседний вебхук успел вставить строку с тем же `note`.
      console.error(
        '[marketplace/activate] bundle payment row not written:',
        error instanceof Error ? error.message : error,
      );
      const known = await findPaymentByNote(order.note).catch(() => null);
      paymentId = known?.id ?? null;
    }
  }

  if (!paymentId) return null;

  /*
   * Пишем id в заказ сразу: даже если всё дальнейшее упадёт, повтор найдёт
   * платёж и не создаст второй. Ошибка записи не отменяет выдачу — доступ
   * важнее, а расхождение поймает сторож.
   */
  try {
    const patched = await updateMarketplaceOrder(order.id, { paymentId });
    if (patched) order.paymentId = patched.paymentId;
    else order.paymentId = paymentId;
  } catch (error) {
    console.error(
      '[marketplace/activate] bundle payment id not attached:',
      error instanceof Error ? error.message : error,
    );
    order.paymentId = paymentId;
  }

  return paymentId;
}

/**
 * Активация оплаченной связки из вебхука/сверки.
 *
 * Порядок повторяет одиночного агента, потому что инварианты те же: срок
 * фиксируется до установок, доступ выдаётся даже если товар сняли с продажи,
 * а повторный вызов ничего не продлевает. Отличие одно: установок N, и все они
 * получают тариф связки и один срок. Строка платежа и комиссия — по одной на
 * заказ: это один SKU.
 */
export async function activateBundlePayment(
  input: ActivateBundlePaymentInput,
): Promise<BundleGrantResult> {
  const order =
    (input.orderId ? await findOrderById(input.orderId) : null) ?? (await findOrderByNote(input.note));

  /*
   * Связка не может быть выдана без заказа: снимок состава живёт только в нём.
   * Деньги при этом уже пришли, поэтому это класс «нужен человек», а не ошибка
   * вебхука — callback подтвердит платёж и позовёт админа.
   */
  if (!order) {
    throw new MarketplaceOrderStateError(
      'mismatch',
      input.orderId ?? '',
      'Оплата связки без заказа: состав неизвестен',
    );
  }

  if (
    order.accountId !== input.accountId ||
    order.productId !== input.productId ||
    order.tier !== input.tier
  ) {
    throw new MarketplaceOrderStateError(
      'mismatch',
      order.id,
      'Счёт не совпадает с заказом: аккаунт, товар или тариф',
    );
  }

  if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'expired') {
    throw new MarketplaceOrderStateError(
      'closed',
      order.id,
      `Заказ в статусе ${order.status} — выдача невозможна`,
    );
  }

  const snapshot = order.itemsSnapshot ?? [];
  if (snapshot.length < BUNDLE_MIN_COMPONENTS) {
    throw new MarketplaceOrderStateError(
      'mismatch',
      order.id,
      'Заказ связки без состава — выдача невозможна',
    );
  }

  const now = Date.now();
  const product = await getCatalogItemById(order.productId, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) {
    // Доступ важнее комиссии: выдаём по снимку, но расхождение должно быть
    // видно в логе — иначе партнёр молча не получит начисление.
    console.warn(
      '[marketplace/activate] bundle product missing, commission skipped:',
      order.productId,
    );
  }
  const tierOffer = product?.tiers.find((item) => item.tier === order.tier) ?? null;

  const termDays = order.termDays ?? input.termDays ?? tierOffer?.termDays ?? null;
  const paymentContext: BundlePaymentContext = {
    paidAt: input.paidAt,
    method: 'crypto',
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    actor: `system:payments:${input.provider}`,
    recordPayment: true,
  };

  /*
   * Платёж фиксируем до выдачи и до комиссии — и в duplicate-ветке тоже:
   * если первый прогон упал на записи книги, повтор обязан её добрать, иначе
   * продажа навсегда останется без строки платежа и без начисления.
   */
  const paymentId = await writeBundlePayment(order, paymentContext);

  if (order.status === 'granted') {
    const expiresAt =
      order.grantExpiresAt ?? (await claimGrantExpiry(order.id, expiryFromNow(termDays, now)));
    const repaired = await grantBundleComponents({
      order,
      expiresAt,
      paymentId,
      now,
    });
    if (product) {
      await ensurePartnerCommission({
        accountId: order.accountId,
        amountUsd: order.amountUsd,
        productSlug: product.slug,
        paymentId,
      });
    }
    const fresh = (await findOrderById(order.id)) ?? order;
    return { status: 'duplicate', order: fresh, installs: repaired.installs };
  }

  const intended = order.grantExpiresAt ?? expiryFromNow(termDays, now);
  const expiresAt = await claimGrantExpiry(order.id, intended);

  const paidOrder =
    order.status === 'paid'
      ? order
      : ((await updateMarketplaceOrder(order.id, {
          status: 'paid',
          provider: input.provider,
          paidAt: input.paidAt,
          providerPaymentId: input.providerPaymentId,
          paymentIntentId: input.paymentIntentId ?? order.paymentIntentId,
          amountUsd: input.amountUsd,
          termDays: input.termDays ?? order.termDays,
        })) ?? order);

  const granted = await grantBundleComponents({
    order: paidOrder,
    expiresAt,
    paymentId,
    now,
  });

  /*
   * Одна комиссия на заказ, а не на компонент: продукт — связка, база —
   * фактически списанная сумма. Иначе окно считалось бы по трём разным
   * продуктам, а сумма комиссии не совпала бы с ценой SKU.
   */
  const partnerCommission = product
    ? await ensurePartnerCommission({
        accountId: paidOrder.accountId,
        amountUsd: paidOrder.amountUsd,
        productSlug: product.slug,
        paymentId,
      })
    : null;

  const updated =
    (await updateMarketplaceOrder(order.id, {
      status: 'granted',
      paymentId,
      paidAt: paidOrder.paidAt ?? input.paidAt,
      grantedAt: new Date(now).toISOString(),
      grantExpiresAt: expiresAt,
      error: null,
    })) ?? { ...paidOrder, status: 'granted' as const, paymentId, grantExpiresAt: expiresAt };

  await audit({
    actor: `system:payments:${input.provider}`,
    action: 'marketplace_bundle_granted',
    accountId: paidOrder.accountId,
    orderId: order.id,
    productId: order.productId,
    tier: order.tier,
    system: true,
    details: {
      components: snapshot.map((item) => item.slug),
      installed: granted.installs.map((install) => install.productId),
      conflicts: granted.conflicts,
      expiresAt,
      termDays,
      amountUsd: paidOrder.amountUsd,
      paymentId,
      productTitle: product?.copy.ru.name ?? null,
      partnerCommissionId: partnerCommission?.commissionId ?? null,
      partnerCommissionDuplicate: partnerCommission?.duplicate ?? false,
      partnerCommissionAmountUsd: partnerCommission?.amount ?? null,
      source: input.source,
    },
  });

  return { status: 'granted', order: updated, installs: granted.installs };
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
