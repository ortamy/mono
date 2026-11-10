-- ─────────────────────────────────────────────────────────────────────────────
-- 115: Бета-статус товаров витрины (ранний доступ).
--
-- Зачем. Агенты уже продаются, но часть логики ещё дорабатывается. Чтобы не
-- продавать «готовый продукт» там, где его нет, витрина честно маркирует такие
-- SKU: бейдж BETA в карточке и хедере детальной, дисклеймер в checkout. Это не
-- `status`: товар остаётся `live` и покупается, меняется только коммуникация.
--
-- Что здесь:
--   1. `marketplace_products.is_beta` — флаг на товаре, а не литерал в коде:
--      включить/выключить бету можно без деплоя (админка/psql).
--   2. Все `live`-агенты, кроме `aeo-auditor`, помечаются бетой. Agent OS —
--      подписка (`kind = 'subscription'`), связки и услуги тоже не агенты,
--      поэтому остаются `false`: база продукта не «ранний доступ».
--   3. Черновики (`draft`) остаются `false`: их не видно в каталоге, а при
--      публикации человек осознанно решает, бета это или нет.
--
-- Почему миграция, а не только `data/marketplace.ts`: файловый сид работает
-- лишь при недоступной БД, а витрина на проде читает `marketplace_products`.
-- Флаг из одного файла существовал бы только локально.
--
-- Применять после 114. Скрипт идемпотентный: повторный запуск не сбрасывает
-- ручные решения (он пересчитывает только `kind = 'agent'`).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

alter table public.marketplace_products
  add column if not exists is_beta boolean not null default false;

-- Частично применённая/старая колонка могла остаться nullable — доводим до
-- контракта «булево и не null», иначе UI получит `null` вместо `false`.
update public.marketplace_products
set is_beta = false
where is_beta is null;

alter table public.marketplace_products
  alter column is_beta set default false,
  alter column is_beta set not null;

comment on column public.marketplace_products.is_beta is
  'Ранний доступ: товар продаётся, но UI маркирует его BETA и предупреждает о недочётах.';

-- Все live-агенты, кроме AEO-аудитора, — бета. AEO прошёл приёмку, а Agent OS
-- (подписка), связки и услуги под это правило не попадают.
update public.marketplace_products
set is_beta = (kind = 'agent' and status = 'live' and slug <> 'aeo-auditor'),
    updated_at = now()
where kind = 'agent';

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка
-- журнала — факт «файл применён» и не должна откатываться вместе с DML.
insert into public.applied_migrations (version, name)
values ('115', '115_marketplace_beta')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, kind, status, is_beta
--   from public.marketplace_products
--   order by kind, slug;
--   -- live-агенты: is_beta = true, кроме aeo-auditor;
--   -- os-base и bundle-*: is_beta = false;
--   -- customer-insights / eval-agent: is_beta = false (draft).
--
--   select count(*) from public.marketplace_products where is_beta;
--   -- ожидаем число всех live-агентов минус aeo-auditor.
