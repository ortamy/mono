import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';

import { resolveProductId } from './attribution';
import { normalizeAgentInterest } from './segments';

/**
 * Резолв `agent_interest` → `marketplace_products.id` (миграция 090).
 *
 * Отдельный модуль, а не часть `attribution.ts`: тот должен оставаться чистым и
 * тестируемым без базы. Здесь единственный побочный эффект — один лёгкий SELECT
 * по slug'у, и он **никогда не бросает**: потерять связь с каталогом неприятно,
 * потерять заявку — недопустимо.
 *
 * Кэш на процесс: каталог меняется миграциями, а не каждым запросом. TTL 5 минут
 * — компромисс между свежестью нового товара и лишними запросами на каждый лид.
 */

const CACHE_TTL_MS = 5 * 60_000;

/**
 * Потолок ожидания каталога. Лид важнее product_id: если каталог не ответил за
 * 1.5 с, пишем заявку без связи и не держим посетителя у формы.
 */
const LOOKUP_TIMEOUT_MS = 1500;

interface CacheEntry {
  id: string | null;
  at: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * `Promise.race` с таймером, который снимается при любом исходе.
 *
 * `null` означает «не дождались»: вызывающий трактует это как «связи нет» и не
 * кэширует — следующий лид попробует каталог снова.
 */
function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });

  return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/** Сбросить кэш: нужен тестам и ручной перепроверке после сида каталога. */
export function clearProductLinkCache(): void {
  cache.clear();
}

export async function lookupProductId(slug: string | null | undefined): Promise<string | null> {
  const clean = normalizeAgentInterest(slug);
  if (!clean) return null;

  const cached = cache.get(clean);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.id;

  try {
    // Без isSupabaseReady(): он делает пробный SELECT в `accounts` на каждый
    // холодный старт. Здесь достаточно конфигурации — отсутствие таблицы
    // каталога вернёт ошибку ниже и превратится в null.
    if (!supabaseConfigured()) return null;
    const client = serviceClient();
    if (!client) return null;

    // limit(1), а не maybeSingle(): фейк в тестах отвечает массивом, а
    // отсутствие строки — это `[]`, а не 406.
    const lookup = client
      .from('marketplace_products')
      .select('id, slug')
      .eq('slug', clean)
      .limit(1);

    const result = await withTimeout(lookup, LOOKUP_TIMEOUT_MS);
    if (!result) {
      // Таймаут не кэшируем: каталог мог моргнуть, спешить с null на 5 минут
      // нельзя — следующий лид попробует снова.
      console.warn(
        `[leads/product-link] catalog lookup timed out after ${LOOKUP_TIMEOUT_MS}ms`,
      );
      return null;
    }

    const { data, error } = result;

    if (error) {
      // Таблицы может не быть на базе до 079 — это не повод ронять лид.
      console.warn('[leads/product-link] catalog lookup failed:', error.message);
      return null;
    }

    const rows = (Array.isArray(data) ? data : []) as { id?: unknown; slug?: unknown }[];
    const catalog = rows
      .filter(
        (row): row is { id: string; slug: string } =>
          typeof row.id === 'string' && typeof row.slug === 'string',
      );

    const id = resolveProductId(clean, catalog);
    cache.set(clean, { id, at: Date.now() });
    return id;
  } catch (error) {
    console.warn(
      '[leads/product-link] lookup failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
