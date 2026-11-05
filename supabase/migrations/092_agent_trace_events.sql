-- ─────────────────────────────────────────────────────────────────────────────
-- 092: учёт стоимости LLM-вызова и свой лёгкий трейсинг агентов.
--
-- Зачем. До этой миграции `agent_runs` знал статус, текст и ±1, но не знал,
-- сколько стоил прогон: `usage` из ответа провайдера выбрасывался в
-- `lib/agents/llm.ts`, модель терялась, а длительность шага нигде не жила.
-- Для тарифа super-smart, который продаётся «по запросу», это означало
-- продажу вслепую: маржу посчитать нельзя.
--
-- Что вводится:
--   1. Телеметрия прогона в `agent_runs`: провайдер, модель, входные и
--      выходные токены, расчётная стоимость, длительность успешной попытки,
--      `trace_id` для связи с событиями.
--   2. `agent_trace_events` — append-only события с OTel-совместимыми именами
--      (`trace_id`, `span_id`, `parent_id`, `start_time`, `end_time`,
--      `duration_ms`, `attributes`). Не Langfuse и не OTel SDK: один процесс
--      на 512 МБ, а данные нужны в админке, а не в отдельном UI.
--
-- Почему в одной миграции с трейсом. Номер 090 занят сегментацией лидов, 091 —
-- ценами маркетплейса; 092 — следующий свободный. Оба изменения относятся к
-- одному контуру наблюдаемости и деплоятся вместе; отдельная 093 для ALTER
-- только усложнила бы порядок применения.
--
-- Почему `cost_usd numeric(12,6)`, а не деньги в центах: стоимость вызова —
-- дробная величина (доли цента), и `numeric` не теряет точность при сумме.
-- `cost_usd` — расчёт по прайсу из `lib/agents/pricing.ts`, не счёт
-- провайдера; при неизвестной модели остаётся NULL, а не выдуманный 0.
--
-- Почему `attributes jsonb` с CHECK по размеру: событие не должно превращаться
-- во вторую копию отчёта. Промпты и HTML в трейс не пишутся — только длины,
-- хеши и коды; потолок 16 КБ на строку.
--
-- RLS: политик нет, как у всех таблиц проекта; доступ только service_role.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Телеметрия прогона в agent_runs ──────────────────────────────────────

alter table public.agent_runs
  add column if not exists provider text,
  add column if not exists model text,
  add column if not exists prompt_tokens integer,
  add column if not exists completion_tokens integer,
  add column if not exists cost_usd numeric(12, 6),
  add column if not exists latency_ms integer,
  add column if not exists trace_id uuid;

-- Именованные констрейнты: `add column ... check` не переживает повторный
-- запуск, поэтому drop/add, как в 081/088.
alter table public.agent_runs drop constraint if exists agent_runs_provider_len_check;
alter table public.agent_runs
  add constraint agent_runs_provider_len_check
  check (provider is null or char_length(provider) <= 40);

alter table public.agent_runs drop constraint if exists agent_runs_model_len_check;
alter table public.agent_runs
  add constraint agent_runs_model_len_check
  check (model is null or char_length(model) <= 120);

alter table public.agent_runs drop constraint if exists agent_runs_prompt_tokens_check;
alter table public.agent_runs
  add constraint agent_runs_prompt_tokens_check
  check (prompt_tokens is null or prompt_tokens >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_completion_tokens_check;
alter table public.agent_runs
  add constraint agent_runs_completion_tokens_check
  check (completion_tokens is null or completion_tokens >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_cost_usd_check;
alter table public.agent_runs
  add constraint agent_runs_cost_usd_check
  check (cost_usd is null or cost_usd >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_latency_ms_check;
alter table public.agent_runs
  add constraint agent_runs_latency_ms_check
  check (latency_ms is null or latency_ms >= 0);

comment on column public.agent_runs.provider is
  'Кто реально ответил: openrouter | deepseek | vibecode. NULL — прогон без вызова модели.';
comment on column public.agent_runs.model is
  'Конкретная модель провайдера (после нормализации не нужна — храним как пришло).';
comment on column public.agent_runs.prompt_tokens is
  'Входные токены из usage провайдера; NULL — usage не пришёл.';
comment on column public.agent_runs.completion_tokens is
  'Выходные токены из usage провайдера; NULL — usage не пришёл.';
comment on column public.agent_runs.cost_usd is
  'Расчётная себестоимость вызова по прайсу lib/agents/pricing.ts, USD; NULL — модель неизвестна.';
comment on column public.agent_runs.latency_ms is
  'Длительность успешной попытки провайдера, мс; NULL — вызова не было.';
comment on column public.agent_runs.trace_id is
  'Сквозной id трейса: связывает строку с agent_trace_events.';

-- Быстрый обзор стоимости: «сколько потратили за период по продукту/тарифу».
create index if not exists agent_runs_cost_created_idx
  on public.agent_runs (created_at desc)
  where cost_usd is not null;

create index if not exists agent_runs_trace_idx
  on public.agent_runs (trace_id)
  where trace_id is not null;

-- ── 2. Append-only события трейса ───────────────────────────────────────────

create table if not exists public.agent_trace_events (
  id bigserial primary key,
  -- Один трейс = один прогон или один план: у плана trace_id = session_id.
  trace_id uuid not null,
  -- OTel-совместимые поля: span_id у события, parent_id — родительский span.
  span_id uuid not null default gen_random_uuid(),
  parent_id uuid,
  session_id uuid references public.orchestrator_sessions (id) on delete set null,
  run_id uuid references public.agent_runs (id) on delete set null,
  agent_slug text,
  account_id uuid references public.accounts (id) on delete set null,
  step_index smallint,
  -- Закрытый список: добавление события — правка CHECK и кода одновременно.
  name text not null,
  start_time timestamptz not null default now(),
  end_time timestamptz,
  duration_ms integer,
  status text not null default 'ok',
  -- Только метаданные: длины, хеши, коды. Промпты и HTML сюда не пишутся.
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint agent_trace_events_name_check
    check (name in (
      'start_run',
      'llm_call',
      'tool_call',
      'generate_artifact',
      'end_run',
      'session_step'
    )),
  constraint agent_trace_events_status_check
    check (status in ('running', 'ok', 'error')),
  constraint agent_trace_events_step_check
    check (step_index is null or (step_index >= 0 and step_index <= 63)),
  constraint agent_trace_events_duration_check
    check (duration_ms is null or duration_ms >= 0),
  constraint agent_trace_events_attributes_check
    check (octet_length(attributes::text) <= 16384)
);

comment on table public.agent_trace_events is
  'Append-only трейс агентов: шаги, вызовы модели, инструменты, артефакты, завершение прогона.';
comment on column public.agent_trace_events.name is
  'start_run | llm_call | tool_call | generate_artifact | end_run | session_step.';
comment on column public.agent_trace_events.attributes is
  'Метаданные события ≤16 КБ: провайдер, модель, токены, стоимость, коды ошибок. Без промптов и PII.';
comment on column public.agent_trace_events.trace_id is
  'UUID прогона или session_id плана; связывает события в один таймлайн.';

-- Таймлайн одного трейса (админский экран).
create index if not exists agent_trace_events_trace_time_idx
  on public.agent_trace_events (trace_id, start_time asc);

-- Шаги плана: восстановить порядок и статусы.
create index if not exists agent_trace_events_session_step_idx
  on public.agent_trace_events (session_id, step_index)
  where session_id is not null;

create index if not exists agent_trace_events_run_idx
  on public.agent_trace_events (run_id)
  where run_id is not null;

-- Стоимость по тенанту/периоду.
create index if not exists agent_trace_events_account_time_idx
  on public.agent_trace_events (account_id, start_time desc)
  where account_id is not null;

-- Последние события для общего таймлайна.
create index if not exists agent_trace_events_time_idx
  on public.agent_trace_events (start_time desc);

-- ── 3. Доступ: только service_role ──────────────────────────────────────────

alter table public.agent_trace_events enable row level security;

revoke all on public.agent_trace_events from anon, authenticated;
grant all on public.agent_trace_events to service_role;

-- bigserial-последовательность: INSERT требует usage, одного grant на таблицу мало.
revoke all on sequence public.agent_trace_events_id_seq from anon, authenticated;
grant usage, select on sequence public.agent_trace_events_id_seq to service_role;

commit;

-- ── 4. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: журнал — служебный факт «файл применён», его строка не должна
-- откатываться вместе с данными. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('092', '092_agent_trace_events')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_runs'
--     and column_name in ('provider','model','prompt_tokens','completion_tokens',
--                         'cost_usd','latency_ms','trace_id');
--
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_trace_events'
--   order by ordinal_position;
--
--   select version, name from public.applied_migrations where version = '092';
--
--   -- после первого прогона:
--   select a.slug, r.provider, r.model, r.prompt_tokens, r.completion_tokens,
--          r.cost_usd, r.latency_ms, r.created_at
--     from public.agent_runs r join public.agents a on a.id = r.agent_id
--    where r.cost_usd is not null
--    order by r.created_at desc limit 10;
