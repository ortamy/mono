import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

/**
 * Авторизация админки. Только сервер: `node:crypto` в клиентский бандл не
 * должен попасть.
 *
 * Пароль и логин живут в переменных окружения ADMIN_LOGIN / ADMIN_PASSWORD и
 * никогда не инлайнятся в браузер (у них нет префикса NEXT_PUBLIC_). Проверка
 * идёт в `/api/admin/login`, а браузер получает подписанную HttpOnly-куку
 * `admin_token`. Это важно: флаг в localStorage клиент мог бы поставить руками,
 * а HttpOnly-куку с HMAC-подписью — нет.
 *
 * Токен не хранит пароль: в payload только логин и срок жизни, подпись —
 * HMAC-SHA256 с ключом, производным от ADMIN_LOGIN/ADMIN_PASSWORD. Смена
 * пароля автоматически инвалидирует старые сессии.
 */

export const ADMIN_COOKIE_NAME = 'admin_token';

/** Сессия админки: 12 часов. Дольше держать не нужно, вход занимает секунды. */
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60;

interface AdminTokenPayload {
  /** Логин администратора на момент входа. */
  sub: string;
  /** Время выдачи, секунды Unix. */
  iat: number;
  /** Истечение, секунды Unix. */
  exp: number;
}

function expectedLogin(): string {
  return (process.env.ADMIN_LOGIN || '').trim();
}

function expectedPassword(): string {
  return process.env.ADMIN_PASSWORD || '';
}

/** Настроена ли админка: без обеих переменных вход невозможен. */
export function adminConfigured(): boolean {
  return expectedLogin().length > 0 && expectedPassword().length > 0;
}

/**
 * Сравнение строк за постоянное время.
 *
 * Сначала SHA-256 обеих сторон: `timingSafeEqual` требует одинаковую длину, а
 * сравнивать хеши — простой способ не выдавать длину пароля по времени ответа.
 */
function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left, 'utf8').digest();
  const rightHash = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(leftHash, rightHash);
}

/** Верны ли логин и пароль из формы. Пустые env — всегда false. */
export function verifyAdminCredentials(login: string, password: string): boolean {
  if (!adminConfigured()) return false;
  const loginOk = safeEqual(login.trim(), expectedLogin());
  const passwordOk = safeEqual(password, expectedPassword());
  // Оба сравнения выполняются всегда: ранний return по логину сэкономил бы
  // наносекунды, но сделал бы проверку логина наблюдаемой по времени.
  return loginOk && passwordOk;
}

function signingKey(): string {
  return `${expectedLogin()}::${expectedPassword()}::mono-admin-cookie-v1`;
}

function sign(payload: string): string {
  return createHmac('sha256', signingKey()).update(payload).digest('base64url');
}

function encodePayload(payload: AdminTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodePayload(raw: string): AdminTokenPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;

    const value = parsed as Partial<AdminTokenPayload>;
    if (typeof value.sub !== 'string' || typeof value.exp !== 'number' || typeof value.iat !== 'number') {
      return null;
    }
    return { sub: value.sub, iat: value.iat, exp: value.exp };
  } catch {
    return null;
  }
}

/** Новый токен сессии. Секрет не покидает сервер — в ответ уходит только подпись. */
export function createAdminToken(login = expectedLogin(), now = Date.now()): string {
  const issuedAt = Math.floor(now / 1000);
  const payload = encodePayload({
    sub: login,
    iat: issuedAt,
    exp: issuedAt + ADMIN_SESSION_TTL_SECONDS,
  });
  return `${payload}.${sign(payload)}`;
}

/**
 * Проверка токена из куки. null — токен отсутствует, подделан, просрочен или
 * выпущен для другого логина/пароля.
 */
export function readAdminToken(token: string | null | undefined, now = Date.now()): string | null {
  if (!token || !adminConfigured()) return null;

  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;

  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expectedSignature = sign(payload);

  const actual = Buffer.from(signature, 'utf8');
  const expected = Buffer.from(expectedSignature, 'utf8');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const decoded = decodePayload(payload);
  if (!decoded) return null;
  if (decoded.exp * 1000 <= now) return null;
  if (decoded.sub !== expectedLogin()) return null;

  return decoded.sub;
}

/** Логин администратора из запроса. null — запрос не авторизован. */
export function adminRequestLogin(request: NextRequest): string | null {
  return readAdminToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
}

/** Короткая проверка для защиты роутов (`/api/parser`, `/api/admin/*`). */
export function isAdminRequest(request: NextRequest): boolean {
  return adminRequestLogin(request) !== null;
}
