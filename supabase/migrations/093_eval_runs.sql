-- ─────────────────────────────────────────────────────────────────────────────
-- 093: журнал eval-прогонов AEO-аудита.
--
-- Зачем. Харнесс `scripts/run-evals.mts` гоняет фикстуры через детерминированную
-- рубрику `aeo-readiness-v1` и judge-модель. Без записи в БД регрессию видно
-- только в консоли CI: «вчера было 0.92, сегодня 0.71» не восстановить.
-- Таблица хранит один результат на фикстуру и прогон, чтобы сравнивать версии
-- по времени и не смешивать разные модели judge.
--
-- Почему metrics jsonb, а не колонки на каждую метрику: набор метрик ещё
-- меняется (сейчас 6 + опытные cost/latency), а история должна оставаться
-- читаемой. Явные колонки — только то, по чему фильтруют: suite, version,
-- fixture, passed, judge_model.
--
-- RLS: политик нет, как у всех таблиц проекта; доступ только service_role.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.eval_runs (
  id uuid primary key default gen_random_uuid(),
  -- Набор: сейчас `aeo`, дальше могут появиться `ax`, `outreach`.
  suite text not null,
  -- Версия рубрики/харнесса: `aeo-readiness-v1`.
  version text not null,
  -- Slug фикстуры: `good-dental-clinic`, `blocked-clinic`.
  fixture text not null,
  -- Все метрики одним объектом: audit_readable, artifact_valid,
  -- score_reproducible, grounded, actionable, safe, score, band.
  metrics jsonb not null default '{}'::jsonb,
  passed boolean not null default false,
  -- Какая модель выносила judge-вердикт; NULL — judge пропущен (нет ключа).
  judge_model text,
  created_at timestamptz not null default now(),
  constraint eval_runs_suite_len_check check (char_length(suite) between 1 and 80),
  constraint eval_runs_version_len_check check (char_length(version) between 1 and 80),
  constraint eval_runs_fixture_len_check check (char_length(fixture) between 1 and 120),
  constraint eval_runs_metrics_size_check check (octet_length(metrics::text) <= 65536)
);

comment on table public.eval_runs is
  'История eval-прогонов: метрики AEO-аудита по фикстурам, для отслеживания регрессий.';
comment on column public.eval_runs.metrics is
  'JSONB с метриками прогона; форма задаётся scripts/run-evals.mts и версией suite.';
comment on column public.eval_runs.judge_model is
  'Модель LLM-judge; NULL — judge пропущен, детерминированные метрики всё равно посчитаны.';

create index if not exists eval_runs_suite_created_idx
  on public.eval_runs (suite, created_at desc);

create index if not exists eval_runs_fixture_created_idx
  on public.eval_runs (fixture, created_at desc);

-- Быстрый список регрессий: только упавшие прогоны.
create index if not exists eval_runs_failed_idx
  on public.eval_runs (created_at desc)
  where passed = false;

alter table public.eval_runs enable row level security;

revoke all on public.eval_runs from anon, authenticated;
grant all on public.eval_runs to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('093', '093_eval_runs')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'eval_runs'
--   order by ordinal_position;
--
--   select fixture, passed, metrics->>'score' as score, created_at
--     from public.eval_runs
--    order by created_at desc limit 20;
