-- ────────────────────────────────────────────────────────────────────────────
-- 128: наблюдаемость x402 — челленджи, пробы, поля разбора.
--
-- Зачем. 126 создала журнал платежей, 127 укрепила его целостность. Но админка
-- всё ещё не может ответить на три вопроса:
--   1. «Агент увидел цену и ушёл» vs «агент заплатил» — 402-челленджи нигде не
--      логируются, поэтому верх воронки не измеряется;
--   2. «Фасилиатор жив?» — успешные платежи это спрос, а не uptime; нужны
--      независимые пробы;
--   3. «Что именно сломалось?» — в `error_reason` лежит текст, но нет класса
--      (verify / handler / settlement / facilitator), а без него Парето ошибок
--      не построить.
--
-- Что здесь:
--   • поля разбора в `x402_payments`: bazaar_status, facilitator_host,
--     http_status, latency_ms, error_class, quoted_amount_usd, request_id;
--   • `x402_challenges` — одна строка на 402-ответ (paid и discovery);
--   • `service_checks` — независимые пробы paid API/openapi/402index/health.
--
-- Совместимость: всё аддитивно. Код до применения миграции продолжает писать
-- legacy-колонки (см. fallback в lib/x402/payments.ts).
--
-- Применять вручную: `supabase db push` или SQL-редактор, после 127.
-- ────────────────────────────────────────────────────────────────────────────

begin;

/* ------------------------- 1. Поля разбора платежа ------------------------ */

alter table public.x402_payments
  add column if not exists bazaar_status text,
  add column if not exists facilitator_host text,
  add column if not exists http_status integer,
  add column if not exists latency_ms integer,
  add column if not exists error_class text,
  add column if not exists quoted_amount_usd numeric(20, 6),
  add column if not exists request_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.x402_payments'::regclass
      and conname = 'x402_payments_bazaar_status_check'
  ) then
    alter table public.x402_payments
      add constraint x402_payments_bazaar_status_check
      check (bazaar_status is null or bazaar_status in ('declared', 'absent')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.x402_payments'::regclass
      and conname = 'x402_payments_error_class_check'
  ) then
    alter table public.x402_payments
      add constraint x402_payments_error_class_check
      check (
        error_class is null
        or error_class in ('verify', 'handler', 'settlement', 'facilitator', 'client')
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.x402_payments'::regclass
      and conname = 'x402_payments_http_status_check'
  ) then
    alter table public.x402_payments
      add constraint x402_payments_http_status_check
      check (http_status is null or (http_status >= 100 and http_status <= 599)) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.x402_payments'::regclass
      and conname = 'x402_payments_latency_check'
  ) then
    alter table public.x402_payments
      add constraint x402_payments_latency_check
      check (latency_ms is null or (latency_ms >= 0 and latency_ms <= 600000)) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.x402_payments'::regclass
      and conname = 'x402_payments_quoted_check'
  ) then
    alter table public.x402_payments
      add constraint x402_payments_quoted_check
      check (quoted_amount_usd is null or quoted_amount_usd >= 0) not valid;
  end if;
end $$;

-- Админка читает «последние по услуге» и «успехи за окно» — оба разреза.
create index if not exists x402_payments_status_created_idx
  on public.x402_payments (status, created_at desc);
create index if not exists x402_payments_service_created_idx
  on public.x402_payments (service_id, created_at desc);
create index if not exists x402_payments_request_id_idx
  on public.x402_payments (request_id)
  where request_id is not null;

comment on column public.x402_payments.bazaar_status is
  'Заявлено ли extensions.bazaar в PaymentPayload: declared/absent. Не «проиндексировано» — фасилиатор этого не сообщает.';
comment on column public.x402_payments.error_class is
  'Класс отказа для Парето: verify | handler | settlement | facilitator | client.';
comment on column public.x402_payments.quoted_amount_usd is
  'Объявленная цена вызова на момент платежа. Отличается от amount у failed.';

/* --------------------------- 2. 402-челленджи ----------------------------- */

create table if not exists public.x402_challenges (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  kind         text        not null,
  resource     text        not null default '',
  method       text        not null default 'POST',
  has_signature boolean    not null default false,
  http_status  integer     not null default 402,
  ip_hash      text,
  user_agent   text,
  request_id   text,

  constraint x402_challenges_kind_check check (kind in ('discovery', 'paid')),
  constraint x402_challenges_status_check check (http_status >= 100 and http_status <= 599)
);

create index if not exists x402_challenges_created_idx
  on public.x402_challenges (created_at desc);
create index if not exists x402_challenges_kind_created_idx
  on public.x402_challenges (kind, created_at desc);
create index if not exists x402_challenges_request_id_idx
  on public.x402_challenges (request_id)
  where request_id is not null;

comment on table public.x402_challenges is
  'Одна строка на 402-ответ. Верх воронки «увидел цену → заплатил»; GET-discovery отделён от paid-POST.';
comment on column public.x402_challenges.ip_hash is
  'SHA-256 IP, первые 32 hex. Нужен только для «уникальных визитов», не для идентификации.';

alter table public.x402_challenges enable row level security;
revoke all on public.x402_challenges from public, anon, authenticated;
grant all on public.x402_challenges to service_role;
grant usage, select on sequence public.x402_challenges_id_seq to service_role;

/* ----------------------------- 3. Пробы ---------------------------------- */

create table if not exists public.service_checks (
  id           bigserial primary key,
  checked_at   timestamptz not null default now(),
  target       text        not null,
  ok           boolean     not null,
  status_code  integer,
  latency_ms   integer,
  error        text,

  constraint service_checks_target_check
    check (target in ('paid_api', 'health', 'openapi', '402index_file')),
  constraint service_checks_status_check
    check (status_code is null or (status_code >= 100 and status_code <= 599)),
  constraint service_checks_latency_check
    check (latency_ms is null or (latency_ms >= 0 and latency_ms <= 600000))
);

create index if not exists service_checks_target_checked_idx
  on public.service_checks (target, checked_at desc);

comment on table public.service_checks is
  'Независимые пробы доступности. Единственный честный источник uptime: успешный платёж — это спрос, а не аптайм.';

alter table public.service_checks enable row level security;
revoke all on public.service_checks from public, anon, authenticated;
grant all on public.service_checks to service_role;
grant usage, select on sequence public.service_checks_id_seq to service_role;

commit;

-- Самозапись в журнал (соглашение 042/105+).
insert into public.applied_migrations (version, name)
values ('128', '128_x402_observability')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'x402_payments'
--     and column_name in ('bazaar_status','facilitator_host','http_status',
--                         'latency_ms','error_class','quoted_amount_usd','request_id');
--   -- ожидаем 7 строк
--
--   select to_regclass('public.x402_challenges'), to_regclass('public.service_checks');
--   -- ожидаем обе таблицы, не null
--
--   select version, name from public.applied_migrations where version = '128';
--   -- ожидаем 128 | 128_x402_observability
--
--   -- Повторный прогон файла: без ошибок, дублей нет (idempotent).
