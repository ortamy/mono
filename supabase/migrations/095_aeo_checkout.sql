-- 095: гостевые счета AEO (Starter $199 / Pro $499) для BlockBee.
--
-- Что здесь и зачем:
--   1. `aeo_checkout_sessions` — заявка + выставленный счёт + операционный
--      статус разовой услуги. Это НЕ подписка и НЕ `payments`: книга выручки
--      считает MRR по тарифам аккаунтов, а разовая услуга сломала бы сверку
--      (`lib/admin/metrics.ts`). Операционный реестр для админки и поддержки —
--      эта таблица.
--   2. `payment_intents.plan` расширяется двумя SKU: `aeo_starter` и `aeo_pro`.
--      Без этого insert интента упадёт на check-констрейнте.
--   3. `payment_intents.checkout_id` — связка «счёт провайдера → заявка».
--      NULL у обычных подписочных счетов; у гостевых — id сессии.
--   4. `payments.plan` НЕ трогаем: разовые услуги в книгу подписок не пишем,
--      иначе `payments_plan_check` + MRR-сверка потребуют отдельного `kind`.
--
-- Идемпотентно: повторный запуск не удаляет данные. Применять после 082.

begin;

-- ── 1. Заявка + счёт ────────────────────────────────────────────────────────

create table if not exists public.aeo_checkout_sessions (
  id uuid primary key default gen_random_uuid(),

  -- Capability-токен для поллинга статуса. В БД лежит только хеш: сырой токен
  -- видит лишь браузер, который его получил.
  public_token_hash text not null unique,

  email text not null,
  -- SKU услуги. Отдельные id, а не `starter`/`pro`: алиасы платёжного
  -- каталога ведут на подписки $49/$199 (lib/payments/plans.ts).
  plan text not null check (plan in ('aeo_starter', 'aeo_pro')),
  amount_usd numeric(10, 2) not null check (amount_usd >= 0),

  -- Контекст аудита: только для менеджера, на цену не влияет.
  audit_url text,
  audit_score int check (audit_score is null or (audit_score >= 0 and audit_score <= 100)),
  lang text not null default 'ru' check (lang in ('ru', 'en')),

  -- open → pending (мемпул) → paid | underpaid; expired — состояние счёта.
  -- Поздняя оплата после `expired` всё равно принимается (деньги → доступ),
  -- поэтому статус не является терминальным для settlement.
  status text not null default 'open'
    check (status in ('open', 'pending', 'paid', 'underpaid', 'expired')),

  coin text not null,
  address_in text not null,
  intent_id uuid references public.payment_intents (id) on delete set null,

  provider text not null default 'blockbee',
  provider_payment_id text,
  paid_amount_usd numeric(10, 2)
    check (paid_amount_usd is null or paid_amount_usd >= 0),

  -- На будущее: выдача доступа/кабинета. На MVP всегда null.
  account_id uuid references public.accounts (id) on delete set null,
  fulfilled_at timestamptz,
  email_sent_at timestamptz,

  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  last_checked_at timestamptz
);

comment on table public.aeo_checkout_sessions is
  'Гостевые счета AEO (BlockBee): заявка, выставленный адрес и статус разовой услуги. Не выручка подписок.';

-- Поллинг ищет по хешу токена — уникальный индекс уже создан inline.
create index if not exists aeo_checkout_sessions_status_created_idx
  on public.aeo_checkout_sessions (status, created_at desc);
create index if not exists aeo_checkout_sessions_email_idx
  on public.aeo_checkout_sessions (email, created_at desc);
create index if not exists aeo_checkout_sessions_address_idx
  on public.aeo_checkout_sessions (address_in);

-- Токен — секрет уровня сессии: анонимным ключом читать нечего.
alter table public.aeo_checkout_sessions enable row level security;

-- ── 2. Новые SKU в интентах ─────────────────────────────────────────────────

alter table public.payment_intents drop constraint if exists payment_intents_plan_check;
alter table public.payment_intents
  add constraint payment_intents_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart', 'agent', 'aeo_starter', 'aeo_pro'));

-- Гостевой счёт не принадлежит аккаунту: account_id остаётся null (колонка
-- уже nullable с 017), а связка с заявкой живёт здесь.
alter table public.payment_intents
  add column if not exists checkout_id uuid references public.aeo_checkout_sessions (id) on delete set null;

create index if not exists payment_intents_checkout_idx
  on public.payment_intents (checkout_id)
  where checkout_id is not null;

comment on column public.payment_intents.checkout_id is
  'Гостевая AEO-заявка; null у обычных подписочных счетов.';

commit;

-- ── 4. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: журнал — служебный факт «файл применён», его строка не должна
-- откатываться вместе с DML. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('095', '095_aeo_checkout')
on conflict (version) do nothing;

-- Проверка после применения:
--   select status, count(*) from public.aeo_checkout_sessions group by status;
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--     where conrelid = 'public.payment_intents'::regclass and conname like '%plan_check';
