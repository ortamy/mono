import type { NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { bearerToken } from '@/lib/accounts/request-session';
import { ACCOUNT_COOKIE_NAME } from '@/lib/accounts/session-cookie';

import { ADMIN_COOKIE_NAME, readAdminToken } from './auth';

/**
 * Право на безлимитный скан сайтов для внутренних инструментов.
 *
 * Основатель использует публичный AEO-сканер как рабочий инструмент холодного
 * аутрича: 5 проверок в 10 минут и 40 в сутки — лимит для анонимного лендинга,
 * а не для сотрудника. Поэтому счётчики не применяются, если запрос пришёл от
 * администратора.
 *
 * Признаков администратора ровно два, и оба уже существуют в проекте — новых
 * таблиц ролей нет:
 *  1. живая сессия `/admin` (`admin_token`): так основатель заходит в панель;
 *  2. клиентский аккаунт с `accounts.role = 'admin'` (миграция 022): это тот же
 *     признак, по которому шапка рисует корону и «Админ-панель».
 *
 * Файловый стор и Supabase проверяет `accountByToken` — отдельной «шапочной»
 * авторизации здесь нет. Ошибка хранилища не открывает безлимит: считаем
 * запрос анонимным, лимиты продолжают работать (fail-closed).
 */
export interface ScannerAccess {
  /** true — лимиты сканера не применяются. */
  unlimited: boolean;
  /** Почему открыт безлимит; null — обычный посетитель. */
  reason: 'admin-token' | 'account-role' | null;
}

const ANONYMOUS: ScannerAccess = { unlimited: false, reason: null };

export async function scannerAccessOf(request: NextRequest): Promise<ScannerAccess> {
  // Админская сессия проверяется без похода в БД: кука подписана HMAC.
  if (readAdminToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value) !== null) {
    return { unlimited: true, reason: 'admin-token' };
  }

  // Клиентская сессия: Bearer нужен скриптам, куку браузер присылает сам.
  const token =
    bearerToken(request) ?? request.cookies.get(ACCOUNT_COOKIE_NAME)?.value ?? null;
  if (!token) return ANONYMOUS;

  try {
    const account = await accountByToken(token);
    if (account?.role === 'admin') return { unlimited: true, reason: 'account-role' };
  } catch (error) {
    // Почту и токен в лог не пишем: это персональные данные и секрет сессии.
    console.warn(
      '[scanner-access] session check failed:',
      error instanceof Error ? error.message : error,
    );
  }

  return ANONYMOUS;
}
