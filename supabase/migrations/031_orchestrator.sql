-- ─────────────────────────────────────────────────────────────────────────────
-- 031: Meta-Orchestrator — сессии планирования и Human-in-the-Loop.
--
-- Зачем таблица: оркестратор делает два дорогих вызова модели (план и прогноз),
-- а затем может остановиться и ждать человека. План и прогноз нужно сохранить
-- до одобрения — иначе после перезагрузки страницы админ увидит только пустую
-- модалку и не сможет ни одобрить, ни отклонить сессию.
--
-- Статусы сессии:
--   planning          — план и прогноз ещё генерируются (резерв на будущее);
--   awaiting_approval — ЛЮБОЙ план ждёт решения человека: гейт обязателен,
--                       impact (low/medium/high) — только информация для человека;
--   approved          — человек одобрил, исполнение вот-вот начнётся;
--   executing         — шаги плана выполняются;
--   completed         — исполнение завершено (часть шагов могла упасть);
--   rejected          — человек отклонил план, ничего не запускалось;
--   failed            — не удалось выполнить ни один шаг.
--
-- Почему файл называется 031, а не 030_orchestrator.sql из ТЗ: номер 030 уже
-- занят миграцией 030_executive_metrics.sql. Два файла с одним префиксом
-- ломают порядок применения и делают `supabase db push` непредсказуемым.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.orchestrator_sessions (
  id uuid primary key default gen_random_uuid(),
  goal text not null,
  status text not null default 'planning'
    check (status in ('planning', 'awaiting_approval', 'approved', 'executing', 'completed', 'rejected', 'failed')),
  -- План и прогноз лежат в JSONB, а не в отдельных таблицах: читаются всегда
  -- вместе с сессией, а схема шага ещё будет меняться.
  plan_json jsonb not null default '{}'::jsonb,
  forecast_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists orchestrator_sessions_created_idx
  on public.orchestrator_sessions (created_at desc);
create index if not exists orchestrator_sessions_status_idx
  on public.orchestrator_sessions (status);

-- Политика доступа та же, что у agents/tasks/agent_runs: RLS включён, политик
-- нет, браузер в Supabase не ходит. Сервер использует service_role.
alter table public.orchestrator_sessions enable row level security;

revoke all on public.orchestrator_sessions from anon, authenticated;
grant all on public.orchestrator_sessions to service_role;

-- ── Тип агента: worker или orchestrator ─────────────────────────────────────
-- Оркестратор — не исполнитель: его нельзя ставить шагом собственного плана,
-- поэтому список агентов для LLM фильтруется по agent_type.
alter table public.agents
  add column if not exists agent_type text not null default 'worker';

-- Именованный констрейнт: `add column ... check` не переживает повторный запуск.
alter table public.agents drop constraint if exists agents_agent_type_check;
alter table public.agents
  add constraint agents_agent_type_check
  check (agent_type in ('worker', 'orchestrator'));

-- Meta-Agent уже существует (028) и становится оркестратором. Остальные роли
-- остаются worker: значение по умолчанию уже проставило его при добавлении
-- колонки.
update public.agents
set agent_type = 'orchestrator'
where slug = 'meta-agent';

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public' and table_name = 'orchestrator_sessions';
--
--   select slug, agent_type from public.agents order by agent_type, slug;
--
--   select id, goal, status, created_at from public.orchestrator_sessions
--   order by created_at desc limit 5;
