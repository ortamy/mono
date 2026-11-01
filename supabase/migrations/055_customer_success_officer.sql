-- ─────────────────────────────────────────────────────────────────────────────
-- 055: Customer Success Officer — explicit memory and a self-rewriting playbook.
--
-- Why two tables:
--   * `agent_memory` is the officer's bounded memory: a state snapshot per cycle
--     plus (optionally) individual episodes/patterns/avoids/rules. The officer
--     keeps at most 50 episodes in the payload; the table is append-only so a
--     cycle can always be audited or replayed.
--   * `cs_playbooks` stores the current playbook per agent, because the officer
--     rewrites it. Keeping it out of `agents.description` / `tasks.config`
--     matters: those are human-owned fields, and a loop that edits them would be
--     impossible to review or roll back.
--
-- The local officer writes JSON files under `data/cs/` by default. The server
-- adapter is opt-in via `CS_MEMORY_STORE=supabase`; if these tables are missing
-- the officer falls back to files instead of failing a cycle. Run this migration
-- before enabling that flag.
--
-- The script is idempotent and self-records in `applied_migrations` (042).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.agent_memory (
  id uuid primary key default gen_random_uuid(),
  agent_slug text not null,
  cycle integer not null default 0 check (cycle >= 0),
  -- `state` is the compact snapshot the officer loads; the other kinds are
  -- fine-grained records for audit and future analytics.
  kind text not null check (kind in ('state', 'episode', 'pattern', 'avoid', 'rule')),
  scope text not null default 'global' check (scope in ('client', 'segment', 'global')),
  scope_key text,
  payload jsonb not null,
  outcome text check (outcome in ('success', 'failure', 'unknown')),
  observed_delta numeric(10, 2),
  created_at timestamptz not null default now()
);

create index if not exists agent_memory_agent_created_idx
  on public.agent_memory (agent_slug, created_at desc);

create index if not exists agent_memory_scope_idx
  on public.agent_memory (agent_slug, scope, scope_key);

comment on table public.agent_memory is
  'Bounded agent memory: the officer keeps <=50 episodes in a state payload; rows are append-only for audit.';

comment on column public.agent_memory.observed_delta is
  'Measured change after the action (percentage points for attendance skills; 1 = invoice recovered / seat added).';

alter table public.agent_memory enable row level security;
revoke all on public.agent_memory from anon, authenticated;
grant all on public.agent_memory to service_role;

create table if not exists public.cs_playbooks (
  agent_slug text primary key,
  version integer not null check (version > 0),
  content jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'customer-success-officer'
);

comment on table public.cs_playbooks is
  'Current self-rewritten playbook per agent. Weights, avoids and learned rules; validated by lib/cs/playbook.ts before write.';

alter table public.cs_playbooks enable row level security;
revoke all on public.cs_playbooks from anon, authenticated;
grant all on public.cs_playbooks to service_role;

commit;

-- ── Self-record in the migration ledger (042 convention) ────────────────────

insert into public.applied_migrations (version, name)
values ('055', '055_customer_success_officer')
on conflict (version) do nothing;

-- ── Verification ────────────────────────────────────────────────────────────
--   select relname, relrowsecurity from pg_class
--     where relname in ('agent_memory', 'cs_playbooks');
--   select grantee, privilege_type from information_schema.role_table_grants
--     where table_schema = 'public' and table_name in ('agent_memory', 'cs_playbooks');
--   select version, name from public.applied_migrations where version = '055';
--   select agent_slug, version, updated_at from public.cs_playbooks;
--   select kind, count(*) from public.agent_memory group by kind;
