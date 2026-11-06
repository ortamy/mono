-- ─────────────────────────────────────────────────────────────────────────────
-- 099: Конкурентный AEO-отчёт — разовая опция «Сравнение с конкурентом» ($49).
--
-- Что здесь и зачем:
--   1. `aeo_checkout_sessions` получает три вещи:
--      - `plan` пропускает новый SKU `aeo_competitor`;
--      - `competitor_url` — что сканировать (заполняется только для этого SKU);
--      - `audit_session_id` — к какому аудиту привязать сравнение.
--   2. `aeo_competitor_reports` — результат: балл конкурента, JSON сравнения и
--      статус скана. Отдельная таблица, а не JSONB в сессии: сессия — платёжный
--      реестр (деньги/статус), а отчёт — домен результатов со своим жизненным
--      циклом (pending → running → completed | failed).
--   3. `payment_intents.plan` расширяется тем же SKU: без этого insert интента
--      упадёт на check-констрейнте, и вебхук не найдёт счёт.
--
-- Кэш на MVP — UNIQUE (checkout_id, competitor_url): повторный запрос отчёта для
-- уже оплаченной сессии не гоняет сканер заново. Redis в инфраструктуре нет.
--
-- Применять после 098. Файл идемпотентен: повторный запуск не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Гостевая сессия: новый SKU и контекст конкурента ──────────────────────

alter table public.aeo_checkout_sessions
  drop constraint if exists aeo_checkout_sessions_plan_check;

alter table public.aeo_checkout_sessions
  add constraint aeo_checkout_sessions_plan_check
  check (plan in ('aeo_starter', 'aeo_pro', 'aeo_competitor'));

alter table public.aeo_checkout_sessions
  add column if not exists competitor_url text;

alter table public.aeo_checkout_sessions
  add column if not exists audit_session_id text;

comment on column public.aeo_checkout_sessions.competitor_url is
  'URL конкурента для сканирования. Только для SKU aeo_competitor.';
comment on column public.aeo_checkout_sessions.audit_session_id is
  'Идентификатор сессии бесплатного аудита. По нему сравнение привязывается к сайту клиента.';

-- ── 2. Интенты: тот же SKU в check-констрейнте ──────────────────────────────

alter table public.payment_intents drop constraint if exists payment_intents_plan_check;
alter table public.payment_intents
  add constraint payment_intents_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart', 'agent', 'aeo_starter', 'aeo_pro', 'aeo_competitor'));

-- ── 3. Отчёты о сравнении с конкурентом ─────────────────────────────────────

create table if not exists public.aeo_competitor_reports (
  id uuid primary key default gen_random_uuid(),

  -- Оплаченная сессия, в рамках которой куплено сравнение. Одна сессия — один
  -- скан: $49 продаёт ровно одного конкурента.
  checkout_id uuid not null references public.aeo_checkout_sessions (id) on delete cascade,

  -- Копия контекста на момент заказа: сайт клиента и его балл из аудита.
  -- Храним копией, а не только через JOIN: сессию могут поправить вручную.
  audit_session_id text,
  audit_url text,
  user_score int check (user_score is null or (user_score >= 0 and user_score <= 100)),

  competitor_url text not null,
  competitor_score int
    check (competitor_score is null or (competitor_score >= 0 and competitor_score <= 100)),

  -- Сырое сравнение: дельта, общие/уникальные проблемы, версия алгоритма.
  comparison_data jsonb not null default '{}'::jsonb,

  scan_status text not null default 'pending'
    check (scan_status in ('pending', 'running', 'completed', 'failed')),

  -- Счётчик попыток и текст последней ошибки: GET-роут и cron могут добирать
  -- зависший скан, а поддержке нужен повод, а не «pending навсегда».
  scan_attempts int not null default 0 check (scan_attempts >= 0),
  scan_error text,

  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,

  -- Кэш MVP: повторная выдача отчёта по той же паре — чтение, а не сканер.
  constraint aeo_competitor_reports_checkout_competitor_key
    unique (checkout_id, competitor_url)
);

comment on table public.aeo_competitor_reports is
  'Отчёты AEO-сравнения с конкурентом (upsell $49): балл конкурента и JSON сравнения. Не выручка.';

create index if not exists aeo_competitor_reports_checkout_idx
  on public.aeo_competitor_reports (checkout_id, created_at desc);

-- Свип зависших сканов: «pending/running старше N минут» — единственный запрос,
-- который пойдёт по статусу, а не по id.
create index if not exists aeo_competitor_reports_status_idx
  on public.aeo_competitor_reports (scan_status, created_at)
  where scan_status in ('pending', 'running');

alter table public.aeo_competitor_reports enable row level security;

commit;

-- ── 4. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: строка журнала — служебный факт «файл применён», она не должна
-- откатываться вместе с DDL. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('099', '099_aeo_competitor_reports')
on conflict (version) do nothing;

-- Проверка после применения:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--     where conrelid = 'public.aeo_checkout_sessions'::regclass and conname like '%plan_check';
--   select scan_status, count(*) from public.aeo_competitor_reports group by scan_status;
--   select version, name from public.applied_migrations where version = '099';
