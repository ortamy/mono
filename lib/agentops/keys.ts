import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { AGENTOPS_INGEST_KEY_PREFIX } from './types';

/**
 * Ключи ingest AgentOps.
 *
 * Правила, которые нельзя нарушить:
 *   1. Сервер хранит только SHA-256 полного ключа. Утечка дампа не должна
 *      давать возможности писать события в чужой проект.
 *   2. Для поиска в БД лежит публичный префикс (`aops_live_ab12cd`): он не
 *      секрет и нужен, чтобы не сканировать таблицу по хешу.
 *   3. Сравнение — `timingSafeEqual` по хешам, а не `===` по строкам.
 *   4. Секрет показывается один раз при выдаче; восстановить его из БД нельзя.
 *
 * Модуль чистый: сеть и БД не трогает, поэтому проверяется тестом без Supabase.
 */

const KEY_RE = /^aops_live_[A-Za-z0-9_-]{20,64}$/;
const PREFIX_CHARS = 6;

/** Полный ключ, его префикс и хеш — всё, что нужно для выдачи и записи в БД. */
export interface MintedAgentOpsIngestKey {
  /** Секрет: показывается пользователю один раз и дальше не хранится. */
  value: string;
  /** Публичная часть для UI и поиска: `aops_live_ab12cd`. */
  prefix: string;
  /** SHA-256 полного ключа, hex. */
  hash: string;
}

/** Похоже ли значение на ключ ingest. Проверка формата, не подлинности. */
export function isAgentOpsIngestKey(value: string | null | undefined): boolean {
  return typeof value === 'string' && KEY_RE.test(value);
}

/**
 * Новый ключ. 24 случайных байта в base64url (32 символа) — ~192 бита
 * энтропии; перебор исключён, а длина остаётся удобной для копирования.
 */
export function mintAgentOpsIngestKey(): MintedAgentOpsIngestKey {
  const value = `${AGENTOPS_INGEST_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
  return {
    value,
    prefix: ingestKeyPrefixOf(value) as string,
    hash: hashAgentOpsIngestKey(value),
  };
}

/**
 * Префикс для хранения/поиска. `null` — это не ключ ingest: такие запросы
 * отбиваются до похода в БД.
 */
export function ingestKeyPrefixOf(value: string | null | undefined): string | null {
  if (!isAgentOpsIngestKey(value)) return null;
  const secret = (value as string).slice(AGENTOPS_INGEST_KEY_PREFIX.length);
  return `${AGENTOPS_INGEST_KEY_PREFIX}${secret.slice(0, PREFIX_CHARS)}`;
}

/** SHA-256 ключа, hex. Одна и та же строка всегда даёт один и тот же хеш. */
export function hashAgentOpsIngestKey(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Подлинность ключа: сравнение за постоянное время. Битую строку в
 * `storedHash` (чужая запись, обрезанный дамп) считаем несовпадением, а не
 * исключением: авторизация не должна падать 500 из-за одной кривой строки.
 */
export function verifyAgentOpsIngestKey(value: string, storedHash: string): boolean {
  if (!isAgentOpsIngestKey(value)) return false;
  if (typeof storedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(storedHash)) return false;

  const actual = Buffer.from(hashAgentOpsIngestKey(value), 'hex');
  const expected = Buffer.from(storedHash.toLowerCase(), 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/** Как ключ показывать в UI: без секрета. */
export function maskAgentOpsIngestKey(prefix: string): string {
  return `${prefix}••••`;
}
