-- ─────────────────────────────────────────────────────────────────────────────
-- 034: CRM-пайплайн проектов и ретейнеров (MRR) в админке.
--
-- Зачем две новые таблицы, а не колонки в leads/payments:
--   * leads — заявки с виджета и лендинга; их жизненный цикл (new/contacted/
--     booked/won/lost) описывает обработку заявки, а не этапы продажи
--     агентства, и не совпадает с ними;
--   * payments — книга фактически полученных денег. Проект на этапе proposal
--     ещё не выручка: если положить его в payments, отчёты по кассе начнут
--     врать. Поэтому пайплайн хранится отдельно, в projects.
--
-- Почему text + check, а не enum: значение enum нельзя добавить внутри
-- транзакции, а список этапов и статусов может вырасти. Check-ограничение даёт
-- тот же контроль и меняется одной миграцией. При этом `create table if not
-- exists` и `create index if not exists` делают скрипт идемпотентным: повторный
-- запуск не удаляет данные и не падает.
--
-- Почему numeric(12,2), а не float: суммы в долларах не должны накапливать
-- ошибку округления. PostgREST отдаёт numeric строкой — роуты /api/admin/*
-- приводят её к number через Number(...).
--
-- retainers.project_id -> on delete set null: удаление проекта не должно
-- стирать историю ежемесячной выручки. Ретейнер переживает проект и остаётся в
-- отчёте отдельной строкой со своим client_name.
--
-- RLS включён без политик — та же политика проекта, что в 003/019/024:
-- браузер в Supabase не ходит, anon/authenticated не получают ни строки, а
-- сервер работает с service_role и обходит RLS. Гранты выданы явно, чтобы
-- доступ не зависел от default privileges.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Проекты: пайплайн сделок ─────────────────────────────────────────────

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_name text not null,
  company text not null default '',
  contact text not null default '',
  project_type text not null default 'custom-dev'
    check (project_type in ('agent-os', 'custom-dev')),
  total_value_usd numeric(12, 2) not null default 0
    check (total_value_usd >= 0),
  status text not null default 'lead'
    check (status in ('lead', 'discovery', 'proposal', 'negotiation', 'won', 'delivered', 'lost')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- created_at desc — порядок ленты в админке (свежие сверху);
-- status — фильтр по этапам пайплайна.
create index if not exists projects_created_at_idx
  on public.projects (created_at desc);
create index if not exists projects_status_idx
  on public.projects (status);

-- ── 2. Ретейнеры: ежемесячная выручка (MRR) ─────────────────────────────────

create table if not exists public.retainers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  client_name text not null,
  monthly_value_usd numeric(12, 2) not null default 0
    check (monthly_value_usd >= 0),
  next_billing_date date not null,
  status text not null default 'active'
    check (status in ('active', 'paused', 'cancelled')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- project_id — «какие ретейнеры висят на проекте»;
-- next_billing_date — «что выставлять на этой неделе»;
-- status — активный MRR отдельно от приостановленного;
-- created_at desc — порядок ленты в админке.
create index if not exists retainers_project_idx
  on public.retainers (project_id);
create index if not exists retainers_next_billing_idx
  on public.retainers (next_billing_date);
create index if not exists retainers_status_idx
  on public.retainers (status);
create index if not exists retainers_created_at_idx
  on public.retainers (created_at desc);

-- ── 3. RLS и гранты: браузер — ничего, service_role — всё ───────────────────
--
-- Политик здесь нет намеренно: это deny-all, а не недоделка. Админка читает и
-- пишет только через серверные роуты /api/admin/projects и
-- /api/admin/retainers, которые сначала проверяют подписанную куку admin_token.

alter table public.projects enable row level security;
alter table public.retainers enable row level security;

revoke all on public.projects from anon, authenticated;
revoke all on public.retainers from anon, authenticated;

grant all on public.projects to service_role;
grant all on public.retainers to service_role;

commit;

-- ── 4. Проверка после выполнения ────────────────────────────────────────────
--
-- Обе таблицы существуют, RLS включён, грантов у anon/authenticated нет:
--
--   select relname, relrowsecurity from pg_class
--   where relname in ('projects', 'retainers');
--
--   select table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public'
--     and table_name in ('projects', 'retainers')
--   order by table_name, grantee;
