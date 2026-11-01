-- 064: партнёрское начисление знает продукт, валюту и платёж.
--
-- Что здесь и зачем:
--   1. `commissions.product` — какой продукт программы продан (Client Flow /
--      Agent OS / Custom Architecture). Ставка 20/15/10 выбирается по нему, а не
--      только по `referrals.commission_rate` (там исторически всегда 20).
--   2. `commissions.rate` — ставка, применённая к ЭТОМУ платежу. Снимок обязателен:
--      продукт и условия программы меняются, а уже начисленная сумма — нет.
--   3. `commissions.currency` / `source_amount` / `source_currency` — в чём
--      заплатил клиент и в чём начислено партнёру. Партнёру платят в USD, клиент
--      может заплатить в GEL: без разделения 99 ₾ превращались в «US$19.80».
--   4. `commissions.payment_id` — ссылка на `payments` и ключ идемпотентности.
--      Повторный вебхук или двойной клик в админке не должны начислить дважды,
--      поэтому unique-индекс, а не только проверка в приложении: гонка двух
--      одновременных запросов проверку обходит.
--
-- Совместимость: старые строки остаются валидными — новые колонки nullable
-- (`currency` с дефолтом USD), ставка и продукт у них «неизвестны», а
-- `referrals.commission_rate` по-прежнему работает как ставка по умолчанию для
-- платежей без продукта (виджет-тарифы, крипто-оплата).
--
-- Выполнить один раз в Supabase SQL Editor. Скрипт идемпотентный.

alter table public.commissions
  add column if not exists payment_id uuid,
  add column if not exists product text,
  add column if not exists rate numeric(5, 2),
  add column if not exists currency text not null default 'USD',
  add column if not exists source_amount numeric(10, 2),
  add column if not exists source_currency text;

-- Закрытый список продуктов: значение приходит из админского запроса, и опечатка
-- в нём не должна превращаться в начисление по чужой ставке. NULL разрешён —
-- это платёж без продукта (виджет-тариф).
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'commissions_product_check'
      and conrelid = 'public.commissions'::regclass
  ) then
    alter table public.commissions
      add constraint commissions_product_check
      check (
        product is null
        or product in ('client_flow', 'agent_os', 'custom_architecture')
      );
  end if;
end $$;

-- Ставка — проценты, а не доли: 20 означает 20%. Больше 100% начислять нечего.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'commissions_rate_check'
      and conrelid = 'public.commissions'::regclass
  ) then
    alter table public.commissions
      add constraint commissions_rate_check
      check (rate is null or (rate > 0 and rate <= 100));
  end if;
end $$;

-- Идемпотентность: один платёж — не больше одного начисления. Partial-индекс
-- (where payment_id is not null) оставляет старые строки без платежа валидными:
-- unique-ограничение на nullable-колонке их и так не тронет, но partial-индекс
-- явно описывает намерение и не требует nulls distinct.
create unique index if not exists commissions_payment_id_key
  on public.commissions (payment_id)
  where payment_id is not null;

-- Кабинет читает начисления партнёра по дате, админка — задолженность по
-- статусу; индекс по платежу нужен для проверки «уже начислено?» перед вставкой.
create index if not exists commissions_product_idx
  on public.commissions (product, created_at desc)
  where product is not null;

comment on column public.commissions.payment_id is
  'Платёж, из которого выросло начисление. Unique: повторный вебхук не платит дважды.';
comment on column public.commissions.product is
  'Продукт программы: client_flow | agent_os | custom_architecture | null (виджет-тариф).';
comment on column public.commissions.rate is
  'Ставка, применённая к этому платежу (20/15/10). Снимок: условия программы меняются.';
comment on column public.commissions.currency is
  'Валюта начисления. Всегда USD: партнёру платят в долларах.';
comment on column public.commissions.source_amount is
  'Сумма, которую заплатил клиент, в его валюте (до перевода в USD).';
comment on column public.commissions.source_currency is
  'Валюта платежа клиента: USD | GEL.';

-- Проверка после применения:
--   select column_name, data_type, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'commissions'
--   order by ordinal_position;
--
--   select indexname from pg_indexes
--   where schemaname = 'public' and tablename = 'commissions';
--
--   -- задолженность по продуктам (должна совпасть с админкой):
--   select product, count(*), sum(amount) filter (where status = 'unpaid') as owed
--   from public.commissions
--   group by product
--   order by owed desc nulls last;

-- ── 7. Самозапись в журнал ───────────────────────────────────────────────────
-- Правило из 042: последний блок каждой миграции дописывает себя в
-- `applied_migrations`, иначе «Сторож миграций» объявит файл отсутствующим на
-- проде сразу после деплоя.
insert into public.applied_migrations (version, name)
values ('064', '064_partner_commission_products')
on conflict (version) do nothing;
