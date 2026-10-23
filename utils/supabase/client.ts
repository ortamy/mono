/**
 * Supabase Client Configuration for Mini-SaaS AI Widget
 * 
 * Usage:
 * import { createClient } from '@/utils/supabase/client'
 * 
 * This client uses the Service Role Key for backend operations
 * to bypass RLS on the widget tables (clients, knowledge_base, chat_logs).
 */

import { createClient as supaCreateClient, type SupabaseClient, type User } from '@supabase/supabase-js'

// For client-side (browser) - uses anon key
export function createSupabaseClient(): SupabaseClient {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

  return supaCreateClient(supaUrl, supaKey)
}

// For server-side (API routes) - with Service Role Key to bypass RLS
export function createServerClient() {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

  // This client bypasses Row Level Security by using the Service Role Key
  return supaCreateClient(supaUrl, supaKey)
}

// Backend client with Service Role Key - for operations that bypass RLS
// Used in API routes for widget tables
export function createServiceClient(): SupabaseClient {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  // This client bypasses Row Level Security by using the Service Role Key
  return supaCreateClient(supaUrl, supaKey, {
    global: {
      headers: {
        Authorization: `Bearer ${supaKey}`,
      },
    },
  })
}

export type { User }