import { NextResponse, after, type NextRequest } from 'next/server';

import { generateCompetitorReport } from '@/lib/competitor/scan';
import {
  fetchBlockbeePaymentInfo,
  isAcceptedTicker,
  parseBlockbeeNotification,
  parsePaymentToken,
  verifyBlockbeeSignature,
  type BlockbeeNotification,
  type BlockbeeTicker,
} from '@/lib/payments/blockbee';
import { paymentNote, notifyPaymentProblem } from '@/lib/payments/activate';
import { MarketplaceOrderStateError } from '@/lib/marketplace/activate';
import {
  expectedUsdForSku,
  fulfillPaidSku,
  resolveSkuForClaims,
} from '@/lib/payments/fulfill';
import { closeIntent, findIntentByToken } from '@/lib/payments/intents';
import { markCheckoutPending, settleGuestCheckout } from '@/lib/payments/checkout';
import { notifyCheckoutPaid, notifyCheckoutUnderpaid } from '@/lib/payments/checkout-notify';
import { deliverPaidEmail } from '@/lib/email/deliver-paid';
import { isAeoServicePlanId } from '@/lib/payments/service-plans';
import { isAmountSufficient } from '@/lib/payments/plans';
import { pageUrl } from '@/lib/site';

/**
 * Вебхук BlockBee: адрес оплачен.
 *
 * Правила, без которых этот роут опаснее, чем полезен:
 *
 * 1. **Подпись проверяется до разбора тела.** BlockBee подписывает RSA-SHA256:
 *    для GET — полный URL, для POST — сырое тело. Поэтому сначала проверка, и
 *    только потом JSON/query разбор: иначе поддельный вебхук успел бы завести
 *    объекты до отказа.
 * 2. **Сумма решает, а не подтверждает.** У BlockBee нет счёта с суммой — есть
 *    адрес. Значит любой платёж на адрес придёт как `pending=0`, включая $1 за
 *    тариф $199. Поэтому сумма сверяется с каталогом и при недоплате тариф НЕ
 *    включается, а админу уходит сообщение с txid.
 * 3. **Ответ `*ok*` останавливает повторы.** BlockBee повторяет любой не-2xx.
 *    Поэтому 5xx отдаём только там, где повтор действительно поможет (лежит БД,
 *    провайдер ещё не подтвердил перевод), а «повторять бессмысленно» (чужой
 *    токен, неизвестный тикер, адрес не совпал) — 200 плюс предупреждение.
 * 4. **Идемпотентность по адресу счёта** (`payments.note`), а не по памяти
 *    процесса: повтор вебхука после рестарта не должен включить тариф дважды, а
 *    сверка cron должна опознать уже обработанный счёт, зная только адрес.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** BlockBee ждёт ровно этот текст, иначе повторяет уведомление. */
function ack(): NextResponse {
  return new NextResponse('*ok*', {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function fail(status: number, message: string): NextResponse {
  return new NextResponse(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * Поставить письмо «оплата получена» в фон.
 *
 * `after()` выполняется после ответа `*ok*`, поэтому медленный или лежащий
 * Resend не задерживает вебхук и не превращает подтверждение оплаты в 5xx.
 * Гарантии здесь нет: процесс может умереть сразу после ответа. Долг по письму
 * живёт в БД (`paid` + `email_sent_at is null`), и его добирает cron-свип.
 *
 * try/catch снаружи — на случай, если `after()` вызовут вне request scope
 * (тесты, скрипты): тогда письмо не отправлено, но вебхук не падает.
 */
function schedulePaidEmail(sessionId: string): void {
  try {
    after(async () => {
      await deliverPaidEmail(sessionId).catch((error: unknown) => {
        console.warn(
          '[api/payments/blockbee/callback] email delivery failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/payments/blockbee/callback] email not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Поставить скан конкурента в фон после оплаты.
 *
 * После ответа `*ok*`, а не до него: скан ходит в чужую сеть и занимает секунды,
 * BlockBee не должен из-за него ретраить подтверждение оплаты. Гарантии у
 * `after()` нет (процесс может умереть) — долг добирает GET `/api/competitor-report`:
 * строка отчёта живёт в БД, и её статус `pending`/`running` можно перехватить.
 *
 * Идемпотентность: `generateCompetitorReport` сам делает create-if-absent и
 * атомарный claim, поэтому повторный вебхук не запустит второй сканер.
 */
function scheduleCompetitorScan(sessionId: string): void {
  try {
    after(async () => {
      await generateCompetitorReport(sessionId).catch((error: unknown) => {
        console.warn(
          '[api/payments/blockbee/callback] competitor scan failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/payments/blockbee/callback] competitor scan not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Проверка подписи.
 *
 * Для GET подписан полный URL запроса. Собираем его от публичного корня, а не от
 * `request.url`: за прокси Render присылает внутренний хост, и проверка падала бы
 * на каждом платеже. Второй попыткой берём `request.url` — на случай, если
 * провайдер вызвал другой путь (например, без слэша на конце).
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

/** Сколько реально пришло: `value_coin` до комиссии провайдера. */
function paidUsd(notification: BlockbeeNotification, priceFromProvider: number): number {
  if (Number.isFinite(notification.valueCoin)) {
    // Стейблкоин: 1:1 к USD. Если провайдер прислал цену USDT в USD, умножаем —
    // но только когда она осмысленная, иначе считаем паритетом.
    const price = Number.isFinite(priceFromProvider) && priceFromProvider > 0 ? priceFromProvider : 1;
    return notification.valueCoin * price;
  }
  return Number.NaN;
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const rawBody = request.method === 'GET' ? '' : await request.text().catch(() => '');

  if (!signatureValid(request, rawBody)) {
    // Подпись не сошлась — это либо не BlockBee, либо у нас сломан конфиг.
    console.warn('[api/payments/blockbee/callback] signature mismatch');
    return fail(401, 'invalid signature');
  }

  // GET: всё в query. POST: query (токен) + form-urlencoded тело.
  const params =
    request.method === 'GET'
      ? new URLSearchParams(request.nextUrl.searchParams)
      : new URLSearchParams(`${request.nextUrl.searchParams.toString()}&${rawBody}`);

  const notification = parseBlockbeeNotification(params);
  if (!notification) {
    // Без uuid/address_in/txid уведомление ничего не идентифицирует, повтором
    // это не лечится.
    await notifyPaymentProblem('Вебхук BlockBee без обязательных полей', {
      query: params.toString().slice(0, 500),
    });
    return ack();
  }

  // Мемпул: деньги ещё не подтверждены. Тариф не включаем, повтор не нужен —
  // подтверждение придёт отдельным вебхуком.
  if (notification.pending) {
    /*
     * Гостевой счёт получает промежуточный `pending`, чтобы модалка показала
     * «транзакция в сети», а не «ожидаем оплату» ещё минуту. Best-effort:
     * сбой записи не должен превращать pending-вебхук в 5xx (BlockBee начнёт
     * ретраить мемпул, а подтверждение всё равно придёт отдельно).
     */
    const pendingClaims = parsePaymentToken(params.get('t'));
    if (pendingClaims?.checkoutId) {
      await markCheckoutPending(pendingClaims.checkoutId).catch((error: unknown) => {
        console.warn(
          '[api/payments/blockbee/callback] pending session not marked:',
          error instanceof Error ? error.message : error,
        );
      });
    }

    console.info('[api/payments/blockbee/callback] pending payment seen:', notification.uuid);
    return ack();
  }

  if (!isAcceptedTicker(notification.coin)) {
    await notifyPaymentProblem('Неизвестный тикер в платеже', {
      coin: notification.coin,
      uuid: notification.uuid,
    });
    return ack();
  }

  const token = params.get('t');
  const claims = parsePaymentToken(token);
  if (!claims) {
    await notifyPaymentProblem('Токен счёта недействителен (чужой или просроченный)', {
      uuid: notification.uuid,
      txid: notification.txidIn,
      address: notification.addressIn,
    });
    return ack();
  }

  /*
   * Адрес оплаты из вебхука сверяем с выданным на этот счёт. Совпадение не
   * доказывает подлинность (его доказывает подпись), но ловит класс ошибок
   * «вебхук от другого счёта доехал до нашего callback-URL»: такое лучше
   * разобрать руками, чем включить тариф не тому.
   */
  const intent = await findIntentByToken(token ?? '').catch(() => null);
  if (intent && intent.addressIn && intent.addressIn !== notification.addressIn) {
    await notifyPaymentProblem('Адрес в вебхуке не совпал с выданным', {
      expected: intent.addressIn,
      actual: notification.addressIn,
      uuid: notification.uuid,
    });
    return ack();
  }

  const sku = await resolveSkuForClaims(claims, intent);
  if (!sku) {
    await notifyPaymentProblem('Тариф, аддон или агент в токене счёта не настроен', {
      plan: claims.planId,
      productId: claims.productId ?? '—',
      tier: claims.tier ?? '—',
      uuid: notification.uuid,
    });
    return ack();
  }

  /*
   * Перепроверка у провайдера. Сбой запроса не блокирует активацию: подпись уже
   * проверена, а провайдер мог не отдать /info/ из-за таймаута. А вот явное
   * «ещё не подтверждено» от провайдера — повод попросить повтор: деньги
   * появятся через минуту, и вебхук придёт снова.
   */
  const info = await fetchBlockbeePaymentInfo({
    addressIn: notification.addressIn,
    ticker: notification.coin as BlockbeeTicker,
  });
  if (info) {
    const infoPending = info.pending === 1 || info.pending === '1' || info.pending === true;
    if (infoPending) {
      return fail(503, 'not confirmed yet');
    }
  }

  const received = paidUsd(notification, notification.price);

  /*
   * Гостевой AEO-счёт: аккаунта нет, `activatePlan` неприменим. Заявка живёт в
   * `aeo_checkout_sessions`; сумма и адрес сверяются с ней, а не с телом
   * вебхука. Идемпотентность — CAS по статусу сессии внутри settle.
   */
  if (sku.kind === 'service') {
    const servicePlanId = claims.planId;
    if (!isAeoServicePlanId(servicePlanId)) {
      await notifyPaymentProblem('AEO-токен с некорректным SKU', {
        plan: claims.planId,
        uuid: notification.uuid,
      });
      return ack();
    }

    const sessionId = claims.checkoutId ?? intent?.checkoutId ?? null;
    if (!sessionId) {
      await notifyPaymentProblem('AEO-платёж без checkout-сессии', {
        plan: claims.planId,
        address: notification.addressIn,
        uuid: notification.uuid,
      });
      return ack();
    }

    if (!Number.isFinite(received)) {
      await notifyPaymentProblem('AEO-вебхук без суммы', {
        session: sessionId,
        uuid: notification.uuid,
        address: notification.addressIn,
      });
      return ack();
    }

    let settlement;
    try {
      settlement = await settleGuestCheckout({
        sessionId,
        planId: servicePlanId,
        addressIn: notification.addressIn,
        receivedUsd: received,
        providerPaymentId: notification.uuid,
        paidAt: new Date().toISOString(),
      });
    } catch (error) {
      // Упали на БД — просим повтор: он безопасен, settle идемпотентен.
      console.error(
        '[api/payments/blockbee/callback] guest settlement failed:',
        error instanceof Error ? error.message : error,
      );
      return fail(500, 'guest settlement failed');
    }

    if (settlement.result === 'paid') {
      await notifyCheckoutPaid({
        session: settlement.session,
        receivedUsd: received,
        late: settlement.late,
        source: 'webhook',
      });
      if (intent) await closeIntent(intent.id, 'paid').catch(() => undefined);
      schedulePaidEmail(settlement.session.id);
      if (settlement.session.planId === 'aeo_competitor') {
        scheduleCompetitorScan(settlement.session.id);
      }
    } else if (settlement.result === 'underpaid') {
      await notifyCheckoutUnderpaid({
        session: settlement.session,
        receivedUsd: received,
        source: 'webhook',
      });
      if (intent) await closeIntent(intent.id, 'underpaid').catch(() => undefined);
    } else if (settlement.result === 'duplicate') {
      console.info('[api/payments/blockbee/callback] duplicate AEO payment:', sessionId);
      // Повтор вебхука не должен запускать второй скан, но может добрать первый,
      // если прошлый процесс умер до `after()`. Скан идемпотентен по строке БД.
      if (settlement.session?.planId === 'aeo_competitor') {
        scheduleCompetitorScan(settlement.session.id);
      }
    } else if (settlement.result === 'mismatch' || settlement.result === 'not_found') {
      await notifyPaymentProblem('AEO-платёж не сопоставлен со счётом', {
        session: sessionId,
        address: notification.addressIn,
        uuid: notification.uuid,
      });
    } else {
      console.warn('[api/payments/blockbee/callback] AEO payment skipped:', sessionId);
    }

    return ack();
  }

  /*
   * Ключ идемпотентности — адрес счёта, а не uuid транзакции.
   *
   * Причина: сверка (cron) знает только адрес и больше ничего, а вебхук может не
   * дойти. Если бы вебхук писал `note` по uuid, а сверка — по адресу, то платёж,
   * обработанный обоими путями, дал бы две активации. Адрес же однозначно
   * идентифицирует счёт: он выдаётся на инвойс и не переиспользуется.
   */
  const note = paymentNote('blockbee', notification.addressIn);

  /*
   * Цена аддона может измениться между выставлением счёта и вебхуком. Ожидаем
   * сумму из сохранённого интента: клиент платил по той цифре, которую видел.
   * У тарифа цена каталога стабильна, там fallback на каталог безопасен.
   */
  const expectedUsd = expectedUsdForSku(sku, intent, claims.amountUsd);

  if (!isAmountSufficient(received, expectedUsd)) {
    // Недоплата: денег пришло меньше прайса. Уровень не включаем — решает админ.
    if (intent) await closeIntent(intent.id, 'underpaid').catch(() => undefined);

    await notifyPaymentProblem('Недоплата: уровень не активирован', {
      tariff: `${sku.title} ($${expectedUsd})`,
      received: Number.isFinite(received) ? `$${Math.round(received * 100) / 100}` : 'неизвестно',
      txid: notification.txidIn,
      uuid: notification.uuid,
      'адрес оплаты': notification.addressIn,
      'адрес выплаты': notification.addressOut,
    });
    return ack();
  }

  // Сюда доходят только подписочные/аддон/агентские счета: у них аккаунт
  // обязателен. Гость обработан выше и в `fulfillPaidSku` не попадает.
  if (!claims.accountId) {
    await notifyPaymentProblem('Токен счёта без аккаунта', {
      plan: claims.planId,
      address: notification.addressIn,
      uuid: notification.uuid,
    });
    return ack();
  }
  const accountId = claims.accountId;

  try {
    const result = await fulfillPaidSku({
      sku,
      accountId,
      orderId: claims.orderId,
      note,
      provider: 'blockbee',
      providerPaymentId: notification.uuid,
      amountUsd: expectedUsd,
      paidAt: new Date().toISOString(),
      source: 'webhook',
      paymentIntentId: intent?.id ?? null,
      // Фактически пересланная сумма (после 1% BlockBee) — в книгу она не идёт,
      // но по ней потом сверяют платёж с транзакцией в блокчейне.
      forwardedUsd: Number.isFinite(notification.valueForwardedCoin)
        ? notification.valueForwardedCoin
        : undefined,
    });

    if (result.status === 'duplicate') {
      console.info('[api/payments/blockbee/callback] duplicate webhook:', note);
    }

    if (intent) await closeIntent(intent.id, 'paid').catch(() => undefined);

    return ack();
  } catch (error) {
    /*
     * Заказ отменён или счёт не совпал с ним: повтор вебхука не поможет, а
     * деньги уже пришли. Отвечаем 200 (BlockBee перестанет ретраить) и зовём
     * человека — иначе платёж зависнет навсегда.
     */
    if (error instanceof MarketplaceOrderStateError) {
      await notifyPaymentProblem('Оплата по закрытому или чужому заказу', {
        заказ: error.orderId,
        причина: error.reason === 'closed' ? 'заказ закрыт' : 'счёт не совпал с заказом',
        uuid: notification.uuid,
        адрес: notification.addressIn,
      }).catch(() => undefined);
      return ack();
    }

    // Упали на записи в БД — просим повтор: он безопасен, активация идемпотентна.
    console.error(
      '[api/payments/blockbee/callback]',
      error instanceof Error ? error.message : error,
    );
    return fail(500, 'activation failed');
  }
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
