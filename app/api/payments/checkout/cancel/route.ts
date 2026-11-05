import { NextResponse, type NextRequest } from 'next/server';

import {
  CheckoutStorageError,
  expireCheckout,
  findCheckoutByPublicToken,
  hashCheckoutToken,
} from '@/lib/payments/checkout';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/payments/checkout/cancel — отменить открытый гостевой счёт.
 *
 * Зачем: человек передумал или выбрал другой план, пока смотрел на QR. Без
 * отмены сессия висит до TTL, а в админке остаётся «открытый счёт», по которому
 * никто не собирается платить.
 *
 * Правила:
 *  - токен — capability: сессия ищется по SHA-256, сырой токен в БД не лежит;
 *  - CAS `open | pending → expired` делает `expireCheckout` (та же функция, что
 *    TTL-истечение), поэтому гонка с вебхуком не может «отменить» оплату;
 *  - `paid`/`underpaid` не отменяем: деньги уже пришли, решение за админом;
 *  - уже `expired` — это тот же целевой статус, отвечаем 200 идемпотентно.
 *
 * Адрес BlockBee не «деактивируется»: на блокчейне его не отозвать. Поэтому
 * confirm в UI предупреждает «не отправляйте крипту на этот адрес», а поздняя
 * оплата после отмены всё равно будет принята вебхуком (деньги → доступ).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Отмена — редкое действие; 10/мин защищает только от скрипта. */
const CANCEL_RATE_LIMIT = { windowMs: 60_000, max: 10 };

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function tokenFrom(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const value = (payload as { checkoutToken?: unknown }).checkoutToken;
  return typeof value === 'string' ? value.trim() : '';
}

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, code: 'BAD_REQUEST', error: 'Ожидается JSON' }, 400);
  }

  const token = tokenFrom(payload);
  if (token.length < 20 || token.length > 200) {
    return json({ ok: false, code: 'BAD_TOKEN', error: 'Некорректный токен счёта' }, 400);
  }

  const limit = await checkRateLimit(
    `payments:checkout:cancel:${hashCheckoutToken(token)}`,
    CANCEL_RATE_LIMIT,
  );
  if (limit.limited) {
    return json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов отмены' },
      429,
    );
  }

  try {
    const session = await findCheckoutByPublicToken(token);
    if (!session) {
      return json({ ok: false, code: 'NOT_FOUND', error: 'Счёт не найден' }, 404);
    }

    // Деньги уже пришли или пришли частично: отмена — не наше решение.
    if (session.status === 'paid' || session.status === 'underpaid') {
      return json(
        {
          ok: false,
          code: 'NOT_CANCELLABLE',
          status: session.status,
          error: 'Счёт уже оплачен или недоплачен — отменить нельзя',
        },
        400,
      );
    }

    // Идемпотентность: целевой статус уже достигнут (например, TTL или второй
    // клик). UI вправе вернуться к форме.
    if (session.status === 'expired') {
      return json({ ok: true, status: 'expired', already: true });
    }

    const expired = await expireCheckout(session.id);
    if (expired) {
      return json({ ok: true, status: 'expired', cancelled: true });
    }

    // CAS не сработал: между чтением и записью вебхук успел оплатить счёт.
    const latest = await findCheckoutByPublicToken(token);
    if (latest && (latest.status === 'paid' || latest.status === 'underpaid')) {
      return json(
        {
          ok: false,
          code: 'NOT_CANCELLABLE',
          status: latest.status,
          error: 'Счёт уже оплачен или недоплачен — отменить нельзя',
        },
        400,
      );
    }
    if (latest?.status === 'expired') {
      return json({ ok: true, status: 'expired', already: true });
    }

    return json(
      { ok: false, code: 'CONFLICT', error: 'Не удалось отменить счёт. Обновите статус.' },
      409,
    );
  } catch (error) {
    if (error instanceof CheckoutStorageError) {
      console.error('[api/payments/checkout/cancel] storage:', error.message);
      return json(
        { ok: false, code: 'STORAGE_NOT_READY', error: 'Отмена временно недоступна' },
        503,
      );
    }

    console.error(
      '[api/payments/checkout/cancel]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось отменить счёт' }, 500);
  }
}
