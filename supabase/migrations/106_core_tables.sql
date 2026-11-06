-- ─────────────────────────────────────────────────────────────────────────────
-- 106: Новая ось данных. accounts, orders, subscriptions, entitlements.
--
-- Модель:
--   accounts 1─N orders            — заказы: подписка, агент, связка, услуга
--   accounts 1─N subscriptions     — периоды Agent OS (trial/active/past_due/…)
--   accounts 1─N entitlements      — «что доступно»: os | product | bundle
--   orders   1─N entitlements      — какой заказ выдал доступ
--   orders   1─N subscriptions     — какой заказ оплатил период
--
-- Ключевые правила:
--   • подписка ОС обязательна: без активного entitlements(kind='os') нельзя
--     купить агента и нельзя запустить прогон (функции — миграция 108);
--   • одна установка на (account_id, sku_id): апгрейд меняет tier, не создаёт
--     вторую строку;
--   • связка = один orders(kind='bundle') + N entitlements(product) с общим
--     bundle_product_id;
--   • деньги живут в orders: payments / payment_intents удалены в 105;
--   • срок доступа фиксируется в grant_expires_at ДО выдачи, чтобы повторный
--     вебхук не продлил период второй раз.
--
-- accounts НЕ пересоздаётся: это идентичность и авторизация. Миграция
-- поддерживает оба случая — существующую таблицу 003 и пустую базу:
-- create if not exists + add column if not exists.
--
-- Применять после 105. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. accounts — идентичность (не биллинг) ─────────────────────────────────

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  clinic_name text not null default '',
  domain text not null default '',
  api_key text not null unique,
  knowledge text not null default '',
  onboarding jsonb not null default '{"clinicName":false,"knowledge":false,"snippet":false}'::jsonb,
  widget_enabled boolean not null default true,
  widget jsonb,
  password_hash text not null,
  password_salt text not null,
  webhook_url text not null default '',
  ics_url text not null default '',
  blocked boolean not null default false,
  blocked_reason text,
  blocked_at timestamptz,
  role text not null default 'user' check (role in ('user', 'admin')),
  telegram_chat_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Существующая accounts (003) не имеет updated_at; остальные колонки уже есть.
alter table public.accounts add column if not exists updated_at timestamptz not null default now();

comment on table public.accounts is
  'Идентичность и авторизация. Биллинга здесь больше нет: срок — в subscriptions, доступ — в entitlements.';
comment on column public.accounts.widget is
  'Конфиг AI-Консьержа (бывший виджет) до переноса в настройки агента. Не тариф и не срок.';

-- ── 2. orders — единственная книга заказов ──────────────────────────────────

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),

  account_id uuid not null references public.accounts (id) on delete cascade,

  -- Тип продажи. Один и тот же заказ-журнал для подписки, агента, связки и услуги.
  kind text not null
    check (kind in ('subscription', 'agent', 'bundle', 'service')),

  -- SKU: 'os-base' для подписки, slug товара для агента/связки.
  sku_id text not null,
  -- FK на товар. NOT NULL: даже подписка ОС — это SKU в marketplace_products.
  product_id uuid not null references public.marketplace_products (id) on delete restrict,

  tier text
    check (tier is null or tier in ('standard', 'mindful', 'super-smart')),

  status text not null default 'requested'
    check (status in ('requested', 'pending_payment', 'paid', 'granted',
                      'fulfilled', 'cancelled', 'expired', 'refunded')),

  -- Деньги — здесь, отдельной книги payments больше нет.
  amount_usd numeric(10, 2) not null default 0 check (amount_usd >= 0),
  discount_usd numeric(10, 2) not null default 0 check (discount_usd >= 0),
  currency text not null default 'USD' check (currency = 'USD'),

  provider text not null default 'manual'
    check (provider in ('manual', 'blockbee', 'stripe')),
  provider_ref text,
  provider_invoice_url text,
  provider_invoice_expires_at timestamptz,

  -- Ключ идемпотентности: адрес BlockBee или request:<uuid>. UNIQUE — повтор
  -- вебхука возвращает существующий заказ, а не создаёт второй.
  note text not null unique,
  idempotency_key text,

  -- Снимок состава связки на момент заказа: правка состава после оплаты не
  -- должна менять то, что выдадут.
  items_snapshot jsonb,
  bundle_product_id uuid references public.marketplace_products (id) on delete set null,
  promo_code text,

  -- Срок, зафиксированный до выдачи. Повторный вебхук берёт его, а не
  -- прибавляет период второй раз.
  grant_expires_at timestamptz,

  requested_at timestamptz not null default now(),
  paid_at timestamptz,
  granted_at timestamptz,
  closed_at timestamptz,
  error text,

  source text not null default 'web'
    check (source in ('web', 'cabinet', 'admin', 'webhook', 'cron')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.orders is
  'Единственная книга заказов: подписка ОС, агент, связка, услуга. Деньги и статус — здесь; доступ — в entitlements.';
comment on column public.orders.note is
  'Ключ идемпотентности: адрес BlockBee или request:<uuid>. UNIQUE.';
comment on column public.orders.grant_expires_at is
  'Срок доступа, зафиксированный до выдачи. Повтор вебхука его не продлевает.';

-- Открытый заказ на тот же товар/тариф не дублируется двойным кликом.
create unique index if not exists orders_open_uidx
  on public.orders (account_id, product_id, coalesce(tier, '-'))
  where status in ('requested', 'pending_payment');

create unique index if not exists orders_idempotency_uidx
  on public.orders (idempotency_key)
  where idempotency_key is not null;

create unique index if not exists orders_provider_ref_uidx
  on public.orders (provider, provider_ref)
  where provider_ref is not null;

create index if not exists orders_account_status_idx
  on public.orders (account_id, status, created_at desc);
create index if not exists orders_status_created_idx
  on public.orders (status, created_at desc);
create index if not exists orders_product_created_idx
  on public.orders (product_id, created_at desc);

-- ── 3. subscriptions — периоды Agent OS ─────────────────────────────────────
-- plan_id — канон 'os-base'. Период 30 дней. Trial — 7 дней. Grace — 3 дня,
-- считается в функциях 108 от period_end, а не отдельным полем.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),

  account_id uuid not null references public.accounts (id) on delete cascade,
  plan_id text not null default 'os-base',

  status text not null default 'trial'
    check (status in ('trial', 'active', 'past_due', 'expired', 'revoked')),

  period_start timestamptz not null default now(),
  period_end timestamptz not null,
  trial_ends_at timestamptz,

  -- NULL — неограниченное число мест (тариф os-base).
  seats integer check (seats is null or seats >= 1),
  cancel_at_period_end boolean not null default false,

  provider text not null default 'manual'
    check (provider in ('manual', 'blockbee', 'stripe')),
  provider_subscription_id text,

  source_order_id uuid references public.orders (id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.subscriptions is
  'Периоды Agent OS. Один живой период на аккаунт; история периодов сохраняется.';
comment on column public.subscriptions.seats is
  'NULL — неограниченное число мест. os-base продаётся без ограничения мест.';
comment on column public.subscriptions.period_end is
  'Конец оплаченного периода. Grace 3 дня считается от него в функциях 108.';

-- Один живой период: нельзя иметь две активные подписки одновременно.
create unique index if not exists subscriptions_one_live_uidx
  on public.subscriptions (account_id)
  where status in ('trial', 'active', 'past_due');

create index if not exists subscriptions_account_created_idx
  on public.subscriptions (account_id, created_at desc);

-- ── 4. entitlements — единственный источник доступа ─────────────────────────
-- kind='os'    → sku_id='os-base', продукт Agent OS;
-- kind='product' → агент из каталога;
-- kind='bundle'  → связка (сама по себе доступ не открывает — открывают
--                  product-entitlements компонентов).

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),

  account_id uuid not null references public.accounts (id) on delete cascade,
  kind text not null check (kind in ('os', 'product', 'bundle')),

  sku_id text not null,
  product_id uuid not null references public.marketplace_products (id) on delete restrict,
  tier text
    check (tier is null or tier in ('standard', 'mindful', 'super-smart')),

  status text not null default 'active'
    check (status in ('active', 'suspended', 'expired', 'revoked')),
  source text not null default 'purchase'
    check (source in ('purchase', 'trial', 'manual_grant', 'admin', 'bundle')),

  source_order_id uuid references public.orders (id) on delete set null,

  -- Из какой связки пришёл компонент. NULL — куплен отдельно.
  bundle_product_id uuid references public.marketplace_products (id) on delete set null,

  starts_at timestamptz not null default now(),
  expires_at timestamptz, -- NULL — бессрочно
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint entitlements_account_sku_key unique (account_id, sku_id),
  -- ОС — это ровно SKU os-base, иначе гейт разъедется.
  constraint entitlements_os_sku_check
    check (kind <> 'os' or sku_id = 'os-base')
);

comment on table public.entitlements is
  'Что доступно аккаунту: os | product | bundle. Единственный ответ на «можно ли видеть и запускать».';
comment on column public.entitlements.bundle_product_id is
  'Связка, из которой пришёл компонент. Отзыв связки не отзывает отдельно купленный компонент.';

create index if not exists entitlements_account_kind_idx
  on public.entitlements (account_id, kind, status);
create index if not exists entitlements_sku_idx
  on public.entitlements (sku_id);
create index if not exists entitlements_expiry_idx
  on public.entitlements (expires_at)
  where expires_at is not null;

-- ── 5. Доступ: RLS deny-all + только service_role ───────────────────────────

alter table public.orders        enable row level security;
alter table public.subscriptions enable row level security;
alter table public.entitlements  enable row level security;

revoke all on public.orders        from public, anon, authenticated;
revoke all on public.subscriptions from public, anon, authenticated;
revoke all on public.entitlements  from public, anon, authenticated;

grant all on public.orders        to service_role;
grant all on public.subscriptions to service_role;
grant all on public.entitlements  to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('106', '106_core_tables')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select to_regclass('public.orders'), to_regclass('public.subscriptions'),
--          to_regclass('public.entitlements');
--   -- ожидаем три имени, не NULL
--
--   select indexname from pg_indexes
--    where schemaname = 'public'
--      and tablename in ('orders', 'subscriptions', 'entitlements')
--    order by tablename, indexname;
--   -- ожидаем orders_open_uidx, orders_idempotency_uidx, orders_provider_ref_uidx,
--   --         subscriptions_one_live_uidx, entitlements_account_kind_idx, …
--
--   select relname, relrowsecurity from pg_class
--    where relname in ('orders', 'subscriptions', 'entitlements');
--   -- ожидаем relrowsecurity = true у всех трёх
