-- ─────────────────────────────────────────────────────────────────────────────
-- 080: Agent Marketplace — доступ тенанта и журнал заказов.
--
-- Две таблицы:
--   • account_installed_agents — «что куплено/установлено» у конкретного аккаунта.
--     Одна строка на продукт; апгрейд меняет tier, история остаётся в заказах.
--   • marketplace_orders — заявка и покупка: requested → pending_payment → paid →
--     granted (плюс cancelled/expired/refunded). Один журнал, а не два: заявка без
--     оплаты и крипто-покупка отличаются provider/status, но не сущностью.
--
-- Почему не поля в accounts: продуктов много, у каждого свой тариф и срок.
-- Почему не payments: платёж — деньги, установка — доступ. Смешав их, получаем
-- «оплатил, но доступа нет» и наоборот.
--
-- Идемпотентность:
--   • marketplace_orders.note UNIQUE — ключ повтора вебхука/заявки;
--   • частичный UNIQUE по открытому заказу (account_id, product_id, tier) —
--     двойной клик не создаёт две заявки;
--   • account_installed_agents UNIQUE (account_id, product_id) — одна установка;
--   • grant_expires_at фиксирует срок ДО записи доступа: повтор не продлевает его
--     второй раз (та же схема, что claimPurchaseExpiry у аддона интеллекта).
--
-- RLS: deny-all, как у всех таблиц проекта; доступ только с service_role.
-- Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Установленные агенты ─────────────────────────────────────────────────

create table if not exists public.account_installed_agents (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  product_id uuid not null references public.marketplace_products (id) on delete restrict,
  tier text not null
    check (tier in ('standard', 'mindful', 'super-smart')),
  status text not null default 'active'
    check (status in ('active', 'suspended', 'expired', 'revoked')),
  source text not null default 'manual_grant'
    check (source in ('purchase', 'manual_grant', 'trial', 'admin')),
  order_id uuid,
  payment_id uuid references public.payments (id) on delete set null,
  started_at timestamptz not null default now(),
  -- NULL — бессрочно.
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_installed_agents_account_product_key unique (account_id, product_id)
);

comment on table public.account_installed_agents is
  'Купленные/выданные агенты конкретного аккаунта. Одна строка на продукт; tier обновляется при апгрейде, история — в marketplace_orders.';
comment on column public.account_installed_agents.expires_at is
  'NULL — бессрочно. Истёкшая установка не удаляется: кабинет показывает срок, серверный гейт отказывает в запуске.';

create index if not exists account_installed_agents_account_status_idx
  on public.account_installed_agents (account_id, status, expires_at);

-- ── 2. Заказы ────────────────────────────────────────────────────────────────

create table if not exists public.marketplace_orders (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  product_id uuid not null references public.marketplace_products (id) on delete restrict,
  tier text not null
    check (tier in ('standard', 'mindful', 'super-smart')),
  status text not null default 'requested'
    check (status in ('requested', 'pending_payment', 'paid', 'granted', 'cancelled', 'expired', 'refunded')),
  provider text not null default 'manual'
    check (provider in ('manual', 'blockbee', 'stripe')),
  -- Снапшот цены и срока на момент заказа: тариф могли изменить после оплаты.
  amount_usd numeric(10, 2) not null default 0
    check (amount_usd >= 0),
  term_days integer
    check (term_days is null or (term_days >= 1 and term_days <= 3650)),
  currency text not null default 'USD'
    check (currency in ('USD')),
  -- Ключ идемпотентности: адрес счёта у BlockBee или request:<uuid> у заявки.
  note text not null unique,
  payment_intent_id uuid references public.payment_intents (id) on delete set null,
  payment_id uuid references public.payments (id) on delete set null,
  provider_payment_id text,
  -- Срок, зафиксированный до выдачи. Повторный вебхук берёт его, а не прибавляет период.
  grant_expires_at timestamptz,
  requested_at timestamptz not null default now(),
  paid_at timestamptz,
  granted_at timestamptz,
  closed_at timestamptz,
  -- Причина сбоя активации для админа. Очищается при успешной выдаче.
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.marketplace_orders is
  'Заявки и покупки агентов: один журнал для ручной выдачи и криптооплаты. granted ставит только детерминированный код.';
comment on column public.marketplace_orders.grant_expires_at is
  'Зафиксированный срок выдачи. Нужен, чтобы повторный вебхук не продлил доступ второй раз.';

-- Открытый заказ на тот же продукт/тариф не дублируется двойным кликом.
create unique index if not exists marketplace_orders_open_uidx
  on public.marketplace_orders (account_id, product_id, tier)
  where status in ('requested', 'pending_payment');

-- FK установки на заказ добавляем после создания orders: таблица install
-- создана раньше, а циклическая ссылка в DDL не нужна.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'account_installed_agents_order_fk'
  ) then
    alter table public.account_installed_agents
      add constraint account_installed_agents_order_fk
      foreign key (order_id) references public.marketplace_orders (id) on delete set null;
  end if;
end $$;

create index if not exists marketplace_orders_account_status_idx
  on public.marketplace_orders (account_id, status, created_at desc);
create index if not exists marketplace_orders_status_created_idx
  on public.marketplace_orders (status, created_at desc);
create index if not exists marketplace_orders_product_idx
  on public.marketplace_orders (product_id, created_at desc);

-- ── 3. Доступ ────────────────────────────────────────────────────────────────

alter table public.account_installed_agents enable row level security;
alter table public.marketplace_orders enable row level security;

revoke all on public.account_installed_agents from anon, authenticated;
revoke all on public.marketplace_orders from anon, authenticated;

grant all on public.account_installed_agents to service_role;
grant all on public.marketplace_orders to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('080', '080_marketplace_entitlements')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select to_regclass('public.account_installed_agents'), to_regclass('public.marketplace_orders');
--   select indexname from pg_indexes where tablename = 'marketplace_orders';
--   -- ожидаем marketplace_orders_open_uidx
