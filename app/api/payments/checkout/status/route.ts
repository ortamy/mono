import { NextResponse, type NextRequest } from 'next/server';

import {
  CheckoutStorageError,
  checkoutPlanTitle,
  expireCheckout,
  findCheckoutByPublicToken,
  hashCheckoutToken,
  maskEmail,
  type CheckoutSession,
} from '@/lib/payments/checkout';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/payments/checkout/status?t=<checkoutToken> — поллинг гостевого счёта.
 *
 * Почему отдельный роут, а не чтение `payment_intents` с клиента:
 *  - токен интента — секрет вебхука, его нельзя отдавать в браузер;
 *  - клиенту нужен только статус, сумма и маска email, без адресов и PII;
 *  - статус читается из нашей БД. Истина — вебхук, а не ответ провайдера:
 *    иначе каждая открытая модалка долбила бы BlockBee каждые 5 секунд.
 *
 * Если счёт истёк по TTL, статус лениво переводится в `expired`. Поздняя
 * оплата всё равно принимается в `settleGuestCheckout` (деньги → доступ).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Поллинг раз в 5 секунд = 12 запросов/мин. 120 даёт запас на ретраи, но
 * отсекает скрипт, который перебирает токены.
 */
const STATUS_RATE_LIMIT = { windowMs: 60_000, max: 120 };

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function statusPayload(session: CheckoutSession) {
  return {
    ok: true,
    status: session.status,
    planId: session.planId,
    planTitle: checkoutPlanTitle(session.planId),
    amountUsd: session.amountUsd,
    expiresAt: session.expiresAt,
    paidAt: session.paidAt,
    emailMasked: maskEmail(session.email),
  };
}

export async function GET(request: NextRequest) {
  const token = (request.nextUrl.searchParams.get('t') || '').trim();
  if (token.length < 20 || token.length > 200) {
    return json({ ok: false, code: 'BAD_TOKEN', error: 'Некорректный токен счёта' }, 400);
  }

  // Один токен не должен опрашиваться чаще, чем нужно интерфейсу.
  const tokenLimit = await checkRateLimit(
    `payments:checkout:status:${hashCheckoutToken(token)}`,
    STATUS_RATE_LIMIT,
  );
  if (tokenLimit.limited) {
    return json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов статуса' },
      429,
    );
  }

  try {
    let session = await findCheckoutByPublicToken(token);
    if (!session) {
      // Не различаем «нет такого» и «токен чужой»: 404 на оба случая.
      return json({ ok: false, code: 'NOT_FOUND', error: 'Счёт не найден' }, 404);
    }

    if (
      (session.status === 'open' || session.status === 'pending') &&
      Date.parse(session.expiresAt) <= Date.now()
    ) {
      const expired = await expireCheckout(session.id);
      if (expired) session = expired;
    }

    return json(statusPayload(session));
  } catch (error) {
    if (error instanceof CheckoutStorageError) {
      console.error('[api/payments/checkout/status] storage:', error.message);
      return json({ ok: false, code: 'STORAGE_NOT_READY', error: 'Статус временно недоступен' }, 503);
    }

    console.error(
      '[api/payments/checkout/status]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось прочитать статус' }, 500);
  }
}
