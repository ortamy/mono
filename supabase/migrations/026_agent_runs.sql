-- ─────────────────────────────────────────────────────────────────────────────
-- 026: agent_runs — отчёты, сгенерированные из карточки агента.
--
-- Agent Command Center запускает агента напрямую: модель пишет отчёт по роли
-- и задаче по умолчанию, роут сохраняет его здесь и отдаёт полный текст в
-- модалку. «Ценность» в карточке = число записей с value_generated = true.
--
-- Таблица отдельная, а не `admin_actions`: отчёт — это результат, его читают
-- списком; audit log хранит только факт действия и быстро растёт.
--
-- Применять до деплоя кода карточки: без таблицы POST /api/admin/agents/run
-- вернёт 502, а GET /api/admin/agents продолжит работать с ценностью 0.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents (id) on delete cascade,
  -- Роут пишет только финальный статус (success/failed), но констрейнт
  -- оставляет running/timeout для будущих асинхронных прогонов.
  status text not null default 'running'
    check (status in ('running', 'success', 'failed', 'timeout')),
  output_text text not null default '',
  value_generated boolean not null default false,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists agent_runs_agent_created_idx
  on public.agent_runs (agent_id, created_at desc);
create index if not exists agent_runs_created_idx
  on public.agent_runs (created_at desc);

-- Политика доступа та же, что у agents/tasks/task_runs: RLS включён, политик
-- нет, браузер в Supabase не ходит. Сервер использует service_role.
alter table public.agent_runs enable row level security;

revoke all on public.agent_runs from anon, authenticated;
grant all on public.agent_runs to service_role;

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public' and table_name = 'agent_runs';
--   select a.slug, count(*) filter (where r.value_generated) as reports
--   from public.agent_runs r join public.agents a on a.id = r.agent_id
--   group by a.slug order by a.slug;
