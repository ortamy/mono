import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { setPartnerSessionCookie } from '@/lib/partners/auth';
import { PartnerError, registerPartner } from '@/lib/partners/server';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/partners/register — регистрация партнёра.
 *
 * Публичный роут: партнёр приходит с лендинга /partners, аккаунта у него ещё
 * нет. Поэтому защита — rate-limit по IP и валидация полей, а не авторизация.
 * Пароль хешируется scrypt на сервере; в ответ уходит только публичная запись
 * партнёра и HttpOnly-кука сессии.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  name: z.string().trim().min(2, 'Укажите имя').max(120),
  email: z.string().trim().min(3).max(190),
  password: z.string().min(8, 'Пароль должен быть не короче 8 символов').max(200),
});

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`partners:register:${ipOf(request)}`, {
    windowMs: 60 * 60 * 1000,
    max: 10,
  });
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток регистрации. Попробуйте позже.' },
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
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте имя, email и пароль' },
      { status: 400 },
    );
  }

  try {
    const { partner, token } = await registerPartner(parsed.data);
    const response = NextResponse.json({ ok: true, partner }, { status: 201 });
    setPartnerSessionCookie(response, token, request);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof PartnerError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/partners/register]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось создать партнёра' }, { status: 500 });
  }
}
