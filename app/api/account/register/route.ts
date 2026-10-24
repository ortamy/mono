import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AccountError, registerAccount } from '@/lib/accounts/server';

/**
 * Регистрация self-serve клиента.
 *
 * Роут серверный (Node-рантайм): на GitHub Pages его нет, и клиент
 * (lib/accounts/browser.ts) автоматически уходит в localStorage-мок. На Render
 * и в `next dev` аккаунт создаётся по-настоящему — вместе с ключом `sk_live_…`,
 * который потом понимает /api/widget/config и /api/widget/chat.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  email: z.string().trim().min(3).max(190),
  password: z.string().min(8).max(200),
  clinicName: z.string().trim().max(120).optional(),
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
    return NextResponse.json({ error: 'Проверьте email и пароль (минимум 8 символов)' }, { status: 400 });
  }

  try {
    const { token, account } = await registerAccount(parsed.data);
    return NextResponse.json({ ok: true, token, account }, { status: 201 });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/register]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось создать аккаунт' }, { status: 500 });
  }
}
