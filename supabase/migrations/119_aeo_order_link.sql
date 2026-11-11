-- ─────────────────────────────────────────────────────────────────────────────
-- 119: разовый AEO-отчёт — сайт в заказе и владелец у отчёта.
--
-- Что и зачем:
--   1. `orders.site_url` — сайт, который клиент сканировал в виджете и оплатил.
--      Отдельная колонка, а не `orders.note`: `note` — UNIQUE-ключ
--      идемпотентности (106), и URL в нём склеил бы два разных заказа.
--   2. `aeo_reports.account_id` — владелец отчёта. Нужен клиентскому экрану
--      `/dashboard/aeo/[id]` и письму «отчёт готов».
--   3. `aeo_reports.order_id` — связка с покупкой. UNIQUE-индекс по непустому
--      order_id даёт «один заказ = один отчёт» на уровне БД; второй POST
--      получает 23505 и превращается в 403 на уровне API.
--   4. `aeo_reports.notified_at` — идемпотентность письма и наблюдаемость.
--   5. Глобальный уникальный индекс «один активный прогон на сайт» заменяется
--      двумя: админский (account_id IS NULL) и клиентский running. Иначе два
--      клиента с одним сайтом (или два заказа одного клиента) блокировали бы
--      друг друга.
--
-- Применять после 118. Файл идемпотентен: повторный запуск не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. orders.site_url ──────────────────────────────────────────────────────

alter table public.orders
  add column if not exists site_url text;

comment on column public.orders.site_url is
  'URL сайта, который клиент сканировал и оплатил (разовый AEO-отчёт). NULL — старый заказ или покупка без скана. Валидируется в API, note не трогаем.';

-- ── 2. aeo_reports: владелец, заказ, письмо ─────────────────────────────────

alter table public.aeo_reports
  add column if not exists account_id uuid references public.accounts (id) on delete set null,
  add column if not exists order_id uuid references public.orders (id) on delete set null,
  add column if not exists notified_at timestamptz;

comment on column public.aeo_reports.account_id is
  'Аккаунт-владелец отчёта. NULL — студийный прогон «с улицы»; клиентский экран такие строки не отдаёт.';
comment on column public.aeo_reports.order_id is
  'Заказ, который оплатил этот отчёт. NULL — студийный прогон. UNIQUE по непустому значению: один заказ = один отчёт.';
comment on column public.aeo_reports.notified_at is
  'Когда клиенту ушло письмо «отчёт готов». NULL — ещё не отправляли или отправка не удалась.';

-- Один заказ — максимум один отчёт. NULL-значения не конфликтуют, поэтому
-- студийные прогоны без заказа остаются без ограничения.
create unique index if not exists aeo_reports_order_uidx
  on public.aeo_reports (order_id)
  where order_id is not null;

-- Клиентский список/история и проверка владения по account_id.
create index if not exists aeo_reports_account_created_idx
  on public.aeo_reports (account_id, created_at desc);

-- ── 3. Замена глобального индекса активного прогона ─────────────────────────

-- Старый индекс был глобальным по site_origin: второй клиент с тем же сайтом
-- получал 409, а второй заказ на тот же сайт не мог создать pending-заявку.
drop index if exists public.aeo_reports_one_active_per_site_idx;

-- Студийные прогоны (account_id IS NULL) сохраняют прежнюю защиту: один
-- активный прогон на сайт.
create unique index if not exists aeo_reports_admin_active_site_idx
  on public.aeo_reports (site_origin)
  where account_id is null and status in ('pending', 'running');

-- Клиентские прогоны: один одновременный running на сайт у аккаунта.
-- Pending-заявки по разным заказам разрешены — повторная покупка того же сайта
-- должна создавать новый отчёт, а не 409.
create unique index if not exists aeo_reports_account_running_site_idx
  on public.aeo_reports (account_id, site_origin)
  where account_id is not null and status = 'running';

commit;

-- ── Самозапись в журнал (соглашение 042) ────────────────────────────────────

insert into public.applied_migrations (version, name)
values ('119', '119_aeo_order_link')
on conflict (version) do nothing;

-- Проверка после применения:
--   select column_name, data_type from information_schema.columns
--     where table_name = 'orders' and column_name = 'site_url';
--   select column_name, data_type from information_schema.columns
--     where table_name = 'aeo_reports' and column_name in ('account_id','order_id','notified_at');
--   select indexname, indexdef from pg_indexes
--     where tablename = 'aeo_reports' order by indexname;
--   -- ожидаем aeo_reports_order_uidx, aeo_reports_account_running_site_idx,
--   --          aeo_reports_admin_active_site_idx
--   select version, name from public.applied_migrations where version = '119';
