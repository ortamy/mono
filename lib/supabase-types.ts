/**
 * Generated TypeScript types for Mini-SaaS AI Widgets Supabase tables.
 * These types are generated from the Supabase database schema.
 * Tables: clients, knowledge_base, chat_logs
 */

// Database type from Supabase
export type Database = {
  public: {
    Tables: {
      clients: {
        Row: {
          id: string
          name: string
          domain: string
          api_key: string
          status: string | null
          subscription_ends_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          domain: string
          api_key: string
          status?: string | null
          subscription_ends_at?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          name?: string
          domain?: string
          api_key?: string
          status?: string | null
          subscription_ends_at?: string | null
        }
      }
      knowledge_base: {
        Row: {
          id: string
          client_id: string
          content: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          client_id?: string
          content?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          content?: string | null
          updated_at?: string | null
        }
      }
      chat_logs: {
        Row: {
          id: string
          // null — сообщение без привязки к клиенту (старые записи и сбои
          // логирования). Новые записи всегда идут с client_id, в том числе
          // с системным клиентом для неизвестных api_key.
          client_id: string | null
          role: string
          message: string
          created_at: string
        }
        Insert: {
          id?: string
          client_id?: string | null
          role: string
          message: string
          created_at?: string | null
        }
        Update: {
          id?: string
          client_id?: string | null
          role?: string
          message?: string
        }
      }
    }
    Views: {
      [_ in string]: never
    }
    Enums: {
      [_ in string]: never
    }
    CompositeTypes: {
      [_ in string]: never
    }
  }
}

// Export specific table types for convenience
export type Clients = Database['public']['Tables']['clients']
export type KnowledgeBase = Database['public']['Tables']['knowledge_base']
export type ChatLogs = Database['public']['Tables']['chat_logs']

// Export insert/update types for convenience
export type ClientsInsert = Clients['Insert']
export type ClientsUpdate = Clients['Update']

export type KnowledgeBaseInsert = KnowledgeBase['Insert']
export type KnowledgeBaseUpdate = KnowledgeBase['Update']

export type ChatLogsInsert = ChatLogs['Insert']
export type ChatLogsUpdate = ChatLogs['Update']

// Row types (actual database rows)
export type ClientsRow = Clients['Row']
export type KnowledgeBaseRow = KnowledgeBase['Row']
export type ChatLogsRow = ChatLogs['Row']