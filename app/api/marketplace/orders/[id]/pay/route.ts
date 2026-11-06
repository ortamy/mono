import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { CheckoutError, startAgentCheckout } from '@/lib/marketplace/checkout';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/marketplace/orders/[id]/pay — выставить счёт по заказу.
 *
 * Контракт намеренно узкий: id из URL, метод и промокод в теле. Ни цены, ни
 * productSlug, ни tier здесь нет — товар и цену сервер берёт из заказа и
 * каталога, иначе клиент мог бы подменить сумму или товар на шаге оплаты.
 *
 * Ответ идемпотентен: повторный вызов по тому же заказу возвращает тот же адрес
 * BlockBee (пока интент открыт и сумма не изменилась), а не новый forwarder.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Счетов за окно на аккаунт. Повторные клики по тому же заказу не тратят лимит
 * всерьёз (счёт переиспользуется), но скрипт, выписывающий адреса пачками, — да.
 */
const PAY_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 8 };

const bodySchema = z
  .object({
    method: z.enum(['blockbee', 'manual']),
    promoCode: z.string().trim().max(32).optional(),
  })
  .strict();

export async function POST(request: NextRequest, { params }: Params) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: 'Некорректный id заказа' }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте способ оплаты' },
      { status: 400 },
    );
  }

  const limit = await checkRateLimit(`marketplace-pay:${account.id}`, PAY_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: `Слишком много счетов. Попробуйте через ${Math.ceil(limit.retryAfter / 60)} мин.`,
      },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  try {
    const invoice = await startAgentCheckout({
      accountId: account.id,
      orderId: id,
      method: parsed.data.method,
      promoCode: parsed.data.promoCode,
    });

    const response = NextResponse.json({ ok: true, invoice });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          reason: error.reason,
          error: error.message,
          // `details` — машинные подробности (какие компоненты активны, до
          // когда). UI ветвится по `code`, а не по тексту ошибки.
          ...(error.details ? { details: error.details } : {}),
        },
        { status: error.status },
      );
    }

    console.error(
      '[api/marketplace/orders/[id]/pay]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось выставить счёт' }, { status: 500 });
  }
}
