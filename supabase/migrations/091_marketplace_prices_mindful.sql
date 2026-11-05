-- ─────────────────────────────────────────────────────────────────────────────
-- 091: цены Маркетплейса, этап 3 — Mindful = Standard × 3.5, Super — Custom.
--
-- Зачем отдельная миграция, а не правка 086: 086 применена и записана в журнал,
-- её UPDATE на проде не переиграется. Цены — это товарные данные, а не схема,
-- но меняются они тем же протоколом «миграция сначала, код потом».
--
-- Правило цен (единственное, без «на глаз»):
--   • Standard — не трогаем: утверждённые цены остаются как есть;
--   • Mindful  — price_usd = round(Standard.price_usd × 3.5, 2):
--                $49 → $171.50, $99 → $346.50, $149 → $521.50, $199 → $696.50;
--   • Super Smart — price_usd = 0, то есть Custom / Contact Sales. Ноль никогда
--     не доходит до счёта (`resolveAgentPaymentSku` отклоняет price <= 0), а
--     запуск из кабинета открывается только ручной выдачей админа.
--
-- Так как цена Mindful теперь положительная, `isUnpaidTier` в кабинете
-- перестаёт её блокировать; лимиты кредитов уже стоят миграцией 088.
--
-- Идемпотентность: UPDATE по (product_id, tier), повторный прогон даёт те же
-- числа; id товаров не меняются, ссылки install/orders не рвутся.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Mindful = Standard × 3.5 ─────────────────────────────────────────────
--
-- Считаем от Standard-строки того же товара. Если Standard-строки нет (битый
-- каталог), товар остаётся «по запросу»: выдумывать цену хуже, чем продать
-- через заявку.

update public.marketplace_tiers t
   set price_usd = round(s.price_usd * 3.5, 2),
       term_days = 30,
       is_active = true,
       updated_at = now()
  from public.marketplace_tiers s
 where t.tier = 'mindful'
   and s.tier = 'standard'
   and s.product_id = t.product_id
   and s.price_usd > 0;

-- ── 2. Super Smart = Custom / Contact Sales ─────────────────────────────────

update public.marketplace_tiers
   set price_usd = 0,
       term_days = 30,
       is_active = true,
       updated_at = now()
 where tier = 'super-smart';

-- ── 3. Standard остаётся продаваемым ────────────────────────────────────────
--
-- Только страховка: цену не меняем, но товар с ценой <= 0 продать нельзя,
-- поэтому строки без цены явно остаются «по запросу» (их не трогаем).

update public.marketplace_products
   set status = 'live',
       updated_at = now()
 where slug in (
   'ax-designer',
   'aeo-auditor',
   'support-quality',
   'cro-inspector',
   'legal-compliance',
   'hr-lead-hunter',
   'content-agent',
   'research-agent',
   'sales-outreach'
 );

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('091', '091_marketplace_prices_mindful')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select p.slug, t.tier, t.price_usd, t.term_days, t.is_active
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'ax-designer'
--    order by t.sort_order;
--   -- ожидаем: standard 99, mindful 346.50, super-smart 0
--
--   select p.slug, t.price_usd
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where t.tier = 'mindful'
--    order by p.sort_order;
--   -- ожидаем: 171.50 (49), 276.50 (79), 346.50 (99), 521.50 (149), 696.50 (199)
--
--   select count(*) from public.marketplace_tiers
--    where tier = 'mindful' and price_usd > 0;
--   -- ожидаем 9, если у всех девяти товаров есть Standard-строка
