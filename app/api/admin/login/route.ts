import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  adminConfigured,
  createAdminToken,
  verifyAdminCredentials,
} from '@/lib/admin/auth';

/**
 * POST /api/admin/login — вход в админку.
 *
 * Логин и пароль сверяются с ADMIN_LOGIN / ADMIN_PASSWORD на сервере. В ответ
 * уходит только HttpOnly-кука `admin_token` с HMAC-подписью: JavaScript её не
 * прочитает, а подделать без пароля нельзя.
 *
 * POST, а не GET, сознательно: статический экспорт (GitHub Pages) не
 * публикует серверные роуты, но POST-обработчики ему не мешают. На Pages
 * админка честно показывает «API недоступен», данные при этом никуда не утекают.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  login: z.string().trim().min(1, 'Введите логин').max(200),
  password: z.string().min(1, 'Введите пароль').max(500),
});

/** Грубая защита от перебора: 10 неудачных попыток с IP за 10 минут. */
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, number[]>();

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

function recentFailures(ip: string, now: number): number[] {
  return (failures.get(ip) ?? []).filter((time) => now - time < FAILURE_WINDOW_MS);
}

function tooManyFailures(ip: string): boolean {
  return recentFailures(ip, Date.now()).length >= MAX_FAILURES;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const attempts = recentFailures(ip, now);
  attempts.push(now);
  failures.set(ip, attempts);

  // Долгоживущий процесс не должен копить карту атакующих IP бесконечно.
  if (failures.size > 2000) {
    failures.forEach((times, key) => {
      if (!times.some((time) => now - time < FAILURE_WINDOW_MS)) failures.delete(key);
    });
  }
}

function fail(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(request: NextRequest) {
  if (!adminConfigured()) {
    return fail(
      'Админка не настроена: задайте ADMIN_LOGIN и ADMIN_PASSWORD в окружении и перезапустите сервер.',
      503,
    );
  }

  const ip = ipOf(request);
  if (tooManyFailures(ip)) {
    return fail('Слишком много неудачных попыток. Подождите 10 минут и попробуйте снова.', 429);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('Ожидается JSON', 400);
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Введите логин и пароль', 400);
  }

  if (!verifyAdminCredentials(parsed.data.login, parsed.data.password)) {
    recordFailure(ip);
    // Одна формулировка на оба поля: не подсказываем, что именно неверно.
    return fail('Неверный логин или пароль', 401);
  }

  failures.delete(ip);

  const response = NextResponse.json({ ok: true, login: parsed.data.login.trim() });
  const secure =
    request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: createAdminToken(parsed.data.login.trim()),
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
