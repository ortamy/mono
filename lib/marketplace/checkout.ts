import { TICKER_LABELS, blockbeeConfigured, blockbeeTicker, createBlockbeeAddress, createPaymentToken, BlockBeeError } from '@/lib/payments/blockbee';import { INTENT_TTL_MINUTES, MIN_REUSE_VALIDITY_MS, closeIntent, createPaymentIntent, findIntentById } from '@/lib/payments/intents';
import { usdToStable } from '@/lib/payments/plans';
import { paymentQrDataUri } from '@/lib/payments/qr';
import { pageUrl } from '@/lib/site';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

import type { CheckoutInvoiceDto, CheckoutMethodDto } from './api-types';
import { bankReference, bankRequisites } from './bank';
import { getCatalogItemBySlug } from './catalog';
import { countOrdersWithPromo, findOrderById, updateMarketplaceOrder } from './orders';
import { resolveAgentPaymentSku } from './payments';
import { normalizePromoCode, resolvePromo, type PromoResolution } from './promos';
import type { MarketplaceOrder } from './types';

/**
 * Выставление счёта на агента: единственное место, где рождается платёж.
 *
 * Почему отдельный модуль, а не продолжение `/api/payments/blockbee/create`:
 *  - create принимает статический `planId` из env-каталога и про `agent` знает
 *    только сентинел (резолвится асинхронно из БД);
 *  - здесь нужна проверка владения заказом и его статуса;
 *  - промокод меняет сумму, а сумма должна попасть в интент до выставления
 *    адреса, иначе вебхук закроет платёж как недоплату.
 *
 * Модуль намеренно не знает про HTTP: route handler переводит `CheckoutError`
 * в статусы, а тесты зовут функции напрямую.
 */

export type CheckoutErrorCode =
  | 'ORDER_NOT_FOUND'
  | 'ORDER_CLOSED'
  | 'ORDER_PAID'
  | 'PRODUCT_UNAVAILABLE'
  | 'CRYPTO_UNAVAILABLE'
  | 'METHOD_CONFLICT'
  | 'PROMO_REJECTED'
  | 'PROVIDER_ERROR';

export class CheckoutError extends Error {
  readonly code: CheckoutErrorCode;
  readonly status: number;
  /** Причина отказа промокода: `unknown` | `expired` | `tier` | `limit`. */
  readonly reason?: string;

  constructor(code: CheckoutErrorCode, status: number, message: string, reason?: string) {
    super(message);
    this.name = 'CheckoutError';
    this.code = code;
    this.status = status;
    this.reason = reason;
  }
}

const OPEN_ORDER_STATUSES: readonly MarketplaceOrder['status'][] = ['requested', 'pending_payment'];

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/**
 * Поля промокода — только когда скидка есть.
 *
 * Колонки появились в миграции 087; писать их всегда значило бы сломать
 * выставление счёта на базе, где миграция ещё не применена. Без промокода
 * `promo_code`/`discount_usd` остаются нетронутыми (default 0/NULL).
 */
function promoFields(promoCode: string | null, discountUsd: number) {
  return promoCode ? { promoCode, discountUsd } : {};
}

async function loadOwnedOrder(accountId: string, orderId: string): Promise<MarketplaceOrder> {
  const order = await findOrderById(orderId);
  // Чужой заказ — это 404, а не 403: не подтверждаем существование чужих id.
  if (!order || order.accountId !== accountId) {
    throw new CheckoutError('ORDER_NOT_FOUND', 404, 'Заказ не найден');
  }

  if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'expired') {
    throw new CheckoutError('ORDER_CLOSED', 409, 'Заказ закрыт — создайте новый');
  }
  if (order.status === 'paid' || order.status === 'granted') {
    throw new CheckoutError('ORDER_PAID', 409, 'Заказ уже оплачен');
  }
  if (!OPEN_ORDER_STATUSES.includes(order.status)) {
    throw new CheckoutError('ORDER_CLOSED', 409, 'Заказ нельзя оплатить');
  }

  return order;
}

/** Цена и срок — только из БД. Клиент их не присылает ни на одном шаге. */
async function skuForOrder(order: MarketplaceOrder) {
  const sku = await resolveAgentPaymentSku(order.productId, order.tier);
  if (!sku) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 409, 'Товар снят с продажи');
  }
  return sku;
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

/**
 * Сумма к оплате по цене каталога и промокоду. Чистая функция: её проверяет
 * тест без сети и БД, а `startAgentCheckout` использует тот же расчёт, что
 * показывает клиенту — иначе UI и счёт разошлись бы на копейку.
 */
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

/**
 * Предпросмотр скидки. Сервер считает сумму сам — фронтенд только показывает.
 * Заказ ещё не нужен: клиент может примерить код до нажатия «Оплатить».
 */
export async function previewPromo(input: PromoPreviewInput): Promise<PromoResolution> {
  const product = await getCatalogItemBySlug(input.productSlug);
  if (!product) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 404, 'Агент не найден');
  }

  const sku = await resolveAgentPaymentSku(product.id, input.tier);
  if (!sku) {
    throw new CheckoutError('PRODUCT_UNAVAILABLE', 409, 'Товар снят с продажи');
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
 * Повторный вызов идемпотентен: если по заказу уже есть открытый интент с той же
 * суммой и тем же тарифом, отдаём его адрес, а не плодим forwarder-адреса.
 * Смена тарифа создаёт другой заказ — следовательно, другой счёт.
 */
export async function startAgentCheckout(input: StartCheckoutInput): Promise<CheckoutInvoiceDto> {
  const order = await loadOwnedOrder(input.accountId, input.orderId);
  const sku = await skuForOrder(order);

  // Пока счёт не выставлен, метод можно менять. Как только появился адрес или
  // номер ручного счёта — второй метод означал бы второй платёж по тому же
  // заказу, поэтому просим новый заказ.
  if (input.method === 'blockbee' && order.providerPaymentId) {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'По заказу уже выставлен ручной счёт');
  }
  if (input.method === 'manual' && order.paymentIntentId) {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'По заказу уже выставлен криптосчёт');
  }

  const rawCode = normalizePromoCode(input.promoCode);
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

  /*
   * Счёт уже выставлен, а промокод поменялся — это второй платёж по тому же
   * заказу. Старый адрес/реквизиты ещё живут, поэтому молча менять сумму
   * нельзя: клиент может заплатить по старой. Просим новый заказ.
   */
  if ((order.paymentIntentId || order.providerPaymentId) && promoCode !== order.promoCode) {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'Счёт уже выставлен — создайте новый заказ');
  }

  if (input.method === 'manual') {
    return startManualCheckout({ order, amountUsd, discountUsd, promoCode, termDays: sku.termDays });
  }

  return startBlockbeeCheckout({
    order,
    amountUsd,
    discountUsd,
    promoCode,
    termDays: sku.termDays,
  });
}

/* -------------------------------------------------------------------------- */
/* Крипта                                                                     */
/* -------------------------------------------------------------------------- */

interface InvoiceCore {
  order: MarketplaceOrder;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  termDays: number | null;
}

async function startBlockbeeCheckout(core: InvoiceCore): Promise<CheckoutInvoiceDto> {
  const { order, amountUsd, discountUsd, promoCode, termDays } = core;

  // Fail-closed: без ключа адрес не выставить. Клиент должен увидеть честное
  // «крипта недоступна» и переключиться на банк, а не ждать мёртвую кнопку.
  if (!blockbeeConfigured()) {
    throw new CheckoutError('CRYPTO_UNAVAILABLE', 503, 'Приём криптоплатежей не настроен');
  }

  const reusable = await reusableIntentForOrder(order, amountUsd);
  if (reusable) {
    const labels = TICKER_LABELS[reusable.coin as keyof typeof TICKER_LABELS] ?? TICKER_LABELS[blockbeeTicker()];
    const updated = await updateMarketplaceOrder(order.id, {
      status: 'pending_payment',
      provider: 'blockbee',
      amountUsd,
      ...promoFields(promoCode, discountUsd),
    });

    return {
      orderId: order.id,
      method: 'blockbee',
      tier: order.tier,
      termDays: updated?.termDays ?? termDays,
      amountUsd,
      discountUsd,
      promoCode,
      crypto: {
        address: reusable.addressIn,
        qr: await paymentQrDataUri(reusable.addressIn),
        coin: reusable.coin,
        asset: labels.asset,
        network: labels.network,
        expiresAt: reusable.expiresAt,
        minimumCoin: 0,
      },
    };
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
  const expiresAt = new Date(Date.now() + INTENT_TTL_MINUTES * 60_000).toISOString();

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

  const labels = TICKER_LABELS[created.ticker];

  // Интент нужен сверке брошенных счетов. Его сбой не отменяет показ адреса:
  // подписанный токен уже несёт productId/tier/orderId/amountUsd, и вебхук
  // выдаст доступ даже без строки интента.
  let intentId: string | null = order.paymentIntentId;
  try {
    const intent = await createPaymentIntent({
      token,
      accountId: order.accountId,
      planId: 'agent',
      productId: order.productId,
      tier: order.tier,
      coin: created.ticker,
      addressIn: created.addressIn,
      amountUsd,
      ttlMinutes: INTENT_TTL_MINUTES,
    });
    intentId = intent.id;
  } catch (error) {
    console.warn(
      '[marketplace/checkout] intent not stored:',
      error instanceof Error ? error.message : error,
    );
    intentId = null;
  }

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'pending_payment',
    provider: 'blockbee',
    amountUsd,
    ...promoFields(promoCode, discountUsd),
    paymentIntentId: intentId,
  });

  return {
    orderId: order.id,
    method: 'blockbee',
    tier: order.tier,
    termDays: updated?.termDays ?? termDays,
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

/**
 * Тот же счёт по тому же заказу.
 *
 * `findReusableIntent` для агента отключён намеренно (разные товары получили бы
 * один адрес), поэтому переиспользование идёт строго через
 * `order.payment_intent_id`: заказ уже фиксирует продукт и тариф.
 */
async function reusableIntentForOrder(order: MarketplaceOrder, amountUsd: number) {
  if (!order.paymentIntentId) return null;

  const intent = await findIntentById(order.paymentIntentId).catch(() => null);
  if (!intent || intent.status !== 'open') return null;
  if (intent.productId !== order.productId || intent.tier !== order.tier) return null;
  if (roundMoney(intent.amountUsd) !== roundMoney(amountUsd)) {
    // Цена изменилась или применили другой промокод: старый адрес уже не
    // соответствует сумме, закрываем его и выставляем новый.
    await closeIntent(intent.id, 'expired').catch(() => undefined);
    return null;
  }
  if (Date.parse(intent.expiresAt) - Date.now() < MIN_REUSE_VALIDITY_MS) return null;

  return intent;
}

/* -------------------------------------------------------------------------- */
/* Ручной перевод                                                             */
/* -------------------------------------------------------------------------- */

async function startManualCheckout(core: InvoiceCore): Promise<CheckoutInvoiceDto> {
  const { order, amountUsd, discountUsd, promoCode, termDays } = core;
  const reference = bankReference(order.id);

  const updated = await updateMarketplaceOrder(order.id, {
    status: 'pending_payment',
    provider: 'manual',
    amountUsd,
    ...promoFields(promoCode, discountUsd),
    providerPaymentId: reference,
  });

  const requisites = bankRequisites();

  /*
   * Уведомление админу — best-effort: заказ уже создан и виден в
   * /admin/marketplace, поэтому сбой Telegram не должен ронять оплату.
   * Реквизиты в сообщение не кладём: они в env и не должны гулять по чатам.
   */
  await sendTelegram(
    [
      '<b>Новый заказ: ручной перевод</b>',
      `Заказ: ${escapeHtml(reference)}`,
      `Сумма: $${amountUsd.toFixed(2)}${discountUsd > 0 ? ` (скидка $${discountUsd.toFixed(2)})` : ''}`,
      `Тариф: ${escapeHtml(order.tier)}`,
      requisites ? 'Реквизиты заданы — клиент видит их в модалке.' : 'Реквизиты не заданы — отправьте клиенту вручную.',
    ].join('\n'),
  ).catch(() => undefined);

  return {
    orderId: order.id,
    method: 'manual',
    tier: order.tier,
    termDays: updated?.termDays ?? termDays,
    amountUsd,
    discountUsd,
    promoCode,
    bank: { reference, requisites },
  };
}
