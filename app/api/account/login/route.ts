import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AccountError, loginAccount } from '@/lib/accounts/server';
import { setAccountSessionCookie } from '@/lib/accounts/session-cookie';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * Вход по email и паролю.
 *
 * В отличие от регистрации этот роут не создаёт ничего нового, поэтому при
 * недоступном API клиент пробует мок-вход в localStorage и честно говорит об
 * этом в интерфейсе (плашка «демо-режим»).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  email: z.string().trim().min(3).max(190),
  password: z.string().min(1).max(200),
});

/**
 * Антибрутфорс: 10 попыток на IP за 15 минут. Без лимита пароль можно
 * подбирать, а каждый успешный вход даёт доступ к 200 бесплатным диалогам.
 */
const LOGIN_RATE_LIMIT = { windowMs: 15 * 60 * 1000, max: 10 };

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: Request) {
  const limit = await checkRateLimit(`account:login:${ipOf(request)}`, LOGIN_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { error: 'Слишком много попыток входа. Попробуйте позже.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Укажите email и пароль' }, { status: 400 });
  }

  try {
    const { token, account } = await loginAccount(parsed.data.email, parsed.data.password);
    const response = NextResponse.json({ ok: true, token, account });
    // Токен дублируется в HttpOnly-куку: по ней серверная шапка сразу рисует
    // профиль вместо кнопок входа. Bearer в теле остаётся для клиентского слоя
    // кабинета и статических сборок.
    setAccountSessionCookie(response, token);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/login]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось войти' }, { status: 500 });
  }
}
