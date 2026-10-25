-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 000: базовые таблицы виджета.
--
-- Повод: аудит 2026-10-25 (docs/SECURITY_AUDIT.md, M-3). `clients`,
-- `knowledge_base` и `chat_logs` читались и писались кодом, но ни одной
-- миграцией не создавались — их заводили руками в SQL Editor. На чистой базе
-- `002_system_client.sql` падал, потому что таблицы `clients` ещё нет.
--
-- Типы сняты с боевого проекта через PostgREST OpenAPI:
--   clients.id, knowledge_base.client_id, chat_logs.client_id — uuid;
--   knowledge_base и chat_logs ссылаются на clients.id.
-- В TypeScript эти id остаются string — для Supabase это нормально.
--
-- Порядок: выполнять ПЕРВЫМ, до `002_system_client.sql`.
-- На существующей базе скрипт идемпотентен: `if not exists` ничего не меняет,
-- добавляются только недостающие индексы.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── clients ─────────────────────────────────────────────────────────────────

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null default '',
  api_key text not null,
  status text not null default 'active',
  subscription_ends_at timestamp without time zone,
  created_at timestamp without time zone not null default now()
);

-- Ключ виджета ищется через `.eq('api_key', ...).single()` — дубликат сломал бы
-- выдачу конфига. На проде 2 строки (system + demo), конфликтов нет.
create unique index if not exists clients_api_key_key
  on public.clients (api_key);

-- ── knowledge_base ──────────────────────────────────────────────────────────

create table if not exists public.knowledge_base (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  content text,
  updated_at timestamp without time zone not null default now()
);

-- Один документ на клиента: код читает `.maybeSingle()` и делает update.
create unique index if not exists knowledge_base_client_id_key
  on public.knowledge_base (client_id);

-- ── chat_logs ───────────────────────────────────────────────────────────────

create table if not exists public.chat_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  role text not null,
  message text not null,
  created_at timestamp without time zone not null default now()
);

create index if not exists chat_logs_client_id_created_at_idx
  on public.chat_logs (client_id, created_at);

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Политик нет намеренно: браузер не ходит в Supabase, сервер использует
-- service_role (обходит RLS). Гранты и default privileges закрывает 004.

alter table public.clients        enable row level security;
alter table public.knowledge_base enable row level security;
alter table public.chat_logs      enable row level security;

commit;

-- Проверка после выполнения: три таблицы существуют, RLS включён.
select c.relname, c.relrowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('clients', 'knowledge_base', 'chat_logs')
order by c.relname;
