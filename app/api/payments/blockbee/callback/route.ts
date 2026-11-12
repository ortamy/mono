import { NextResponse, type NextRequest } from 'next/server';

import {
  fetchBlockbeePaymentInfo,
  isAcceptedTicker,
  parseBlockbeeNotification,
  parsePaymentToken,
  verifyBlockbeeSignature,
  type BlockbeeNotification,
  type BlockbeeTicker,
} from '@/lib/payments/blockbee';
import { isAmountSufficient } from '@/lib/payments/plans';
import { MarketplaceOrderStateError, grantMarketplaceOrder } from '@/lib/marketplace/activate';
import { findOrderById, updateMarketplaceOrder } from '@/lib/marketplace/orders';
import { pageUrl } from '@/lib/site';

/**
 * Вебхук BlockBee — только Marketplace.
 *
 * После 105 старых счётов (AEO, Intelligence, подписки виджета) больше нет:
 * остались `orders` (Agent OS, агенты, связки). Поэтому обработчик делает ровно
 * одно:
 *   1. проверяет подпись провайдера до разбора тела;
 *   2. по подписанному токену находит заказ (`o` = orderId);
 *   3. сверяет адрес и сумму;
 *   4. переводит заказ в `paid` и выдаёт доступ через `grantMarketplaceOrder`
 *      (subscriptions/entitlements — единственные таблицы доступа).
 *
 * Идемпотентность: `grantMarketplaceOrder` видит `granted` и возвращает
 * `duplicate`; повторный вебхук не продлевает срок второй раз.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Подтверждение провайдеру.
 *
 * BlockBee считает уведомление доставленным только по телу `*ok*`; JSON он
 * игнорирует и продолжает ретраить вебхук. Ошибки, которые должны приводить к
 * повтору, по-прежнему отдаются через `fail()` как JSON с 5xx.
 */
function ack(): NextResponse {
  return new NextResponse('*ok*', {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

function fail(status: number, message: string): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/**
 * Подпись BlockBee: для POST — сырое тело, для GET — полный URL с query.
 *
 * URL собираем из `pageUrl`, а не из `request.url`: за прокси Render внутренний
 * хост отличается, и проверка падала бы на каждом платеже.
 */
function signatureValid(request: NextRequest, rawBody: string): boolean {
  const signature = request.headers.get('x-ca-signature');
  if (!signature) return false;

  if (request.method !== 'GET') {
    return verifyBlockbeeSignature({ payload: rawBody, signatureBase64: signature });
  }

  const search = request.nextUrl.search || '';
  const candidates = [
    `${pageUrl('/api/payments/blockbee/callback')}${search}`,
    request.url,
  ];

  return candidates.some((payload) =>
    verifyBlockbeeSignature({ payload, signatureBase64: signature }),
  );
}

/** Сколько реально пришло в USD: стейблкоин 1:1, цена провайдера — если есть. */
function paidUsd(notification: BlockbeeNotification): number {
  if (!Number.isFinite(notification.valueCoin)) return Number.NaN;
  const price =
    Number.isFinite(notification.price) && notification.price > 0 ? notification.price : 1;
  return notification.valueCoin * price;
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const rawBody = request.method === 'GET' ? '' : await request.text().catch(() => '');

  if (!signatureValid(request, rawBody)) {
    console.warn('[blockbee/callback] signature mismatch');
    return fail(401, 'invalid signature');
  }

  const params =
    request.method === 'GET'
      ? new URLSearchParams(request.nextUrl.searchParams)
      : new URLSearchParams(`${request.nextUrl.searchParams.toString()}&${rawBody}`);

  const notification = parseBlockbeeNotification(params);
  if (!notification) {
    console.warn('[blockbee/callback] notification without required fields');
    return ack();
  }

  if (notification.pending) {
    console.info('[blockbee/callback] pending payment seen:', notification.uuid);
    return ack();
  }

  if (!isAcceptedTicker(notification.coin)) {
    console.warn('[blockbee/callback] unknown ticker:', notification.coin);
    return ack();
  }

  const claims = parsePaymentToken(params.get('t'));
  if (!claims || !claims.orderId || !claims.accountId) {
    console.warn('[blockbee/callback] invalid or expired invoice token');
    return ack();
  }

  const order = await findOrderById(claims.orderId).catch((error: unknown) => {
    console.error(
      '[blockbee/callback] order read failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  });

  if (!order) {
    console.warn('[blockbee/callback] order not found:', claims.orderId);
    return ack();
  }

  // Токен подписан нами, но сверяем и владельца, и товар: чужой платёж не
  // должен закрыть заказ другого аккаунта.
  if (
    order.accountId !== claims.accountId ||
    order.productId !== claims.productId ||
    order.tier !== claims.tier
  ) {
    console.warn('[blockbee/callback] token does not match order:', claims.orderId);
    return ack();
  }

  if (order.status === 'granted' || order.status === 'fulfilled') {
    console.info('[blockbee/callback] duplicate webhook:', notification.uuid);
    return ack();
  }

  if (order.status === 'cancelled' || order.status === 'refunded' || order.status === 'expired') {
    console.warn('[blockbee/callback] order is closed:', order.id, order.status);
    return ack();
  }

  // Адрес из вебхука должен совпадать с выданным на этот заказ.
  if (order.providerRef && order.providerRef !== notification.addressIn) {
    console.warn('[blockbee/callback] address mismatch:', order.id, notification.addressIn);
    await updateMarketplaceOrder(order.id, {
      error: `address mismatch: ${notification.addressIn}`,
    }).catch(() => undefined);
    return ack();
  }

  // Перепроверка у провайдера: сбой сети не блокирует выдачу, но явное
  // «ещё не подтверждено» — повод попросить повтор.
  const info = await fetchBlockbeePaymentInfo({
    addressIn: notification.addressIn,
    ticker: notification.coin as BlockbeeTicker,
  });
  if (info) {
    const pending = info.pending === 1 || info.pending === '1' || info.pending === true;
    if (pending) return fail(503, 'not confirmed yet');
  }

  const received = paidUsd(notification);
  if (!isAmountSufficient(received, order.amountUsd)) {
    console.warn('[blockbee/callback] underpaid:', {
      order: order.id,
      received,
      expected: order.amountUsd,
    });
    await updateMarketplaceOrder(order.id, {
      status: 'pending_payment',
      error: `underpaid: received ${received.toFixed(2)} of ${order.amountUsd.toFixed(2)}`,
    }).catch(() => undefined);
    return ack();
  }

  const paidAt = new Date().toISOString();
  await updateMarketplaceOrder(order.id, {
    status: 'paid',
    paidAt,
    error: null,
  });

  try {
    await grantMarketplaceOrder({
      orderId: order.id,
      actor: `blockbee:${notification.uuid}`.slice(0, 120),
      recordPayment: true,
      paidAt,
      system: true,
    });
  } catch (error) {
    if (error instanceof MarketplaceOrderStateError) {
      console.error('[blockbee/callback] grant rejected:', error.message);
      await updateMarketplaceOrder(order.id, { error: error.message }).catch(() => undefined);
      return ack();
    }
    console.error(
      '[blockbee/callback] grant failed:',
      error instanceof Error ? error.message : error,
    );
    // 500 — BlockBee повторит вебхук; заказ уже paid, выдача идемпотентна.
    return fail(500, 'grant failed');
  }

  return ack();
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
