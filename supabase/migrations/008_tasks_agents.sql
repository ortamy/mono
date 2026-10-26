-- ─────────────────────────────────────────────────────────────────────────────
-- 008: Задачи и агенты админки (night-shift).
--
-- Три таблицы:
--   agents     — исполнители (ночная смена, SEO-аудитор, сторож ссылок…);
--   tasks      — что и когда запускать (тип, расписание, config JSONB);
--   task_runs  — история выполнений с результатом в result_md.
--
-- Политика доступа та же, что у остальных таблиц: RLS включён, политик нет,
-- браузер в Supabase не ходит. Сервер использует service_role (обходит RLS),
-- anon/authenticated не получают ни грантов, ни строк.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  status text not null default 'idle'
    check (status in ('idle', 'running')),
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  agent_id uuid not null references public.agents (id) on delete restrict,
  type text not null
    check (type in ('content-draft', 'seo-audit', 'link-check', 'competitor-research', 'manual')),
  schedule text not null default 'manual'
    check (schedule in ('manual', 'nightly', 'weekly')),
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  -- Ссылка на последний run без FK: tasks и task_runs ссылаются друг на друга,
  -- а циклический FK усложняет идемпотентную миграцию. Целостность держит
  -- приложение; колонка нужна только для быстрого списка.
  last_run_id uuid,
  next_run_at timestamptz,
  created_by text not null default 'admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.task_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete restrict,
  status text not null default 'running'
    check (status in ('queued', 'running', 'success', 'failed', 'timeout')),
  triggered_by text not null default 'manual'
    check (triggered_by in ('manual', 'schedule')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  summary text not null default '',
  result_md text not null default '',
  error text,
  created_at timestamptz not null default now()
);

create index if not exists tasks_schedule_idx
  on public.tasks (enabled, next_run_at);
create index if not exists tasks_agent_idx
  on public.tasks (agent_id);
create index if not exists task_runs_task_created_idx
  on public.task_runs (task_id, created_at desc);
create index if not exists task_runs_agent_created_idx
  on public.task_runs (agent_id, created_at desc);
create index if not exists task_runs_status_idx
  on public.task_runs (status);

-- updated_at для tasks: отдельное имя функции, чтобы не конфликтовать с
-- триггерами других миграций.
create or replace function public.tasks_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_touch_updated_at on public.tasks;
create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.tasks_touch_updated_at();

alter table public.agents    enable row level security;
alter table public.tasks     enable row level security;
alter table public.task_runs enable row level security;

-- Двойной барьер из 004: даже если RLS случайно снимут, грантов у anon нет.
revoke all on public.agents    from anon, authenticated;
revoke all on public.tasks     from anon, authenticated;
revoke all on public.task_runs from anon, authenticated;

grant all on public.agents    to service_role;
grant all on public.tasks     to service_role;
grant all on public.task_runs to service_role;

-- Сиды исполнителей. ON CONFLICT не перетирает ручные правки имени/описания.
insert into public.agents (slug, name, description) values
  ('night-shift',      'Ночная смена',        'Автономный агент: контент, аудит и рутина по расписанию.'),
  ('seo-auditor',      'SEO-аудитор',         'Проверяет мета-теги, заголовки и структуру страниц app/.'),
  ('link-keeper',      'Сторож ссылок',       'Ищет битые внутренние ссылки в app/ и components/.'),
  ('competitor-scout', 'Разведчик',           'Собирает заметки по конкурентам и формирует сводку.'),
  ('operator',         'Оператор',            'Ручные задачи администратора без расписания.')
on conflict (slug) do nothing;

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public' and table_name in ('agents','tasks','task_runs');
--   select slug, name from public.agents order by slug;
