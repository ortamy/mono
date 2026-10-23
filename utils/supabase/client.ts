/**
 * Supabase Client Configuration for the AI widget.
 *
 * Имена переменных должны совпадать с .env.local и .env.example:
 *   SUPABASE_URL           — Project URL
 *   SUPABASE_SERVICE_KEY   — service_role key (обходит RLS, только сервер)
 *
 * Раньше здесь читались NEXT_PUBLIC_SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY,
 * которых нет ни в одном окружении проекта: клиент получал undefined, и
 * /api/widget/* падал ещё до запроса в базу.
 *
 * Файл импортируется только серверными роутами (app/api/widget/*), поэтому
 * service_role-ключ не попадает в клиентский бандл.
 */

import { createClient as supaCreateClient, type SupabaseClient, type User } from '@supabase/supabase-js'

/**
 * Достаёт обязательную переменную окружения.
 *
 * Падаем с понятным сообщением, а не шлём запрос с `undefined` в URL: иначе
 * ошибка всплывает как «fetch failed» и её трудно связать с конфигом.
 */
function requireEnv(name: 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `[supabase] Не задана переменная ${name}. Скопируйте значения из .env.example в .env.local (или в настройки хостинга).`,
    )
  }
  return value
}

/**
 * Браузерный клиент. Сейчас нигде не используется: у виджета нет клиентских
 * запросов к Supabase, всё идёт через серверные роуты.
 *
 * Anon-ключ обязан быть публичным (NEXT_PUBLIC_*), но в текущем окружении он
 * не настроен, поэтому функция честно падает при вызове, а не возвращает
 * клиент с пустым ключом.
 */
export function createSupabaseClient(): SupabaseClient {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || requireEnv('SUPABASE_URL')
  const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supaKey) {
    throw new Error(
      '[supabase] Для браузерного клиента нужен NEXT_PUBLIC_SUPABASE_ANON_KEY — в .env.local он не задан.',
    )
  }
  return supaCreateClient(supaUrl, supaKey)
}

/**
 * Серверный клиент с service_role: обходит RLS. Отдельное имя оставлено для
 * совместимости с прежними импортами.
 */
export function createServerClient(): SupabaseClient {
  return createServiceClient()
}

/**
 * Backend-клиент с service_role-ключом — для таблиц виджета (clients,
 * knowledge_base, chat_logs), доступ к которым закрыт RLS.
 */
export function createServiceClient(): SupabaseClient {
  const supaUrl = requireEnv('SUPABASE_URL')
  const supaKey = requireEnv('SUPABASE_SERVICE_KEY')

  return supaCreateClient(supaUrl, supaKey, {
    global: {
      headers: {
        Authorization: `Bearer ${supaKey}`,
      },
    },
  })
}

export type { User }
