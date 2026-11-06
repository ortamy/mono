import { TICKER_LABELS, blockbeeConfigured, blockbeeTicker, createBlockbeeAddress, createPaymentToken, BlockBeeError } from '@/lib/payments/blockbee';import { INTENT_TTL_MINUTES, MIN_REUSE_VALIDITY_MS, closeIntent, createPaymentIntent, findIntentById, type PaymentIntent } from '@/lib/payments/intents';
import { usdToStable } from '@/lib/payments/plans';
import { paymentQrDataUri } from '@/lib/payments/qr';
import { pageUrl } from '@/lib/site';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

import type { CheckoutInvoiceDto, CheckoutMethodDto } from './api-types';
import { bankReference, bankRequisites } from './bank';
import { BUNDLE_PROMO_ALLOWED, bundleOwnershipConflict, ownBundleInstall } from './bundle';
import { getCatalogItemBySlug } from './catalog';
import { listInstalls } from './entitlements';
import {
  attachInvoice,
  claimInvoiceStart,
  countOrdersWithPromo,
  findOrderById,
  releaseDeadInvoice,
  releaseInvoiceClaim,
  updateMarketplaceOrder,
} from './orders';
import { resolveAgentPaymentSku, type AgentResolvedSku } from './payments';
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
  | 'PROVIDER_ERROR'
  | 'BUNDLE_COMPONENT_ACTIVE'
  | 'BUNDLE_ALREADY_ACTIVE'
  | 'BUNDLE_PROMO_NOT_ALLOWED';

export class CheckoutError extends Error {
  readonly code: CheckoutErrorCode;
  readonly status: number;
  /** Причина отказа промокода: `unknown` | `expired` | `tier` | `limit`. */
  readonly reason?: string;
  /** Машинные подробности для UI: какие компоненты уже активны и до когда. */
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

/**
 * Второй барьер владения — перед выставлением счёта.
 *
 * Первый стоит на создании заказа (в роуте). Между ними есть окно, в котором
 * клиент в другой вкладке покупает один из агентов связки. Если проверить
 * только там, останется заказ, который нельзя выдать, но за который уже
 * выставлен счёт. Здесь дешевле: до вызова провайдера.
 */
async function assertBundleAvailable(
  accountId: string,
  sku: AgentResolvedSku,
  order: MarketplaceOrder,
): Promise<void> {
  if (sku.productKind !== 'bundle') return;

  const installs = await listInstalls(accountId);

  const active = ownBundleInstall(installs, sku.productId);
  if (active) {
    throw new CheckoutError(
      'BUNDLE_ALREADY_ACTIVE',
      409,
      'Связка уже активна — продление оформляется отдельно',
      undefined,
      { expiresAt: active.expiresAt },
    );
  }

  /*
   * Проверяем тот состав, который будет выдан. Если снимок уже есть, живой
   * состав связки мог измениться: блокировать оплату агентом, которого в
   * заказе нет, — это ложный отказ.
   */
  const components =
    order.itemsSnapshot && order.itemsSnapshot.length >= 2
      ? order.itemsSnapshot.map((item) => ({ productId: item.productId, slug: item.slug }))
      : sku.components;

  const conflict = bundleOwnershipConflict(installs, components);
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

  // Предпросмотр обязан врать так же, как оплата: иначе клиент увидит скидку,
  // которой на связке не будет.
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
 * Повторный вызов идемпотентен: если по заказу уже есть открытый интент с той же
 * суммой и тем же тарифом, отдаём его адрес, а не плодим forwarder-адреса.
 * Смена тарифа создаёт другой заказ — следовательно, другой счёт.
 */
export async function startAgentCheckout(input: StartCheckoutInput): Promise<CheckoutInvoiceDto> {
  const order = await loadOwnedOrder(input.accountId, input.orderId);
  const sku = await skuForOrder(order);

  // Владение проверяем до счёта: иначе оплатим товар, который нельзя выдать.
  await assertBundleAvailable(input.accountId, sku, order);

  // Пока счёт не выставлен, метод можно менять. Как только появился адрес или
  // номер ручного счёта — второй метод означал бы второй платёж по тому же
  // заказу, поэтому просим новый заказ.
  if (input.method === 'blockbee' && order.providerPaymentId) {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'По заказу уже выставлен ручной счёт');
  }
  if (input.method === 'manual' && order.paymentIntentId) {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'По заказу уже выставлен криптосчёт');
  }
  /*
   * Интент мог не сохраниться (база интентов недоступна), но адрес уже выдан и
   * `provider` переключён на blockbee. Второй счёт «в банк» по тому же заказу
   * означал бы два оплачиваемых пути — просим новый заказ.
   */
  if (input.method === 'manual' && order.provider === 'blockbee') {
    throw new CheckoutError('METHOD_CONFLICT', 409, 'По заказу уже выставлен криптосчёт');
  }

  const rawCode = normalizePromoCode(input.promoCode);
  /*
   * Решение D3: на связки промокод не действует. В цене уже заложены −15%, а
   * DENTAL50 даёт ещё −50% — суммарно −57.5%, то есть проданная в минус связка.
   */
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
    return invoiceFromReusable({ order, intent: reusable, amountUsd, discountUsd, promoCode, termDays });
  }

  /*
   * Интент есть, но живым его использовать нельзя: истёк, почти истёк или сумма
   * разошлась. Без этого шага заказ навсегда остался бы в `pending_payment`:
   * переиспользовать нельзя, claim требует пустой `payment_intent_id`, банк по
   * тому же заказу закрыт конфликтом метода, а новый заказ не создать — POST
   * /orders переиспользует открытый. Клиент получал бы вечный 409.
   */
  if (order.paymentIntentId) {
    await releaseDeadInvoice(order.id, order.paymentIntentId).catch(() => undefined);
  }

  /*
   * P0: захват права выставить счёт ДО обращения к провайдеру.
   *
   * Раньше адрес создавался первым, а `payment_intent_id` записывался последним.
   * Два одновременных `pay` оба видели пустой интент, оба получали валидный
   * адрес и оба записывались в заказ — в итоге два оплачиваемых адреса на один
   * заказ, то есть двойное списание. Теперь провайдер вызывается только после
   * того, как заказ атомарно перешёл `requested → pending_payment`.
   */
  const claimed = await claimInvoiceStart(order.id);
  if (!claimed) {
    const fresh = await findOrderById(order.id);
    if (!fresh) throw new CheckoutError('ORDER_NOT_FOUND', 404, 'Заказ не найден');

    // Пока мы шли сюда, соседний запрос успел сохранить интент — переиспользуем.
    const again = await reusableIntentForOrder(fresh, amountUsd);
    if (again) {
      return invoiceFromReusable({
        order: fresh,
        intent: again,
        amountUsd,
        discountUsd,
        promoCode,
        termDays,
      });
    }

    throw new CheckoutError(
      'METHOD_CONFLICT',
      409,
      'Счёт по заказу уже выставляется — попробуйте через минуту',
    );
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
    // Захват отпускаем сразу: клиент должен иметь возможность нажать
    // «Оплатить» снова, не дожидаясь истечения lease.
    await releaseInvoiceClaim(order.id).catch(() => undefined);
    if (error instanceof BlockBeeError) {
      console.warn('[marketplace/checkout] blockbee failed:', error.status, error.message);
      throw new CheckoutError('PROVIDER_ERROR', 502, 'Платёжный провайдер не ответил');
    }
    throw error;
  }

  const labels = TICKER_LABELS[created.ticker];

  // Интент нужен сверке брошенных счетов. Его сбой не отменяет показ адреса:
  // подписанный токен уже несёт productId/tier/orderId/amountUsd, и вебхук
  // выдаст доступ даже без строки интента. Захват в этом случае защищает lease.
  let intentId: string | null = null;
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

  const updated = await attachInvoice(order.id, {
    paymentIntentId: intentId,
    provider: 'blockbee',
    amountUsd,
    ...promoFields(promoCode, discountUsd),
    termDays,
  });

  /*
   * attach вернул null — значит, после истечения lease соседний запрос успел
   * записать свой интент. Наш адрес уже создан, но показывать его нельзя:
   * клиент увидел бы адрес, о котором интент ничего не знает. Отдаём чужой.
   */
  if (!updated) {
    const fresh = await findOrderById(order.id);
    const again = fresh ? await reusableIntentForOrder(fresh, amountUsd) : null;
    if (fresh && again) {
      return invoiceFromReusable({
        order: fresh,
        intent: again,
        amountUsd,
        discountUsd,
        promoCode,
        termDays,
      });
    }
    throw new CheckoutError('METHOD_CONFLICT', 409, 'Счёт по заказу уже выставлен — создайте новый');
  }

  return {
    orderId: order.id,
    method: 'blockbee',
    tier: order.tier,
    termDays: updated.termDays ?? termDays,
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
 * Ответ экрана оплаты по уже выставленному счёту.
 *
 * Повторный `pay` не должен плодить адреса и не должен менять сумму: возвращаем
 * тот же адрес, ту же сумму и тот же срок, что видит клиент с первого раза.
 */
async function invoiceFromReusable(input: {
  order: MarketplaceOrder;
  intent: PaymentIntent;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  termDays: number | null;
}): Promise<CheckoutInvoiceDto> {
  const { order, intent, amountUsd, discountUsd, promoCode, termDays } = input;
  const labels = TICKER_LABELS[intent.coin as keyof typeof TICKER_LABELS] ?? TICKER_LABELS[blockbeeTicker()];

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
      address: intent.addressIn,
      qr: await paymentQrDataUri(intent.addressIn),
      coin: intent.coin,
      asset: labels.asset,
      network: labels.network,
      expiresAt: intent.expiresAt,
      minimumCoin: 0,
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
