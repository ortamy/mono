-- ────────────────────────────────────────────────────────────────────────────
-- 072: self-serve оплата аддона интеллекта через BlockBee.
--
-- Phase B выдавала Mindful / Super Smart вручную и хранила срок. C1 добавляет
-- покупку: клиент выбирает уровень в кабинете, BlockBee выдаёт адрес, вебхук
-- включает уровень и продлевает срок. Тариф (`accounts.plan`) и сегмент
-- (`dashboard_tier`) при этом не меняются — аддон живёт отдельно.
--
-- Почему `payments.plan` расширяется, а не появляется вторая книга выручки:
-- аддон — это деньги, и они должны попадать в ту же книгу, что и тарифы, иначе
-- «Выручка» в админке перестанет сходиться с фактическими поступлениями.
-- `mindful` и `super-smart` — отдельные значения плана, а не подмена тарифа.
--
-- Почему отдельная `intelligence_purchases`: платёж в `payments` фиксирует
-- деньги, но не является блокировкой от повторной выдачи. Вебхук BlockBee может
-- прийти дважды; уникальный `note` в этой таблице — ключ идемпотентности, а
-- `status` позволяет безопасно повторить выдачу, если процесс упал между
-- записью намерения и обновлением аккаунта.
--
-- Идемпотентность миграции: повторный запуск не падает и не дублирует строки.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Планы аддона в книге выручки и в счетах ──────────────────────────────

-- Старые CHECK-ограничения не знают про mindful/super-smart. Удаляем именно
-- check-ограничения по plan, а не угадываем имя: в разных базах они могли быть
-- созданы вручную.
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.payments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%plan%'
  loop
    execute format('alter table public.payments drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.payments
  add constraint payments_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart'));

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.payment_intents'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%plan%'
  loop
    execute format('alter table public.payment_intents drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.payment_intents
  add constraint payment_intents_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart'));

comment on column public.payments.plan is
  'Что оплачено: start | growth | enterprise — тариф; mindful | super-smart — аддон интеллекта.';

-- ── 2. Журнал покупок аддона ────────────────────────────────────────────────

create table if not exists public.intelligence_purchases (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  level text not null check (level in ('mindful', 'super-smart')),
  amount_usd numeric(10, 2) not null check (amount_usd >= 0),
  currency text not null default 'USD',
  provider text not null,
  provider_payment_id text,
  -- Ключ идемпотентности: адрес счёта BlockBee. Один адрес — одна покупка.
  note text not null unique,
  status text not null default 'pending' check (status in ('pending', 'granted')),
  expires_at timestamptz,
  payment_id uuid references public.payments (id) on delete set null,
  granted_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.intelligence_purchases is
  'Покупки аддона интеллекта: ключ идемпотентности вебхука, срок и ссылка на платёж. Одна строка на оплаченный адрес.';

create index if not exists intelligence_purchases_account_idx
  on public.intelligence_purchases (account_id, created_at desc);

alter table public.intelligence_purchases enable row level security;
revoke all on public.intelligence_purchases from anon, authenticated;
grant all on public.intelligence_purchases to service_role;

-- ── 3. Самозапись в журнал (соглашение 042) ─────────────────────────────────

insert into public.applied_migrations (version, name)
values ('072', '072_intelligence_billing')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select version, name from public.applied_migrations where version = '072';
--   select to_regclass('public.intelligence_purchases');
--   select pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.payments'::regclass and conname = 'payments_plan_check';
