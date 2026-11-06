-- ─────────────────────────────────────────────────────────────────────────────
-- 103: Маркетплейс — схема под связки (bundles).
--
-- Что добавляем и зачем:
--   1. marketplace_bundle_items — состав связки: какие товары входят. Связка
--      продаётся как один SKU, но доступ выдаётся по каждому компоненту,
--      поэтому состав должен быть явной таблицей, а не строкой в copy.
--   2. marketplace_products.delivery_mode — как товар доводится до клиента:
--      self-serve (запуск из кабинета) или assisted (запуск с менеджером).
--      Это не косметика: каталог уже продаёт роли, у которых нет клиентского
--      run-пути, и обещать «Запустить» там нельзя.
--   3. marketplace_orders.items_snapshot — снимок состава связки на момент
--      заказа. Правка состава после оплаты не должна менять то, что выдадут.
--   4. account_installed_agents.bundle_product_id — из какой связки пришёл
--      компонент. Нужен для чипа в «Моих агентах» и отзыва всей связки.
--
-- Связка не создаёт отдельную установку: runtime — это компоненты. Один
-- marketplace_orders/payment на связку, N установок на компоненты.
--
-- RLS: deny-all, как у остальных таблиц; доступ только service_role.
-- Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Режим поставки товара ─────────────────────────────────────────────────

alter table public.marketplace_products
  add column if not exists delivery_mode text not null default 'self-serve';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'marketplace_products_delivery_mode_check'
      and conrelid = 'public.marketplace_products'::regclass
  ) then
    alter table public.marketplace_products
      add constraint marketplace_products_delivery_mode_check
      check (delivery_mode in ('self-serve', 'assisted'));
  end if;
end $$;

comment on column public.marketplace_products.delivery_mode is
  'self-serve — клиент запускает из кабинета; assisted — запуск и приёмка с менеджером. Default self-serve для обратной совместимости, но перед публикацией товара режим нужно подтвердить.';

-- ── 2. Снимок состава заказа ─────────────────────────────────────────────────

alter table public.marketplace_orders
  add column if not exists items_snapshot jsonb;

comment on column public.marketplace_orders.items_snapshot is
  'Состав связки на момент заказа: [{productId, slug, tier}]. NULL — обычный агент. Нужен, чтобы правка состава не меняла уже оплаченную покупку.';

-- ── 3. Связь установки с купленной связкой ───────────────────────────────────

alter table public.account_installed_agents
  add column if not exists bundle_product_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'account_installed_agents_bundle_fk'
      and conrelid = 'public.account_installed_agents'::regclass
  ) then
    alter table public.account_installed_agents
      add constraint account_installed_agents_bundle_fk
      foreign key (bundle_product_id)
      references public.marketplace_products (id)
      on delete set null;
  end if;
end $$;

comment on column public.account_installed_agents.bundle_product_id is
  'Из какой связки пришёл компонент. NULL — куплен отдельно. Установка всё равно одна на product_id: связка не создаёт вторую строку.';

create index if not exists account_installed_agents_bundle_idx
  on public.account_installed_agents (account_id, bundle_product_id)
  where bundle_product_id is not null;

-- ── 4. Состав связки ─────────────────────────────────────────────────────────

create table if not exists public.marketplace_bundle_items (
  bundle_product_id uuid not null
    references public.marketplace_products (id) on delete cascade,
  component_product_id uuid not null
    references public.marketplace_products (id) on delete restrict,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint marketplace_bundle_items_pkey
    primary key (bundle_product_id, component_product_id),
  constraint marketplace_bundle_items_not_self
    check (bundle_product_id <> component_product_id)
);

comment on table public.marketplace_bundle_items is
  'Состав связки: bundle_product_id — единый SKU, component_product_id — агенты, доступ к которым выдаётся. Вложенные связки запрещены на уровне приложения и теста.';
comment on column public.marketplace_bundle_items.position is
  'Порядок компонентов в карточке и модалке.';

create index if not exists marketplace_bundle_items_component_idx
  on public.marketplace_bundle_items (component_product_id);

alter table public.marketplace_bundle_items enable row level security;

revoke all on public.marketplace_bundle_items from anon, authenticated;
grant all on public.marketplace_bundle_items to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('103', '103_marketplace_bundles')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select to_regclass('public.marketplace_bundle_items');
--   select column_name, data_type
--     from information_schema.columns
--    where table_schema = 'public'
--      and ((table_name = 'marketplace_products' and column_name = 'delivery_mode')
--        or (table_name = 'marketplace_orders' and column_name = 'items_snapshot')
--        or (table_name = 'account_installed_agents' and column_name = 'bundle_product_id'));
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'marketplace_bundle_items';
--   -- ожидаем только service_role
