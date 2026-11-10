/**
 * In-process кэш пробы видимости.
 *
 * Вызов ChatGPT стоит денег и секунд, а результат почти не меняется между
 * сканами одного и того же сайта. Кэш в памяти процесса дешевле БД: нет
 * миграции, нет записи на каждый бесплатный скан и нет риска отдать чужому
 * клиенту строку из общей таблицы. Цена — у каждого инстанса свой кэш: после
 * рестарта и при нескольких инстансах проба повторится. Это лишние вызовы, а
 * не неверные данные, поэтому для публичного бесплатного сканера приемлемо.
 *
 * Ключ — origin + хэш содержимого (title/description/H1), а не только origin:
 * именно эти поля задают запросы. Блог, где поменяли заголовок и описание,
 * должен получить новую пробу, иначе «до/после правок» будет одним и тем же
 * кэшем. Хэш — FNV-1a, без `node:crypto`: модуль остаётся изоморфным, а
 * криптостойкость здесь не нужна (это ключ кэша, не подпись).
 */

import type { AuditVisibility } from '@/lib/aeo-audit/types';

export const VISIBILITY_CACHE_MAX = 500;

const DEFAULT_TTL_HOURS = 24;
const MIN_TTL_HOURS = 1;
const MAX_TTL_HOURS = 168;
const MS_PER_HOUR = 60 * 60 * 1000;

interface VisibilityCacheEntry {
  expiresAt: number;
  value: AuditVisibility;
}

const cache = new Map<string, VisibilityCacheEntry>();

/**
 * TTL из `AEO_VISIBILITY_CACHE_HOURS`: по умолчанию сутки, клампим 1–168.
 * Пустая или нечисловая переменная — дефолт, а не «0 часов»: иначе опечатка в
 * env молча выключила бы кэш и удвоила расход токенов.
 */
export function visibilityCacheTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = (env.AEO_VISIBILITY_CACHE_HOURS ?? '').trim();
  if (!raw) return DEFAULT_TTL_HOURS * MS_PER_HOUR;

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_TTL_HOURS * MS_PER_HOUR;

  const hours = Math.min(MAX_TTL_HOURS, Math.max(MIN_TTL_HOURS, parsed));
  return Math.round(hours * MS_PER_HOUR);
}

/** FNV-1a 32 бита: детерминированно, дешево, без зависимостей. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(36);
}

/**
 * Ключ пробы: origin + хэш контента. Origin нормализуем (нижний регистр, без
 * хвостового слэша), чтобы `https://Example.com` и `https://example.com/` не
 * делили один результат.
 */
export function visibilityCacheKey(
  origin: string,
  input: { title: string; description: string; h1: string },
): string {
  const normalizedOrigin = origin.trim().toLowerCase().replace(/\/+$/, '');
  const content = [input.title, input.description, input.h1].join('\n');
  return `${normalizedOrigin}|${fnv1a(content)}`;
}

/**
 * Чтение с ленивой инвалидацией: просроченную запись удаляем при обращении,
 * чтобы Map не разрасталась до рестарта.
 *
 * `cached: true` ставим при выдаче, а не при записи: в кэше лежит «свежий»
 * результат, но потребитель должен знать, что LLM не вызывали.
 */
export function readVisibilityCache(key: string, now = Date.now()): AuditVisibility | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  return { ...entry.value, cached: true };
}

/**
 * Запись результата. Результат, уже помеченный `cached`, не пишем: иначе
 * кэш-попадание продлевало бы TTL и «24 часа» превращались бы в вечность.
 *
 * Вытеснение — самый старый по вставке: Map хранит порядок вставки, отдельный
 * LRU-счётчик не нужен на 500 записях.
 */
export function writeVisibilityCache(
  key: string,
  visibility: AuditVisibility,
  now = Date.now(),
  ttlMs = visibilityCacheTtlMs(),
): void {
  if (visibility.cached) return;

  if (!cache.has(key)) {
    while (cache.size >= VISIBILITY_CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  cache.set(key, { expiresAt: now + ttlMs, value: visibility });
}

/** Сброс между тестами: состояние процесса не должно протекать из теста в тест. */
export function clearVisibilityCache(): void {
  cache.clear();
}
