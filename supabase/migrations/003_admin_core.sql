-- ─────────────────────────────────────────────────────────────────────────────
-- Админка и persistent storage mono.
--
-- Выполнить один раз в Supabase SQL Editor для проекта из SUPABASE_URL.
-- Скрипт идемпотентный: повторный запуск не удаляет данные.
--
-- Почему accounts, а не clients: clients/chat_logs — старые таблицы виджета с
-- другим набором колонок. Новые таблицы не конфликтуют с ними и повторяют
-- модель lib/accounts/types.ts: пароль хранится хешем, widget — JSONB.
--
-- RLS включаем без политик: сервер ходит с service_role (он обходит RLS), а
-- anon-доступ к PII закрыт. Клиентский кабинет по-прежнему работает через
-- /api/account/*, а не напрямую с Supabase.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.accounts (
  id uuid primary key,
  email text not null unique,
  clinic_name text not null default '',
  domain text not null default '',
  api_key text not null unique,
  knowledge text not null default '',
  plan text not null default 'free'
    check (plan in ('free', 'start', 'growth', 'enterprise')),
  created_at timestamptz not null default now(),
  onboarding jsonb not null default '{"clinicName":false,"knowledge":false,"snippet":false}'::jsonb,
  widget_enabled boolean not null default true,
  widget jsonb,
  password_hash text not null,
  password_salt text not null
);

create index if not exists accounts_created_at_idx
  on public.accounts (created_at desc);
create index if not exists accounts_plan_idx
  on public.accounts (plan);

create table if not exists public.account_sessions (
  token text primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists account_sessions_account_idx
  on public.account_sessions (account_id);

create table if not exists public.account_chat_logs (
  -- text, а не uuid: демо-журнал использует детерминированные id вида
  -- demo-cleaning-0, чтобы повторный посев не плодил дубли.
  id text primary key,
  client_id uuid not null references public.accounts (id) on delete cascade,
  dialog_id text not null,
  role text not null check (role in ('user', 'assistant')),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists account_chat_logs_client_created_idx
  on public.account_chat_logs (client_id, created_at asc);
create index if not exists account_chat_logs_dialog_idx
  on public.account_chat_logs (client_id, dialog_id);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts (id) on delete set null,
  client_name text,
  name text not null,
  phone text not null,
  service text,
  goal text,
  visit_date text,
  source text not null default 'widget',
  status text not null default 'new'
    check (status in ('new', 'contacted', 'booked', 'won', 'lost')),
  notes text,
  payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists leads_account_created_idx
  on public.leads (account_id, created_at desc);
create index if not exists leads_created_at_idx
  on public.leads (created_at desc);
create index if not exists leads_status_idx
  on public.leads (status);

create table if not exists public.parser_findings (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  widget text not null,
  scan_id uuid,
  found_at timestamptz not null default now(),
  unique (url, widget)
);

create index if not exists parser_findings_found_at_idx
  on public.parser_findings (found_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts (id) on delete set null,
  plan text not null check (plan in ('start', 'growth', 'enterprise')),
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'GEL',
  paid_at date not null,
  method text not null,
  note text,
  created_at timestamptz not null default now(),
  created_by text
);

create index if not exists payments_account_created_idx
  on public.payments (account_id, created_at desc);
create index if not exists payments_paid_at_idx
  on public.payments (paid_at desc);

create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_actions_created_at_idx
  on public.admin_actions (created_at desc);

alter table public.accounts enable row level security;
alter table public.account_sessions enable row level security;
alter table public.account_chat_logs enable row level security;
alter table public.leads enable row level security;
alter table public.parser_findings enable row level security;
alter table public.payments enable row level security;
alter table public.admin_actions enable row level security;

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public'
--     and table_name in ('accounts','account_sessions','account_chat_logs','leads','parser_findings','payments','admin_actions');
