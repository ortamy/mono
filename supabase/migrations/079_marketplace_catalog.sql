-- ─────────────────────────────────────────────────────────────────────────────
-- 079: Agent Marketplace — каталог (витрина) отдельно от рабочего пространства.
--
-- Зачем отдельные таблицы, а не колонки в public.agents:
--   • у одного агента несколько тарифов (1:N), а не одна цена;
--   • витрине нужны статус публикации, категория, порядок, обложка и локализованные
--     тексты — это товарные поля, которых не должно быть в runtime-ростере;
--   • оркестратор читает agents целиком; «товарные» колонки там пришлось бы
--     фильтровать в каждом вызове, а забытый фильтр показал бы внутреннюю роль.
--
-- Связь с runtime — только по agent_id (стабильный uuid, не slug): переименование
-- роли (как ux-auditor → ux-architect в 078) не должно ломать карточку товара.
--
-- RLS: политик нет, как у всех таблиц проекта. Браузер в Supabase не ходит,
-- сервер использует service_role. anon/authenticated не получают ни грантов,
-- ни строк.
--
-- Скрипт идемпотентный: повторный запуск не дублирует таблицы и индексы.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Товар витрины ──────────────────────────────────────────────────────────

create table if not exists public.marketplace_products (
  id uuid primary key default gen_random_uuid(),
  -- Стабильный URL карточки: /marketplace/<slug>.
  slug text not null unique
    check (slug ~ '^[a-z0-9-]{2,64}$'),
  -- Агент, который реально исполняет товар. NULL — «скоро» / сервис без роли.
  agent_id uuid references public.agents (id) on delete restrict,
  kind text not null default 'agent'
    check (kind in ('agent', 'bundle', 'service')),
  -- Категория фильтра. Список категорий живёт в коде (lib/marketplace/categories.ts),
  -- а не в CHECK: новая категория не должна требовать миграции.
  category text not null default 'other',
  status text not null default 'draft'
    check (status in ('draft', 'live', 'archived')),
  featured boolean not null default false,
  sort_order integer not null default 0,
  icon text,
  cover_url text,
  -- { ru: { name, summary, description, features[] }, en: { ... } }
  copy jsonb not null default '{}'::jsonb,
  version text not null default '1.0.0',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.marketplace_products is
  'Витрина Agent Marketplace: товарная карточка поверх runtime-роли agents. Оркестратор о таблице не знает.';
comment on column public.marketplace_products.agent_id is
  'Runtime-роль, которая исполняет товар. NULL — карточка «скоро» или сервис без агента.';
comment on column public.marketplace_products.copy is
  'Локализованные тексты {ru,en}: name, summary, description, features[]. Валидируется zod в lib/marketplace/schema.ts.';

create index if not exists marketplace_products_status_idx
  on public.marketplace_products (status, category, sort_order);
create index if not exists marketplace_products_agent_idx
  on public.marketplace_products (agent_id)
  where agent_id is not null;

-- Один товар на роль в MVP: bundle можно завести позже, сняв ограничение.
create unique index if not exists marketplace_products_agent_uidx
  on public.marketplace_products (agent_id)
  where agent_id is not null;

-- ── 2. Тариф товара ──────────────────────────────────────────────────────────

create table if not exists public.marketplace_tiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.marketplace_products (id) on delete cascade,
  -- Канон тот же, что у IntelligenceLevel (069): через дефис, не super_smart.
  tier text not null
    check (tier in ('standard', 'mindful', 'super-smart')),
  title text not null,
  price_usd numeric(10, 2) not null default 0
    check (price_usd >= 0),
  currency text not null default 'USD'
    check (currency in ('USD')),
  -- NULL — бессрочно. Для платного счёта нужен конечный срок.
  term_days integer
    check (term_days is null or (term_days >= 1 and term_days <= 3650)),
  -- { runsPerMonth, safetyRunsPerDay, maxPagesPerRun, artifacts[], modes[], maxOutputTokens }
  limits jsonb not null default '{}'::jsonb,
  -- Фичи для карточки тарифа: ["DOM-снимок", "llms.txt", ...].
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketplace_tiers_product_tier_key unique (product_id, tier)
);

comment on table public.marketplace_tiers is
  'Тарифы товара витрины. limits — единственный серверный источник правды по квотам; UI читает их через API.';
comment on column public.marketplace_tiers.limits is
  'Квоты тарифа. runsPerMonth = null означает безлимит; 0 — «нельзя»; отсутствие поля — ошибка конфигурации (fail closed).';

create index if not exists marketplace_tiers_product_active_idx
  on public.marketplace_tiers (product_id, is_active, sort_order);

-- ── 3. Доступ ────────────────────────────────────────────────────────────────

alter table public.marketplace_products enable row level security;
alter table public.marketplace_tiers enable row level security;

revoke all on public.marketplace_products from anon, authenticated;
revoke all on public.marketplace_tiers from anon, authenticated;

grant all on public.marketplace_products to service_role;
grant all on public.marketplace_tiers to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('079', '079_marketplace_catalog')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select to_regclass('public.marketplace_products'), to_regclass('public.marketplace_tiers');
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_schema = 'public' and table_name in ('marketplace_products','marketplace_tiers');
--   -- ожидаем только service_role
