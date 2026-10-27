import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AccountError, accountByToken, updateAccount, usageFor } from '@/lib/accounts/server';
import {
  MAX_AVATAR_URL,
  MAX_QUICK_REPLIES,
  MAX_QUICK_REPLY_LENGTH,
  MAX_WELCOME_MESSAGE,
} from '@/lib/widget-config';

/**
 * Профиль текущего клиента: чтение и правка.
 *
 * Токен приходит в `Authorization: Bearer …` — cookie не используем, потому что
 * статическая витрина и Render-сервер живут на разных доменах, и cookie
 * пришлось бы настраивать на CORS с credentials.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/** Цвета — только hex: они подставляются в CSS-переменные виджета. */
const hexColor = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i, 'Цвет должен быть в формате #RRGGBB');

const patchSchema = z.object({
  clinicName: z.string().max(120).optional(),
  domain: z.string().max(190).optional(),
  knowledge: z.string().max(200_000).optional(),
  widgetEnabled: z.boolean().optional(),
  /** Интеграции: проверку формата делает AccountPatch (url-policy). */
  webhookUrl: z.string().trim().max(500).optional(),
  icsUrl: z.string().trim().max(500).optional(),
  widget: z
    .object({
      theme: z
        .object({
          primaryColor: hexColor.optional(),
          bgColor: hexColor.optional(),
          textColor: hexColor.optional(),
        })
        .optional(),
      avatarUrl: z.string().trim().max(MAX_AVATAR_URL).optional(),
      welcomeMessage: z.string().max(MAX_WELCOME_MESSAGE).optional(),
      quickReplies: z
        .array(z.string().trim().max(MAX_QUICK_REPLY_LENGTH))
        .max(MAX_QUICK_REPLIES)
        .optional(),
      lang: z.enum(['ru', 'ka', 'en']).optional(),
    })
    .optional(),
  onboarding: z
    .object({
      clinicName: z.boolean().optional(),
      knowledge: z.boolean().optional(),
      snippet: z.boolean().optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  const account = await accountByToken(tokenFrom(request));
  if (!account) {
    return NextResponse.json({ error: 'Сессия не найдена — войдите заново' }, { status: 401 });
  }

  return NextResponse.json({ ok: true, account, usage: await usageFor(account) });
}

export async function PATCH(request: Request) {
  const account = await accountByToken(tokenFrom(request));
  if (!account) {
    return NextResponse.json({ error: 'Сессия не найдена — войдите заново' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Некорректные данные профиля' }, { status: 400 });
  }

  try {
    const updated = await updateAccount(account.id, parsed.data);
    return NextResponse.json({ ok: true, account: updated, usage: await usageFor(updated) });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/me]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось сохранить профиль' }, { status: 500 });
  }
}
