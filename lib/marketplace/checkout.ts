import {
  BlockBeeError,
  TICKER_LABELS,
  blockbeeConfigured,
  blockbeeTicker,
  createBlockbeeAddress,
  createPaymentToken,
} from '@/lib/payments/blockbee';
import { paymentQrDataUri } from '@/lib/payments/qr';
import { pageUrl } from '@/lib/site';

import type { CheckoutInvoiceDto, CheckoutMethodDto } from './api-types';
import { bankReference, bankRequisites } from './bank';
import { BUNDLE_PROMO_ALLOWED, bundleOwnershipConflict, ownBundleInstall } from './bundle';
import { getCatalogItemBySlug } from './catalog';
import { listInstalls } from './entitlements';
import {
  attachInvoice,
  countOrdersWithPromo,
  findOrderById,
  replaceExpiredInvoice,
  updateMarketplaceOrder,
} from './orders';
import { resolveAgentPaymentSku, type AgentResolvedSku } from './payments';
import { normalizePromoCode, resolvePromo, type PromoResolution } from './promos';
import type { MarketplaceOrder } from './types';

/**
 * Выставление счёта по заказу — единственное место, где рождается платёж.
 *
 * После 105 больше нет `payment_intents`: адрес BlockBee, сумма и срок живут в
 * самой `orders` (`provider_ref`, `provider_invoice_*`, `amount_usd`,
 * `grant_expires_at`). Токен счёта подписан и несёт `orderId`, поэтому вебхук
 * находит заказ даже без отдельной строки интента.
 *
 * Повторный `pay` идемпотентен: если по заказу уже есть адрес/номер счёта и
 * сумма не менялась, возвращаем его, а не создаём второй оплачиваемый путь.
 */

export type CheckoutErrorCode =
  | 'ORDER_NOT_FOUND'
  | 'ORDER_CLOSED'
  | 'ORDER_PAID'
  | 'PRODUCT_UNAVAILABLE'
  | 'CRYPTO_UNAVAILABLE'
  | 'METHOD_CONFLICT'
  | 'PROMO_REJECTED'
  | 'PROVIDER_ERROR'
  | 'BUNDLE_COMPONENT_ACTIVE'
  | 'BUNDLE_ALREADY_ACTIVE'
  | 'BUNDLE_PROMO_NOT_ALLOWED';

export class CheckoutError extends Error {
  readonly code: CheckoutErrorCode;
  readonly status: number;
  readonly reason?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: CheckoutErrorCode,
    status: number,
    message: string,
    reason?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CheckoutError';
    this.code = code;
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

const INVOICE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Счёт истёк?
 *
 * Платить на такой адрес нельзя: токен в callback живёт столько же, и платёж
 * после срока придёт без возможности сопоставить его с заказом — деньги будут
 * приняты, а доступ не выдан. Истёкший счёт перевыставляется, а не показывается.
 */
export function invoiceExpiredAt(
  expiresAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!expiresAt) return false;
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at <= now;
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

async function loadOwnedOrder(accountId: string, orderId: string): Promise<MarketplaceOrder> {
  const order = await findOrderById(orderId);
  if (!order || order.accountId !== accountId) {
    throw new CheckoutError('ORDER_NOT_FOUND', 404, 'Заказ не найден');
  }
  if (order.status === 'paid' || order.status === 'granted' || order.status === 'fulfilled') {
    throw new CheckoutError('ORDER_PAID', 409, 'Заказ уже оплачен');
  }
  if (
    order.status === 'cancelled' ||
    order.status === 'refunded' ||
    order.status === 'expired'
  ) {
    throw new CheckoutError('ORDER_CLOSED', 409, 'Заказ закрыт — создайте новый');
  }
  return order;
}

async function assertBundleAvailable(
  accountId: string,
  sku: AgentResolvedSku,
  order: MarketplaceOrder,
): Promise<void> {
  if (sku.productKind !== 'bundle') return;

  const installs = await listInstalls(accountId);

  const activeBundle = ownBundleInstall(installs, sku.productId);
  if (activeBundle && order.status !== 'pending_payment') {
    throw new CheckoutError('BUNDLE_ALREADY_ACTIVE', 409, 'Связка уже активна', undefined, {
      expiresAt: activeBundle.expiresAt,
    });
  }

  if (order.itemsSnapshot?.length) {
    const conflict = bundleOwnershipConflict(installs, order.itemsSnapshot);
    if (conflict) {
      throw new CheckoutError(
        'BUNDLE_COMPONENT_ACTIVE',
        409,
        `В связке уже есть активный агент: ${conflict.slug}`,
        undefined,
        { components: [conflict] },
      );
    }
  }
}

export interface CheckoutQuote {
  priceUsd: number;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  percent: number;
}

export type CheckoutQuoteResult =
  | { ok: true; quote: CheckoutQuote }
  | { ok: false; reason: string };

/** Сумма к оплате по цене каталога и промокоду. Чистая функция. */
export function quoteAgentPayment(input: {
  priceUsd: number;
  tier: MarketplaceOrder['tier'];
  promoCode?: string | null;
  usedCount?: number;
}): CheckoutQuoteResult {
  const priceUsd = roundMoney(input.priceUsd);
  const code = normalizePromoCode(input.promoCode);
  if (!code) {
    return {
      ok: true,
      quote: { priceUsd, amountUsd: priceUsd, discountUsd: 0, promoCode: null, percent: 0 },
    };
  }

  const promo = resolvePromo({
    code,
    priceUsd,
    tier: input.tier,
    usedCount: input.usedCount,
  });
  if (!promo.ok) return { ok: false, reason: promo.reason };

  return {
    ok: true,
    quote: {
      priceUsd,
      amountUsd: promo.amountUsd,
      discountUsd: promo.discountUsd,
      promoCode: promo.code,
      percent: promo.percent,
    },
  };
}

export interface PromoPreviewInput {
  accountId: string;
  productSlug: string;
  tier: string;
  code: string;
}

/** Предпросмотр скидки: сервер считает сумму сам. */
export async function previewPromo(input: PromoPreviewInput): Promise<PromoResolution> {
  const product = await getCatalogItemBySlug(input.productSlug);
  if (!product) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 404, 'Агент не найден');
  }

  const sku = await resolveAgentPaymentSku(product.id, input.tier);
  if (!sku) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 409, 'Товар снят с продажи');
  }

  if (input.code && sku.productKind === 'bundle' && !BUNDLE_PROMO_ALLOWED) {
    throw new CheckoutError(
      'BUNDLE_PROMO_NOT_ALLOWED',
      422,
      'Промокоды не действуют на связки',
      'bundle',
    );
  }

  const code = normalizePromoCode(input.code);
  const usedCount = code ? await countOrdersWithPromo(input.accountId, code) : 0;
  return resolvePromo({ code, priceUsd: sku.amount, tier: sku.tier, usedCount });
}

export interface StartCheckoutInput {
  accountId: string;
  orderId: string;
  method: CheckoutMethodDto;
  promoCode?: string | null;
}

/**
 * Выставить счёт по заказу и вернуть всё, что нужно экрану оплаты.
 *
 * Повторный вызов идемпотентен: если по заказу уже есть тот же способ, сумма и
 * промокод — отдаём существующий адрес/номер, а не плодим второй.
 */
export async function startAgentCheckout(input: StartCheckoutInput): Promise<CheckoutInvoiceDto> {
  const order = await loadOwnedOrder(input.accountId, input.orderId);
  const sku = await resolveAgentPaymentSku(order.productId, order.tier);
  if (!sku) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 409, 'Товар снят с продажи');
  }

  await assertBundleAvailable(input.accountId, sku, order);

  if (order.providerRef && order.provider !== input.method) {
    throw new CheckoutError(
      'METHOD_CONFLICT',
      409,
      order.provider === 'blockbee'
        ? 'По заказу уже выставлен криптосчёт'
        : 'По заказу уже выставлен ручной счёт',
    );
  }

  const rawCode = normalizePromoCode(input.promoCode);
  if (rawCode && sku.productKind === 'bundle' && !BUNDLE_PROMO_ALLOWED) {
    throw new CheckoutError(
      'BUNDLE_PROMO_NOT_ALLOWED',
      422,
      'Промокоды не действуют на связки',
      'bundle',
    );
  }

  const usedCount = rawCode ? await countOrdersWithPromo(input.accountId, rawCode) : 0;
  const quoted = quoteAgentPayment({
    priceUsd: sku.amount,
    tier: sku.tier,
    promoCode: rawCode,
    usedCount,
  });
  if (!quoted.ok) {
    throw new CheckoutError('PROMO_REJECTED', 422, 'Промокод не подошёл', quoted.reason);
  }

  const amountUsd = quoted.quote.amountUsd;
  const discountUsd = quoted.quote.discountUsd;
  const promoCode = quoted.quote.promoCode;

  // Счёт уже выставлен, сумма не менялась и срок не вышел — возвращаем его.
  const invoiceExpired = invoiceExpiredAt(order.providerInvoiceExpiresAt);
  const sameInvoice =
    Boolean(order.providerRef) &&
    order.provider === input.method &&
    Math.abs(order.amountUsd - amountUsd) < 0.01 &&
    (order.promoCode ?? null) === promoCode &&
    !invoiceExpired;

  if (sameInvoice && order.providerRef) {
    return invoiceFromExisting({
      order,
      sku,
      amountUsd,
      discountUsd,
      promoCode,
      reference: order.providerRef,
    });
  }

  if (order.providerRef && !invoiceExpired) {
    // Счёт был, но сумма/промокод изменились: старый адрес нельзя переиспользовать,
    // иначе клиент заплатит не ту сумму. Просим новый заказ.
    throw new CheckoutError('METHOD_CONFLICT', 409, 'Счёт уже выставлен — создайте новый заказ');
  }

  // Истёкший blockbee-счёт перевыставим ниже: старый адрес платить уже нельзя.

  if (input.method === 'manual') {
    const reference = bankReference(order.id);
    const updated = await updateMarketplaceOrder(order.id, {
      status: 'pending_payment',
      provider: 'manual',
      providerRef: reference,
      amountUsd,
      discountUsd,
      promoCode,
      termDays: sku.termDays,
    });
    if (!updated) throw new CheckoutError('ORDER_NOT_FOUND', 404, 'Заказ не найден');

    return {
      orderId: order.id,
      method: 'manual',
      tier: order.tier,
      termDays: sku.termDays,
      amountUsd,
      discountUsd,
      promoCode,
      bank: { reference, requisites: bankRequisites() },
    };
  }

  if (!blockbeeConfigured()) {
    throw new CheckoutError('CRYPTO_UNAVAILABLE', 503, 'Приём криптоплатежей не настроен');
  }

  const token = createPaymentToken({
    accountId: order.accountId,
    planId: 'agent',
    productId: order.productId,
    tier: order.tier,
    orderId: order.id,
    amountUsd,
  });

  const callbackUrl = `${pageUrl('/api/payments/blockbee/callback')}?t=${encodeURIComponent(token)}`;
  const expiresAt = new Date(Date.now() + INVOICE_TTL_MS).toISOString();

  let created;
  try {
    created = await createBlockbeeAddress({ callbackUrl, ticker: blockbeeTicker() });
  } catch (error) {
    if (error instanceof BlockBeeError) {
      console.warn('[marketplace/checkout] blockbee failed:', error.status, error.message);
      throw new CheckoutError('PROVIDER_ERROR', 502, 'Платёжный провайдер не ответил');
    }
    throw error;
  }

  const invoicePatch = {
    provider: 'blockbee' as const,
    providerRef: created.addressIn,
    providerInvoiceExpiresAt: expiresAt,
    amountUsd,
    discountUsd,
    promoCode,
    termDays: sku.termDays,
  };
  const updated = order.providerRef
    ? await replaceExpiredInvoice(order.id, order.providerRef, invoicePatch)
    : await attachInvoice(order.id, invoicePatch);

  /*
   * Соседний `pay` успел записать свой адрес раньше — показываем его, а не
   * наш осиротевший forwarder. Второй адрес — второй оплачиваемый путь.
   * Истёкший адрес не показываем никогда: он уже неплатежеспособен.
   */
  if (!updated) {
    const fresh = await findOrderById(order.id);
    if (
      fresh?.providerRef &&
      fresh.provider === 'blockbee' &&
      !invoiceExpiredAt(fresh.providerInvoiceExpiresAt)
    ) {
      return invoiceFromExisting({
        order: fresh,
        sku,
        amountUsd,
        discountUsd,
        promoCode,
        reference: fresh.providerRef,
      });
    }
    throw new CheckoutError('METHOD_CONFLICT', 409, 'Счёт по заказу уже выставляется');
  }

  const labels = TICKER_LABELS[created.ticker];

  return {
    orderId: order.id,
    method: 'blockbee',
    tier: order.tier,
    termDays: sku.termDays,
    amountUsd,
    discountUsd,
    promoCode,
    crypto: {
      address: created.addressIn,
      qr: await paymentQrDataUri(created.addressIn),
      coin: created.ticker,
      asset: labels.asset,
      network: labels.network,
      expiresAt,
      minimumCoin: created.minimumTransactionCoin,
    },
  };
}

async function invoiceFromExisting(input: {
  order: MarketplaceOrder;
  sku: AgentResolvedSku;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  reference: string;
}): Promise<CheckoutInvoiceDto> {
  const { order, sku, amountUsd, discountUsd, promoCode, reference } = input;

  if (order.provider === 'manual') {
    return {
      orderId: order.id,
      method: 'manual',
      tier: order.tier,
      termDays: sku.termDays,
      amountUsd,
      discountUsd,
      promoCode,
      bank: { reference, requisites: bankRequisites() },
    };
  }

  const labels = TICKER_LABELS[blockbeeTicker()];
  const expiresAt =
    order.providerInvoiceExpiresAt ?? new Date(Date.now() + INVOICE_TTL_MS).toISOString();

  return {
    orderId: order.id,
    method: 'blockbee',
    tier: order.tier,
    termDays: sku.termDays,
    amountUsd,
    discountUsd,
    promoCode,
    crypto: {
      address: reference,
      qr: await paymentQrDataUri(reference),
      coin: blockbeeTicker(),
      asset: labels.asset,
      network: labels.network,
      expiresAt,
      minimumCoin: 0,
    },
  };
}
