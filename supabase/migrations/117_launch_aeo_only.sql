-- ─────────────────────────────────────────────────────────────────────────────
-- 117: запуск только AEO-аудита (и AX-дизайнера).
--
-- Решение владельца после глобального аудита: продаём один AEO-аудит, остальные
-- товары скрываем в draft до починки. AX-дизайнер остаётся живым, потому что
-- его рантайм готов, а Standard теперь отдаёт JSON-LD и отчёт в кабинете.
--
-- Что делает миграция:
--   1. переводит в draft 11 товаров, которые нельзя продавать сейчас;
--   2. переводит AI Financial Analyst в draft до появления формы брифа;
--   3. переводит AEO-аудитор в assisted: self-serve Run заменяется заявкой,
--      прогон и PDF делает студия;
--   4. добавляет JSON-LD в Standard AX-дизайнера — единственный тариф с ценой.
--
-- Идемпотентность: повторный запуск ничего не ломает. Скрытые вручную товары
-- не воскрешаются: `status = 'live'` выставляется только AX и AEO.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Скрыть товары, которые не готовы к продаже ───────────────────────────
--
-- Список — результат аудита: у части ролей нет клиентской логики, у части
-- задача в БД описывает внутренний процесс студии, у связок нет собственного
-- runtime. `status = 'draft'` убирает товар из публичного каталога, но оставляет
-- его в админке.

update public.marketplace_products
set status = 'draft',
    updated_at = now()
where slug in (
  'cro-inspector',
  'legal-compliance',
  'support-quality',
  'hr-lead-hunter',
  'content-agent',
  'research-agent',
  'sales-outreach',
  'email-hunter',
  'outreach-agent',
  'bundle-ai-visibility',
  'bundle-sales-team'
);

-- AI Financial Analyst — отдельное решение: логика готова, но в кабинете нет
-- формы брифа (business/numbers), поэтому клиентский Run гарантированно 400.
update public.marketplace_products
set status = 'draft',
    updated_at = now()
where slug = 'ai-financial-analyst';

-- ── 2. AEO → assisted ────────────────────────────────────────────────────────
--
-- `delivery_mode` читает витрина («С менеджером») и кабинет. Прогон AEO — это
-- несколько сетевых запросов и PDF, который проверяет человек; self-serve
-- кнопка без отчёта в кабинете была бы ложью.

update public.marketplace_products
set delivery_mode = 'assisted',
    status = 'live',
    updated_at = now()
where slug = 'aeo-auditor';

-- AX-дизайнер остаётся живым; страховка от случайного draft.
update public.marketplace_products
set status = 'live',
    updated_at = now()
where slug = 'ax-designer'
  and status = 'draft';

-- ── 3. AX Standard: JSON-LD в пакет ─────────────────────────────────────────
--
-- `capabilities.ts` уже разрешает jsonld на Standard. Здесь синхронизируем
-- `limits.artifacts`: по нему считается резерв кредитов и печатается состав
-- тарифа. Без этой строки гейт отдал бы файл, а биллинг и витрина — нет.

update public.marketplace_tiers tiers
set limits = jsonb_set(
      coalesce(tiers.limits, '{}'::jsonb),
      '{artifacts}',
      '["jsonld"]'::jsonb,
      true
    ),
    updated_at = now()
where tiers.product_id = (
        select products.id
        from public.marketplace_products products
        where products.slug = 'ax-designer'
      )
  and tiers.tier = 'standard';

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('117', '117_launch_aeo_only')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select p.slug, p.kind, p.status, p.delivery_mode
--     from public.marketplace_products p
--    order by p.sort_order;
--   -- ожидаем live: ax-designer, aeo-auditor, os-base;
--   -- aeo-auditor.delivery_mode = 'assisted';
--   -- остальные — draft.
--
--   select t.limits
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'ax-designer' and t.tier = 'standard';
--   -- ожидаем artifacts: ["jsonld"].
