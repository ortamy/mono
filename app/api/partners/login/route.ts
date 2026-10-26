import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { setPartnerSessionCookie } from '@/lib/partners/auth';
import { PartnerError, loginPartner } from '@/lib/partners/server';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/partners/login — вход в кабинет партнёра.
 *
 * Одна формулировка ошибки на неверный email и неверный пароль: не подсказываем,
 * существует ли партнёр с таким адресом. Перебор ограничен по IP.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  email: z.string().trim().min(3).max(190),
  password: z.string().min(1).max(200),
});

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`partners:login:${ipOf(request)}`, {
    windowMs: 10 * 60 * 1000,
    max: 20,
  });
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток входа. Подождите 10 минут.' },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Укажите email и пароль' }, { status: 400 });
  }

  try {
    const { partner, token } = await loginPartner(parsed.data.email, parsed.data.password);
    const response = NextResponse.json({ ok: true, partner });
    setPartnerSessionCookie(response, token, request);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof PartnerError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/partners/login]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось войти' }, { status: 500 });
  }
}
