import { cookies } from 'next/headers';

import { ADMIN_COOKIE_NAME, readAdminToken } from '@/lib/admin/auth';

import { adminHeaderUser, headerUserOf, type HeaderUser } from './header-user';
import { accountByToken } from './server';
import { ACCOUNT_COOKIE_NAME } from './session-cookie';

/**
 * Пользователь для серверной шапки.
 *
 * Шапка рендерится на сервере и получает состояние авторизации из HttpOnly-кук,
 * поэтому в первом же HTML есть либо профиль, либо кнопки входа. Никакого
 * «сначала кнопки, потом аватар».
 *
 * Источников личности два, и оба уже существуют в проекте:
 *  1. живая сессия `/admin` (`admin_token`): основатель входит в панель и
 *     продолжает тестировать публичный сайт/сканер/пейволл в том же браузере;
 *  2. клиентская сессия (`mono_account`) — та же проверка, что у API и
 *     кабинета: `accountByToken` смотрит `account_sessions` в Supabase и
 *     проверяет TTL.
 *
 * Админская сессия проверяется первой и без БД: кука подписана HMAC
 * (`readAdminToken`). Она и главнее — иначе после входа в /admin шапка
 * показывала бы профиль тестового клиента, оставшийся в этом же браузере.
 *
 * Поведение при сбоях:
 *  - Supabase недоступен — клиентская шапка деградирует до гостевой, страница
 *    не падает;
 *  - кук нет — никаких запросов к БД, страница остаётся статически быстрой
 *    для анонимных посетителей (большинства).
 */

/**
 * Кэш на несколько секунд. Одна страница = один вызов, но Next префетчит
 * ссылки и клиентские переходы, и каждый такой RSC-запрос заново ходил бы в
 * Supabase за сессией и аккаунтом. 20 секунд — компромисс: смена роли/выход
 * с другого устройства подхватываются почти сразу, а лишние запросы не идут.
 * Ключ — токен клиентской сессии. Админская (`admin_token`) сюда не попадает:
 * её HMAC-проверка бесплатна, а кэш задержал бы выход из шапки на срок TTL.
 */
const CACHE_TTL_MS = 20_000;
const cache = new Map<string, { user: HeaderUser; expiresAt: number }>();

function remember(key: string, user: HeaderUser): void {
  // Карта не должна расти бесконечно на долгоживущем инстансе: при переполнении
  // начисто чистим её — данные восстанавливаются из БД, кэш не источник истины.
  if (cache.size > 500) cache.clear();
  cache.set(key, { user, expiresAt: Date.now() + CACHE_TTL_MS });
}

/** Сбросить кэш сессии (после выхода, чтобы шапка не показала старый профиль). */
export function forgetHeaderSession(token: string): void {
  cache.delete(token);
}

/** true — шапку рендерит сервер и куки читать можно. */
function canReadCookies(): boolean {
  // Статический экспорт (GitHub Pages) собирается и живёт без сервера: куки там
  // не читаются, а профиль подхватывает клиентский слой после гидратации.
  return process.env.STATIC_EXPORT !== 'true';
}

/**
 * Текущий пользователь шапки или null.
 *
 * null одинаково означает «гость», «сессия истекла» и «БД недоступна»: для
 * шапки это одно и то же состояние, а различать их в UI незачем.
 */
export async function headerUserFromCookies(): Promise<HeaderUser | null> {
  if (!canReadCookies()) return null;

  let jar;
  try {
    jar = await cookies();
  } catch {
    return null;
  }

  // 1) Админская сессия /admin — первая и без БД: подпись HMAC, поход в Supabase
  //    не нужен. Кэш здесь намеренно не используется: проверка бесплатная, а
  //    закэшированный профиль пережил бы «Выйти» (TTL 20 с) и шапка показала бы
  //    корону уже после выхода.
  const adminLogin = readAdminToken(jar.get(ADMIN_COOKIE_NAME)?.value);
  if (adminLogin) return adminHeaderUser(adminLogin);

  // 2) Клиентская сессия: роль из accounts.role, результат кэшируется на 20 с.
  const token = jar.get(ACCOUNT_COOKIE_NAME)?.value;
  if (!token) return null;

  const cacheKey = token;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  let account = null;
  try {
    account = await accountByToken(token);
  } catch (error) {
    // Шапка не имеет права ронять страницу из-за Supabase: гостевое состояние
    // хуже, чем падение всего сайта, но лучше, чем белый экран.
    console.warn(
      '[header] session check failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }

  if (!account) {
    forgetHeaderSession(token);
    return null;
  }

  const user = headerUserOf(account);
  remember(cacheKey, user);
  return user;
}
