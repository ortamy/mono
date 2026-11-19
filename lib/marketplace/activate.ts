import { logAdminAction, logSystemEvent } from '@/lib/admin/audit';
import { extendEntitlementExpiry, isAgentOpsPlanSku } from '@/lib/agentops/plans';
import type { PaymentMethod } from '@/lib/admin/types';
import { createCommissionForPayment } from '@/lib/partners/server';

import { notifyAeoPaidOrder } from './aeo-notify';
import { buildItemsSnapshot, bundleInstallPlan, validateBundleItems } from './bundle';
import { getCatalogItemById } from './catalog';
import { getInstall, listInstalls, revokeInstall, upsertInstall } from './entitlements';
import { findOrderById, updateMarketplaceOrder } from './orders';
import { isOneTimeProduct } from './purchase-mode';
import { activateSubscription } from './subscriptions';
import {
  installIsUsable,
  type AccountInstalledAgent,
  type MarketplaceCatalogItem,
  type MarketplaceLimits,
  type MarketplaceOrder,
  type MarketplaceTier,
} from './types';

/**
 * Выдача доступа по заказу — детерминированный код, не модель.
 *
 * После Большого взрыва выдача пишет ТОЛЬКО в `subscriptions` и `entitlements`:
 *   • `kind='subscription'` → период Agent OS + `os`-entitlement;
 *   • `kind='bundle'`       → N product-entitlements компонентов + bundle-строка;
 *   • `kind='agent'`        → один product-entitlement.
 *
 * Денежной книги больше нет: `orders` уже содержит amount/provider/paid_at.
 * Партнёрские комиссии вынесены из этого шага (их таблицы ссылались на payments).
 *
 * Идемпотентность: статус `granted` — точка остановки. Повторный вебхук видит
 * его и возвращает `duplicate`, не продлевая срок второй раз. Срок фиксируется
 * в `orders.grant_expires_at` до записи доступа.
 */

export interface GrantOrderInput {
  orderId: string;
  actor: string;
  /** Для вебхука/сверки: true — писать paid_at. */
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
  /** Все установки заказа: у связки их N, у агента одна. */
  installs?: AccountInstalledAgent[];
  paymentId: string | null;
}

export class MarketplaceOrderStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarketplaceOrderStateError';
  }
}

function expiryFrom(now: number, termDays: number | null, base?: string | null): string | null {
  if (termDays === null) return null;
  const baseMs = base && Number.isFinite(Date.parse(base)) ? Math.max(now, Date.parse(base)) : now;
  return new Date(baseMs + termDays * 86_400_000).toISOString();
}

function daysFromOrder(order: MarketplaceOrder, fallback: number | null): number | null {
  if (order.termDays !== null && order.termDays > 0) return order.termDays;
  return fallback;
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

function orderInstalls(order: MarketplaceOrder): Promise<AccountInstalledAgent[]> {
  return listInstalls(order.accountId).then((installs) =>
    order.kind === 'bundle'
      ? installs.filter((install) => install.bundleProductId === order.productId)
      : installs.filter((install) => install.productId === order.productId),
  );
}

/**
 * Партнёрская комиссия с покупки Маркетплейса.
 *
 * Ключ идемпотентности — `order.id` вместо удалённого `payments.id`: таблица
 * `commissions` осталась, а её `payment_id` теперь хранит id заказа. Повторный
 * вебхук не создаёт второе начисление.
 *
 * Ошибка комиссии не отменяет доступ: деньги уже приняты, установка выдана.
 */
async function ensurePartnerCommission(input: {
  accountId: string;
  amountUsd: number;
  productSlug: string;
  orderId: string;
}): Promise<void> {
  if (input.amountUsd <= 0) return;

  const paymentId = input.orderId;
  try {
    const partnerCommission = await createCommissionForPayment({
      accountId: input.accountId,
      amount: input.amountUsd,
      currency: 'USD',
      product: input.productSlug,
      paymentId,
    });
    if (partnerCommission) {
      console.info('[marketplace/activate] partner commission:', {
        orderId: input.orderId,
        amount: partnerCommission.amount,
        duplicate: partnerCommission.duplicate,
      });
    }
  } catch (error) {
    console.error(
      '[marketplace/activate] partner commission failed:',
      error instanceof Error ? error.message : error,
    );
  }
}

async function grantSubscription(
  order: MarketplaceOrder,
  product: MarketplaceCatalogItem,
  tier: { tier: MarketplaceTier; termDays: number | null },
  input: GrantOrderInput,
): Promise<GrantOrderResult> {
  /*
   * AgentOps-тариф — это product-доступ со сроком, а не период Agent OS.
   * Без этой ветки покупка `agentops-*` выдавала бы `os-base` и открывала
   * чужой продукт, а AgentOps-консоль осталась бы на Free.
   */
  if (isAgentOpsPlanSku(product.slug)) {
    return grantAgentOpsPlan(order, product, tier, input);
  }

  const days = daysFromOrder(order, tier.termDays) ?? 30;

  const subscription = await activateSubscription({
    accountId: order.accountId,
    orderId: order.id,
    planId: 'os-base',
    days,
    provider: order.provider,
  });

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'granted',
    grantedAt: new Date().toISOString(),
    grantExpiresAt: subscription.periodEnd,
    ...(input.recordPayment ? { paidAt: input.paidAt ?? new Date().toISOString() } : {}),
  });

  if (!updated) throw new MarketplaceOrderStateError('Заказ исчез во время выдачи');

  const install = await getInstall(order.accountId, product.id);
  if (!install) throw new MarketplaceOrderStateError('OS-доступ не записался');

  await audit({
    actor: input.actor,
    action: 'marketplace.subscription.granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: product.id,
    tier: tier.tier,
    system: input.system,
    details: { days, plan: 'os-base' },
  });

  await ensurePartnerCommission({
    accountId: order.accountId,
    amountUsd: order.amountUsd,
    productSlug: product.slug,
    orderId: order.id,
  });

  return { status: 'granted', order: updated, install, paymentId: null };
}

/**
 * Выдача AgentOps-плана: `entitlements(kind='product', sku_id='agentops-*')`.
 *
 * Почему не `activateSubscription`: та функция пишет период `os-base` и
 * открывает кабинет Agent OS. AgentOps — отдельная продуктовая линия, поэтому
 * доступ живёт в `entitlements` со сроком, а продление считается от текущего
 * `expires_at`, а не от «сейчас» (иначе досрочная оплата срезала бы дни).
 */
async function grantAgentOpsPlan(
  order: MarketplaceOrder,
  product: MarketplaceCatalogItem,
  tier: { tier: MarketplaceTier; termDays: number | null },
  input: GrantOrderInput,
): Promise<GrantOrderResult> {
  const days = daysFromOrder(order, tier.termDays) ?? 30;
  const existing = await getInstall(order.accountId, product.id);
  const expiresAt = extendEntitlementExpiry(existing?.expiresAt ?? null, days);

  const install = await upsertInstall({
    accountId: order.accountId,
    productId: product.id,
    skuId: product.slug,
    kind: 'product',
    status: 'active',
    source: 'purchase',
    tier: tier.tier,
    orderId: order.id,
    expiresAt,
  });

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'granted',
    grantedAt: new Date().toISOString(),
    grantExpiresAt: expiresAt,
    ...(input.recordPayment ? { paidAt: input.paidAt ?? new Date().toISOString() } : {}),
  });

  if (!updated) throw new MarketplaceOrderStateError('Заказ исчез во время выдачи');

  await audit({
    actor: input.actor,
    action: 'marketplace.agentops.granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: product.id,
    tier: tier.tier,
    system: input.system,
    details: { days, sku: product.slug, expiresAt },
  });

  await ensurePartnerCommission({
    accountId: order.accountId,
    amountUsd: order.amountUsd,
    productSlug: product.slug,
    orderId: order.id,
  });

  return { status: 'granted', order: updated, install, paymentId: null };
}

async function grantBundle(
  order: MarketplaceOrder,
  product: MarketplaceCatalogItem,
  tier: { tier: MarketplaceTier; termDays: number | null },
  input: GrantOrderInput,
): Promise<GrantOrderResult> {
  const now = Date.now();
  const termDays = daysFromOrder(order, tier.termDays);

  const components = order.itemsSnapshot?.length
    ? order.itemsSnapshot
    : (() => {
        const validation = validateBundleItems(product.bundleItems ?? []);
        if (!validation.ok) {
          throw new MarketplaceOrderStateError('Состав связки не готов к выдаче');
        }
        return buildItemsSnapshot(validation.items, tier.tier);
      })();

  if (components.length === 0) {
    throw new MarketplaceOrderStateError('Пустой состав связки');
  }

  const intendedExpiry = expiryFrom(now, termDays);
  await updateMarketplaceOrder(order.id, { grantExpiresAt: intendedExpiry });
  const expiresAt = intendedExpiry;

  const installs: AccountInstalledAgent[] = [];

  for (const component of components) {
    const existing = await getInstall(order.accountId, component.productId);
    const plan = bundleInstallPlan({
      existing,
      tier: component.tier,
      expiresAt,
      now,
    });

    if (plan.action === 'conflict') {
      throw new MarketplaceOrderStateError(
        `Компонент ${component.slug} отозван или приостановлен`,
      );
    }
    if (plan.action === 'skip') {
      if (existing) installs.push(existing);
      continue;
    }

    const install = await upsertInstall({
      accountId: order.accountId,
      productId: component.productId,
      skuId: component.slug,
      kind: 'product',
      tier: plan.tier,
      // Чужую (купленную отдельно) установку не переприсваиваем связке:
      // preserveOwner сохраняет source/order/bundle-происхождение.
      source: plan.preserveOwner && existing ? existing.source : 'bundle',
      orderId: plan.preserveOwner && existing ? existing.orderId : order.id,
      bundleProductId:
        plan.preserveOwner && existing ? existing.bundleProductId ?? null : product.id,
      expiresAt: plan.expiresAt,
    });
    installs.push(install);
  }

  // Сама связка — строка витрины: runtime дают компоненты, но кабинет должен
  // показать «куплено» и срок.
  const bundleInstall = await upsertInstall({
    accountId: order.accountId,
    productId: product.id,
    skuId: product.slug,
    kind: 'bundle',
    tier: tier.tier,
    source: 'purchase',
    orderId: order.id,
    expiresAt,
  });

  // Заказ показывает самый поздний оплаченный срок: у продления компонента
  // может быть длиннее, чем базовый term.
  const orderExpiry =
    [expiresAt, ...installs.map((install) => install.expiresAt)]
      .filter((value): value is string => typeof value === 'string')
      .sort()
      .at(-1) ?? expiresAt;

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'granted',
    grantedAt: new Date().toISOString(),
    grantExpiresAt: orderExpiry,
    ...(input.recordPayment ? { paidAt: input.paidAt ?? new Date().toISOString() } : {}),
  });
  if (!updated) throw new MarketplaceOrderStateError('Заказ исчез во время выдачи');

  await audit({
    actor: input.actor,
    action: 'marketplace.bundle.granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: product.id,
    tier: tier.tier,
    system: input.system,
    details: { components: components.length, expiresAt },
  });

  await ensurePartnerCommission({
    accountId: order.accountId,
    amountUsd: order.amountUsd,
    productSlug: product.slug,
    orderId: order.id,
  });

  return {
    status: 'granted',
    order: updated,
    install: installs[0] ?? bundleInstall,
    installs: [...installs, bundleInstall],
    paymentId: null,
  };
}

async function grantAgent(
  order: MarketplaceOrder,
  product: MarketplaceCatalogItem,
  tier: { tier: MarketplaceTier; termDays: number | null },
  input: GrantOrderInput,
): Promise<GrantOrderResult> {
  const now = Date.now();
  const termDays = daysFromOrder(order, tier.termDays);
  const existing = await getInstall(order.accountId, product.id);

  /*
   * Доступ уже выдан этим же заказом — ретрай вебхука после падения между
   * установкой и сменой статуса. Второй раз срок не двигаем: иначе клиент
   * получит два периода за одну оплату.
   */
  const alreadyApplied = Boolean(existing && existing.orderId === order.id);

  // Продление — от текущего срока, первая покупка — от сейчас.
  const base =
    existing && installIsUsable(existing, now) && existing.expiresAt
      ? existing.expiresAt
      : null;
  /*
   * Разовые товары (AEO-аудитор, Web3 Trust Audit) — не подписка: заявку можно
   * оставить и через полгода после оплаты. Срок доступа к отчёту держит
   * account_id, а не entitlement; поэтому установка бессрочная и не отваливается
   * через 30 дней.
   */
  const replayExpiry = alreadyApplied
    ? (existing?.expiresAt ?? null)
    : expiryFrom(now, termDays, base);
  const expiresAt = isOneTimeProduct(product.slug) ? null : replayExpiry;

  await updateMarketplaceOrder(order.id, {
    grantExpiresAt: expiresAt,
  });

  const install = await upsertInstall({
    accountId: order.accountId,
    productId: product.id,
    skuId: product.slug,
    kind: 'product',
    tier: tier.tier,
    source: 'purchase',
    orderId: order.id,
    expiresAt: expiresAt,
  });

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'granted',
    grantedAt: new Date().toISOString(),
    ...(input.recordPayment ? { paidAt: input.paidAt ?? new Date().toISOString() } : {}),
  });
  if (!updated) throw new MarketplaceOrderStateError('Заказ исчез во время выдачи');

  await audit({
    actor: input.actor,
    action: 'marketplace.agent.granted',
    accountId: order.accountId,
    orderId: order.id,
    productId: product.id,
    tier: tier.tier,
    system: input.system,
    details: { expiresAt },
  });

  await ensurePartnerCommission({
    accountId: order.accountId,
    amountUsd: order.amountUsd,
    productSlug: product.slug,
    orderId: order.id,
  });

  /*
   * Разовый AEO: студия должна узнать об оплате сразу, а не только из очереди.
   * Только при реальной оплате (`recordPayment`), а не при комп-выдаче.
   * Ошибка Telegram не отменяет уже выданный доступ — это побочный канал.
   */
  if (input.recordPayment) {
    await notifyAeoPaidOrder(order).catch((error: unknown) => {
      console.warn(
        '[marketplace/activate] AEO payment notification failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    });
  }

  return { status: 'granted', order: updated, install, paymentId: null };
}

export async function grantMarketplaceOrder(input: GrantOrderInput): Promise<GrantOrderResult> {
  const order = await findOrderById(input.orderId);
  if (!order) throw new MarketplaceOrderStateError('Заказ не найден');

  const product = await getCatalogItemById(order.productId, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) throw new MarketplaceOrderStateError('Товар не найден');

  const tierOffer = product.tiers.find((tier) => tier.tier === order.tier);
  if (!tierOffer) throw new MarketplaceOrderStateError('Тариф не найден');

  if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'expired') {
    throw new MarketplaceOrderStateError(`Заказ в статусе ${order.status} — выдача невозможна`);
  }

  // Повторная выдача: доступ уже должен быть. Не продлеваем и не списываем.
  if (order.status === 'granted' || order.status === 'fulfilled') {
    const installs = await orderInstalls(order);
    if (installs.length === 0) {
      throw new MarketplaceOrderStateError('Заказ выдан, но доступ не найден');
    }
    // Добрать комиссию, если первый вызов упал на ней: доступ уже есть.
    await ensurePartnerCommission({
      accountId: order.accountId,
      amountUsd: order.amountUsd,
      productSlug: product.slug,
      orderId: order.id,
    });
    return {
      status: 'duplicate',
      order,
      install: installs[0],
      installs,
      paymentId: null,
    };
  }

  if (product.kind === 'subscription') {
    return grantSubscription(order, product, tierOffer, input);
  }
  if (product.kind === 'bundle') {
    return grantBundle(order, product, tierOffer, input);
  }
  return grantAgent(order, product, tierOffer, input);
}

/** Отозвать доступ по продукту. Используется админкой/refund-сценарием. */
export async function revokeMarketplaceInstall(input: {
  accountId: string;
  productId: string;
}): Promise<AccountInstalledAgent | null> {
  return revokeInstall(input.accountId, input.productId);
}

/** Совместимость с админ-панелью: лимиты тарифа для отображения. */
export function limitsForTier(
  product: MarketplaceCatalogItem,
  tier: MarketplaceTier,
): MarketplaceLimits | null {
  return product.tiers.find((item) => item.tier === tier)?.limits ?? null;
}
