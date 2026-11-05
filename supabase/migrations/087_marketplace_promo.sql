-- ─────────────────────────────────────────────────────────────────────────────
-- 087: промокод и скидка в заказе маркетплейса.
--
-- Зачем колонки, а не отдельная таблица: пока кампания одна (DENTAL50), нужен
-- только след «какой код применили и сколько дали». Полная таблица promo_codes
-- с лимитами и партнёрской атрибуцией — отдельная фаза; её absence не мешает
-- считать скидку (правила живут в lib/marketplace/promos.ts).
--
-- Колонки nullable/default: старые заказы проходят без изменений, а вставка
-- заказа без скидки не требует этих полей вовсе (см. orderToRow в orders.ts).
-- Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

alter table public.marketplace_orders
  add column if not exists promo_code text;

alter table public.marketplace_orders
  add column if not exists discount_usd numeric(10, 2) not null default 0;

alter table public.marketplace_orders
  drop constraint if exists marketplace_orders_discount_check;
alter table public.marketplace_orders
  add constraint marketplace_orders_discount_check
  check (discount_usd >= 0);

-- Поиск «сколько раз аккаунт применил код» — для лимита на аккаунт.
create index if not exists marketplace_orders_promo_idx
  on public.marketplace_orders (account_id, promo_code)
  where promo_code is not null;

comment on column public.marketplace_orders.promo_code is
  'Применённый промокод (нормализованный, верхний регистр). NULL — покупка без скидки.';
comment on column public.marketplace_orders.discount_usd is
  'Скидка в USD на момент заказа. Сумма к оплате лежит в amount_usd уже за вычетом.';

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('087', '087_marketplace_promo')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'marketplace_orders'
--     and column_name in ('promo_code', 'discount_usd');
--   -- ожидаем обе колонки
