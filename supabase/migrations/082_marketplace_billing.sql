-- ─────────────────────────────────────────────────────────────────────────────
-- 082: оплата агентов в общей книге выручки.
--
-- Правило проекта: выручка живёт в одной книге `payments`, а не в отдельной
-- таблице. Поэтому агентский платёж — это `plan = 'agent'` плюс ссылка на товар
-- и тариф. Отдельная книга сломала бы MRR-сверку и тест «деньги доходят до книги».
--
-- Что меняется:
--   • в CHECK-и `payments.plan` и `payment_intents.plan` добавляется `'agent'`;
--   • в обе таблицы добавляются nullable `product_id` и `tier`;
--   • CHECK запрещает смешивать: agent-платёж обязан иметь product_id и tier,
--     обычный тариф/аддон — не должен (старые строки с NULL проходят).
--
-- ВАЖНО: старые CHECK-и удаляются по ТОЧНОМУ имени, без цикла `like '%plan%'`
-- (как в 072). Тот цикл снёс бы любой CHECK, в определении которого встречается
-- «plan», включая будущий `payments_agent_fields_check`.
--
-- Самозапись в журнал — в конце. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Колонки товара ────────────────────────────────────────────────────────

alter table public.payments
  add column if not exists product_id uuid references public.marketplace_products (id) on delete set null;
alter table public.payments
  add column if not exists tier text;

alter table public.payment_intents
  add column if not exists product_id uuid references public.marketplace_products (id) on delete set null;
alter table public.payment_intents
  add column if not exists tier text;

-- ── 2. Планы: точные имена, без подстрок ─────────────────────────────────────

alter table public.payments drop constraint if exists payments_plan_check;
alter table public.payments
  add constraint payments_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart', 'agent'));

alter table public.payment_intents drop constraint if exists payment_intents_plan_check;
alter table public.payment_intents
  add constraint payment_intents_plan_check
  check (plan in ('start', 'growth', 'enterprise', 'mindful', 'super-smart', 'agent'));

-- ── 3. Связка plan ↔ product/tier ────────────────────────────────────────────

alter table public.payments drop constraint if exists payments_agent_fields_check;
alter table public.payments
  add constraint payments_agent_fields_check
  check (
    (plan = 'agent' and product_id is not null and tier is not null)
    or (plan <> 'agent' and product_id is null and tier is null)
  );

alter table public.payment_intents drop constraint if exists payment_intents_agent_fields_check;
alter table public.payment_intents
  add constraint payment_intents_agent_fields_check
  check (
    (plan = 'agent' and product_id is not null and tier is not null)
    or (plan <> 'agent' and product_id is null and tier is null)
  );

alter table public.payments drop constraint if exists payments_tier_check;
alter table public.payments
  add constraint payments_tier_check
  check (tier is null or tier in ('standard', 'mindful', 'super-smart'));

alter table public.payment_intents drop constraint if exists payment_intents_tier_check;
alter table public.payment_intents
  add constraint payment_intents_tier_check
  check (tier is null or tier in ('standard', 'mindful', 'super-smart'));

-- Drill-down «выручка по продукту» в админке.
create index if not exists payments_product_created_idx
  on public.payments (product_id, paid_at desc)
  where product_id is not null;
create index if not exists payment_intents_product_idx
  on public.payment_intents (product_id, created_at desc)
  where product_id is not null;

comment on column public.payments.plan is
  'Что оплачено: start|growth|enterprise — тариф; mindful|super-smart — аддон; agent — покупка агента (product_id + tier обязательны).';
comment on column public.payment_intents.plan is
  'SKU счёта: тариф, аддон или agent. Для agent product_id и tier обязательны.';

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('082', '082_marketplace_billing')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.payments'::regclass and contype = 'c';
--   -- ожидаем payments_plan_check с 'agent' и payments_agent_fields_check
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'payments'
--     and column_name in ('product_id','tier');
