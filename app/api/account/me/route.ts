import { NextResponse } from 'next/server';
import { z } from 'zod';

import { AccountError, accountByToken, updateAccount, usageFor } from '@/lib/accounts/server';
import { accountTokenFromRequest, bearerToken, sessionCookieToken } from '@/lib/accounts/request-session';
import { setAccountSessionCookie } from '@/lib/accounts/session-cookie';
import {
  MAX_AVATAR_URL,
  MAX_MANAGER_FIELD,
  MAX_QUICK_REPLIES,
  MAX_QUICK_REPLY_LENGTH,
  MAX_WELCOME_MESSAGE,
} from '@/lib/widget-config';

/**
 * Профиль текущего клиента: чтение и правка.
 *
 * Токен принимается двумя способами: `Authorization: Bearer …` (клиентский
 * кабинет, статические сборки) и HttpOnly-кука `mono_account` (SSR-шапка).
 * Если токен пришёл только в заголовке, GET дополнительно ставит куку — так
 * сессии, начатые до её появления, без повторного входа переходят на SSR.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
  /**
   * Telegram-чат клиента: числовой id (включая отрицательные группы) или
   * @username. Пустая строка — сброс на общий чат студии.
   */
  telegramChatId: z
    .string()
    .trim()
    .max(64)
    .regex(/^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})?$/, 'Telegram chat ID: число или @username')
    .optional(),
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
      /** Контакт менеджера для handoff-карточки (кабинет пока не редактирует). */
      manager: z
        .object({
          name: z.string().trim().max(MAX_MANAGER_FIELD).optional(),
          role: z.string().trim().max(MAX_MANAGER_FIELD).optional(),
          responseTimeText: z.string().trim().max(MAX_MANAGER_FIELD).optional(),
        })
        .optional(),
      /** Аварийный выключатель UI-блоков; отсутствие — включено. */
      uiV2: z.boolean().optional(),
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
  const headerToken = bearerToken(request);
  const account = await accountByToken(headerToken ?? (await sessionCookieToken()));
  if (!account) {
    return NextResponse.json({ error: 'Сессия не найдена — войдите заново' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, account, usage: await usageFor(account) });

  // Bearer без куки (или с устаревшей кукой) — сессия, начатая до появления
  // SSR-куки, либо кука от другого входа. Переставляем её на актуальный токен,
  // чтобы следующий переход по сайту уже рендерил профиль на сервере.
  if (headerToken) {
    setAccountSessionCookie(response, headerToken);
  }

  response.headers.set('cache-control', 'no-store');
  return response;
}

export async function PATCH(request: Request) {
  const account = await accountByToken(await accountTokenFromRequest(request));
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
