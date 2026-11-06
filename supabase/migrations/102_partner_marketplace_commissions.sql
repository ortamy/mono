-- 102: партнёрская программа маркетплейса — slug-продукт и окно подписки.
--
-- Что здесь и зачем:
--   1. `commissions.product` перестаёт быть закрытым списком трёх продуктов
--      (Client Flow / Agent OS / Custom Architecture). Программа продаёт весь
--      каталог AI-агентов, и продукт начисления — это slug карточки
--      (`aeo-auditor`, `support-quality`, …). Исторические значения остаются
--      валидными: на них висят прошлые выплаты и договорённости.
--   2. `referrals.commission_months` — окно комиссии подписки: партнёр получает
--      25% с первых 3 месяцев по каждому клиенту. Снимок пишется в момент
--      связки, чтобы смена политики не меняла условия уже приведённых клиентов.
--
-- Почему у `commission_months` НЕТ `default 3`:
--   у всех связок, созданных до этой миграции, условия были «20% пожизненно».
--   `add column ... default 3` записал бы 3 в старые строки и задним числом
--   обрезал уже обещанные выплаты. Поэтому колонка nullable: NULL — бессрочно,
--   а новые связки пишут окно из `PARTNER_POLICY` явно (см. `REFERRAL_COMMISSION_MONTHS`
--   в `lib/partners/offers.ts`). Начисление трактует NULL как «окно из текущей
--   политики» только для новых продуктов маркетплейса.
--
-- Выполнить один раз в Supabase SQL Editor. Скрипт идемпотентный.

-- ── 1. Продукт начисления: slug вместо закрытого списка ─────────────────────
--
-- Старый CHECK (064) запрещал всё, кроме трёх значение; новый агент не смог бы
-- записать начисление. Снимаем по точному имени (не по подстроке): снос чужих
-- ограничений по `like '%product%'` — это регресс, который уже ловили в 082.
alter table public.commissions
  drop constraint if exists commissions_product_check;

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
        or product ~ '^[a-z0-9][a-z0-9_-]{2,63}$'
      );
  end if;
end $$;

comment on column public.commissions.product is
  'Продукт начисления: slug агента маркетплейса или исторический client_flow/agent_os/custom_architecture; null — платёж без продукта.';

-- ── 2. Окно комиссии подписки ───────────────────────────────────────────────
alter table public.referrals
  add column if not exists commission_months integer;

comment on column public.referrals.commission_months is
  'Окно комиссии подписки в месяцах. NULL — бессрочно (связки до 102 и старые условия). Новые связки получают окно из PARTNER_POLICY (3).';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'referrals_commission_months_check'
      and conrelid = 'public.referrals'::regclass
  ) then
    alter table public.referrals
      add constraint referrals_commission_months_check
      check (
        commission_months is null
        or (commission_months >= 1 and commission_months <= 120)
      );
  end if;
end $$;

-- Окно считается запросом «сколько комиссий уже начислено по связке и
-- продукту». Без индекса это seq scan по всем начислениям партнёрки.
create index if not exists commissions_referral_product_idx
  on public.commissions (referral_id, product);

-- Проверка после применения:
--   select column_name, data_type, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name in ('referrals', 'commissions')
--     and column_name in ('commission_months', 'product')
--   order by table_name, ordinal_position;
--
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid in ('public.commissions'::regclass, 'public.referrals'::regclass)
--     and conname in ('commissions_product_check', 'referrals_commission_months_check');
--
--   -- связки, созданные до 102, должны остаться бессрочными (NULL):
--   select count(*) filter (where commission_months is null) as legacy,
--          count(*) filter (where commission_months = 3) as windowed
--   from public.referrals;

-- ── 3. Самозапись в журнал ──────────────────────────────────────────────────
-- Правило из 042: каждая миграция дописывает себя в `applied_migrations`, иначе
-- «Сторож миграций» объявит файл отсутствующим на проде сразу после деплоя.
insert into public.applied_migrations (version, name)
values ('102', '102_partner_marketplace_commissions')
on conflict (version) do nothing;
