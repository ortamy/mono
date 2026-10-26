import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { recordReferralClick } from '@/lib/partners/server';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/affiliate/click — переход по реферальной ссылке.
 *
 * Клики — опциональная метрика: cookie и связка referral работают без неё.
 * Поэтому роут всегда отвечает 200, даже если код неизвестен: партнёр не должен
 * узнать перебором, какие коды существуют, а посетитель — увидеть ошибку из-за
 * аналитики.
 *
 * Куку `mono_ref` ставит proxy.ts (на 30 дней). Здесь только счётчик.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  code: z.string().trim().min(1).max(24),
  path: z.string().trim().max(200).optional(),
});

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`affiliate:click:${ipOf(request)}`, {
    windowMs: 60 * 1000,
    max: 60,
  });
  // Молча принимаем и не пишем: rate-limit не должен ломать страницу.
  if (limit.limited) return NextResponse.json({ ok: true });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Некорректный код партнёра' }, { status: 400 });
  }

  await recordReferralClick(parsed.data.code, parsed.data.path || '/');

  const response = NextResponse.json({ ok: true });
  response.headers.set('cache-control', 'no-store');
  return response;
}
