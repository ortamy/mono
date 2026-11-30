-- ─────────────────────────────────────────────────────────────────────────────
-- 133: Execution Graph — определения графов и прогоны.
--
-- Зачем. Продажа Enterprise-клиентам требует детерминированного графа: узлы —
-- агенты, рёбра — переходы, по которым видно, где ретраи, где ветвление и где
-- HITL. Это надстройка над существующим оркестратором (`orchestrator_sessions`):
-- у того план линейный и состояние — только список отчётов, а графу нужен общий
-- `state`, текущий узел и история попыток.
--
-- Две таблицы, а не одна:
--   agent_graphs     — определение графа (редактируется, версионируется);
--   agent_graph_runs — прогон (append-only исполнение, состояние в JSONB).
-- Так история и replay не переписывают определения.
--
-- `agent_graph_runs.state_json` — источник истины исполнения: движок пишет его
-- после каждого перехода, поэтому прогон переживает рестарт процесса. `error`
-- и `updated_at` — диагностика зависших прогонов (как 038).
--
-- RLS: политик нет, доступ только service_role — как у всех таблиц проекта.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.agent_graphs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  version integer not null default 1,
  definition_json jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'live', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_graphs_status_idx
  on public.agent_graphs (status);
create index if not exists agent_graphs_created_idx
  on public.agent_graphs (created_at desc);

create table if not exists public.agent_graph_runs (
  id uuid primary key default gen_random_uuid(),
  graph_id uuid references public.agent_graphs (id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'interrupted', 'waiting_approval', 'paused', 'completed', 'failed', 'cancelled')),
  current_node_id text,
  state_json jsonb not null default '{}'::jsonb,
  history_json jsonb not null default '[]'::jsonb,
  pending_interrupt_json jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Потолок, а не гарантия: узел не должен превращать состояние во вторую копию БД.
  constraint agent_graph_runs_state_size_check
    check (octet_length(state_json::text) <= 262144),
  constraint agent_graph_runs_history_size_check
    check (octet_length(history_json::text) <= 1048576)
);

create index if not exists agent_graph_runs_status_idx
  on public.agent_graph_runs (status);
create index if not exists agent_graph_runs_graph_created_idx
  on public.agent_graph_runs (graph_id, created_at desc);
create index if not exists agent_graph_runs_updated_idx
  on public.agent_graph_runs (updated_at);

alter table public.agent_graphs enable row level security;
alter table public.agent_graph_runs enable row level security;

revoke all on public.agent_graphs from anon, authenticated;
revoke all on public.agent_graph_runs from anon, authenticated;
grant all on public.agent_graphs to service_role;
grant all on public.agent_graph_runs to service_role;

commit;

-- ── Самозапись в журнал (соглашение 042) ─────────────────────────────────────
insert into public.applied_migrations (version, name)
values ('133', '133_agent_graphs')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public' and table_name in ('agent_graphs', 'agent_graph_runs');
--
--   select version, name from public.applied_migrations where version = '133';
