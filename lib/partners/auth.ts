import type { NextRequest, NextResponse } from 'next/server';

import { partnerBySession } from './server';
import { PARTNER_SESSION_COOKIE, PARTNER_SESSION_TTL_SECONDS, type Partner } from './types';

/**
 * Сессия кабинета партнёра: HttpOnly-cookie `mono_partner`.
 *
 * Cookie, а не Bearer-токен в localStorage (как у клиентского кабинета), потому
 * что партнёрский кабинет живёт на том же домене и не встраивается на чужие
 * сайты. HttpOnly + SameSite=Lax закрывают чтение токена из XSS и cross-site
 * POST. CSRF-токен не нужен: все мутации — POST с JSON, а Lax-cookie не
 * отправляется кросс-сайтовым формам.
 *
 * Функция называется `requirePartnerSession`, а не `getPartner`: так проверку
 * авторизации видят статические анализаторы (см. docs/ENGINEERING_RULES.md).
 */

export function partnerTokenFrom(request: NextRequest): string | null {
  return request.cookies.get(PARTNER_SESSION_COOKIE)?.value ?? null;
}

/** Партнёр текущей сессии. null — запрос не авторизован. */
export async function requirePartnerSession(request: NextRequest): Promise<Partner | null> {
  try {
    return await partnerBySession(partnerTokenFrom(request));
  } catch (error) {
    // Сбой хранилища не должен превращаться в 500 на каждом запросе кабинета:
    // роут получит 401 и покажет форму входа.
    console.error(
      '[partners] session check failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** Cookie нужно ставить только по HTTPS; на localhost флаг secure её сломает. */
export function isSecureRequest(request: NextRequest): boolean {
  return (
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https'
  );
}

export function setPartnerSessionCookie(
  response: NextResponse,
  token: string,
  request: NextRequest,
): void {
  response.cookies.set({
    name: PARTNER_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: PARTNER_SESSION_TTL_SECONDS,
  });
}

export function clearPartnerSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: PARTNER_SESSION_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
