import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { CheckoutError, previewPromo } from '@/lib/marketplace/checkout';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/marketplace/promo — предпросмотр скидки.
 *
 * Считает сервер: клиент присылает только код и координаты тарифа. Заказ здесь
 * не нужен (и не создаётся), поэтому «примерить» код можно до оплаты.
 *
 * Ответ 200 с `ok:false` и `reason` — это валидация, а не ошибка сети; 422
 * используем, чтобы клиент не путал отказ промокода с падением сервиса.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    productSlug: z.string().trim().min(2).max(64),
    tier: z.enum(['standard', 'mindful', 'super-smart']),
    code: z.string().trim().min(1).max(32),
  })
  .strict();

const PROMO_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 30 };

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте промокод' },
      { status: 400 },
    );
  }

  const limit = await checkRateLimit(`marketplace-promo:${account.id}`, PROMO_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток. Попробуйте позже.' },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  try {
    const promo = await previewPromo({
      accountId: account.id,
      productSlug: parsed.data.productSlug,
      tier: parsed.data.tier,
      code: parsed.data.code,
    });

    if (!promo.ok) {
      return NextResponse.json({
        ok: false,
        reason: promo.reason,
        error: 'Промокод не подошёл',
      });
    }

    const response = NextResponse.json({
      ok: true,
      code: promo.code,
      percent: promo.percent,
      discountUsd: promo.discountUsd,
      amountUsd: promo.amountUsd,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.status },
      );
    }

    console.error('[api/marketplace/promo]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось проверить промокод' }, { status: 500 });
  }
}
