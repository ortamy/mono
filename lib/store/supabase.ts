import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Единая точка доступа к Supabase для серверных сторов.
 *
 * Сервер ходит только с service_role: RLS в таблицах включён, но service_role
 * его обходит. Anon-ключ в браузер не попадает — клиентский кабинет по-прежнему
 * работает через /api/account/*.
 *
 * Таблицы `accounts`, `leads`, `parser_findings`, `payments` создаются
 * миграцией supabase/migrations/003_admin_core.sql. Пока миграция не выполнена,
 * приложение честно падает в файловый fallback (локальная разработка), а
 * админка показывает режим «Файл». Это лучше, чем молча потерять данные на
 * Render: статус хранилища виден в шапке админки.
 */

let cachedClient: SupabaseClient | null = null;
let readyPromise: Promise<boolean> | null = null;
let lastFailureAt = 0;

/** Пауза перед повторной проверкой схемы, если таблицы ещё не созданы. */
const RETRY_AFTER_MS = 30_000;

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY);
}

export function serviceClient(): SupabaseClient | null {
  if (!supabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(process.env.SUPABASE_URL as string, process.env.SUPABASE_SERVICE_KEY as string, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedClient;
}

async function probe(): Promise<boolean> {
  const client = serviceClient();
  if (!client) return false;

  try {
    // `accounts` — таблица-маркер: если её нет, значит миграция 003 не выполнена
    // и остальные таблицы тоже, скорее всего, отсутствуют.
    const { error } = await client.from('accounts').select('id').limit(1);
    if (error) {
      lastFailureAt = Date.now();
      console.warn(
        '[store] Supabase schema is not ready, using file fallback:',
        error.message,
        '— выполните supabase/migrations/003_admin_core.sql',
      );
      return false;
    }
    return true;
  } catch (error) {
    lastFailureAt = Date.now();
    console.warn(
      '[store] Supabase is unreachable, using file fallback:',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/**
 * Готов ли Supabase-стор. Успех кэшируется навсегда; ошибка — на 30 секунд,
 * чтобы после выполнения миграции не требовался рестарт сервера.
 */
export async function isSupabaseReady(): Promise<boolean> {
  if (!supabaseConfigured()) return false;

  if (readyPromise) {
    const ready = await readyPromise;
    if (ready) return true;
    if (Date.now() - lastFailureAt < RETRY_AFTER_MS) return false;
  }

  readyPromise = probe();
  return readyPromise;
}

/** Режим хранилища для диагностики в админке. */
export async function storageMode(): Promise<'supabase' | 'file'> {
  return (await isSupabaseReady()) ? 'supabase' : 'file';
}

/** Сброс кэша — для тестов и скриптов миграции. */
export function resetSupabaseReadyCache(): void {
  readyPromise = null;
  lastFailureAt = 0;
}
