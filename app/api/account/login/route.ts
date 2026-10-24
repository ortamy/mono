import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AccountError, loginAccount } from '@/lib/accounts/server';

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

export async function POST(request: Request) {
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
    return NextResponse.json({ ok: true, token, account });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/login]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось войти' }, { status: 500 });
  }
}
