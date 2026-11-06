-- ─────────────────────────────────────────────────────────────────────────────
-- 107: Прайс. SKU Agent OS ($29/мес) + фиксация статусов каталога.
--
-- Что делает:
--   1. Расширяет marketplace_products.kind значением 'subscription' — ОС
--      продаётся тем же checkout, что и агенты, отдельной таблицы тарифов нет.
--   2. Заводит SKU 'os-base':
--        • $29 / 30 дней;
--        • 1000 кредитов в месяц;
--        • неограниченное число мест (seats = NULL в subscriptions);
--        • кабинет + все агенты каталога доступны для покупки.
--   3. Держит связки в draft до Шага 7 (решение 2026-11-07): /bundles не
--      должен отдавать 404/пустоту раньше времени.
--   4. Проверяет, что агенты уже засеяны миграциями 085/086 и остаются live.
--
-- Почему не сидим агентов здесь: их сид — 085 (10 агентов) и 104 (ещё 2
-- агента-компонента связок). Дублировать 35 КБ JSON в 107 значило бы завести
-- второй источник правды. 107 только гарантирует инварианты каталога.
--
-- Применять после 106. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. kind: добавляем subscription ─────────────────────────────────────────

alter table public.marketplace_products
  drop constraint if exists marketplace_products_kind_check;

alter table public.marketplace_products
  add constraint marketplace_products_kind_check
  check (kind in ('agent', 'bundle', 'service', 'subscription'));

-- ── 2. SKU Agent OS ─────────────────────────────────────────────────────────

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, delivery_mode, featured, sort_order, icon, copy, version)
values (
  'os-base',
  null,
  'subscription',
  'other',
  'live',
  'self-serve',
  true,
  0,
  'shield',
  $copy${
    "ru": {
      "name": "Agent OS",
      "summary": "Кабинет, из которого работают AI-агенты: 1000 кредитов в месяц и неограниченные места.",
      "description": "Базовая подписка Agent OS открывает личный кабинет: здесь покупаются агенты, запускаются прогоны и хранятся результаты. В подписку входят 1000 кредитов в месяц, неограниченное число мест и доступ ко всему каталогу агентов. Без подписки кабинет закрыт — это обязательная база продукта.",
      "features": [
        "Личный кабинет Agent OS",
        "1000 кредитов в месяц",
        "Неограниченные места",
        "Все агенты каталога — по одному"
      ]
    },
    "en": {
      "name": "Agent OS",
      "summary": "The dashboard where AI agents work: 1,000 credits per month and unlimited seats.",
      "description": "The Agent OS subscription opens your dashboard: buy agents, run them and keep the results in one place. It includes 1,000 credits per month, unlimited seats and access to the whole agent catalog. Without the subscription the dashboard is closed — it is the required base of the product.",
      "features": [
        "Agent OS dashboard",
        "1,000 credits per month",
        "Unlimited seats",
        "Every catalog agent, one by one"
      ]
    }
  }$copy$::jsonb,
  '1.0.0'
)
on conflict (slug) do update set
  kind = excluded.kind,
  category = excluded.category,
  status = excluded.status,
  delivery_mode = excluded.delivery_mode,
  featured = excluded.featured,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  updated_at = now();

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  p.id,
  'standard',
  'Standard',
  29.00,
  'USD',
  30,
  $limits${
    "runsPerMonth": 1000,
    "creditsPerMonth": 1000,
    "safetyRunsPerDay": 200,
    "maxPagesPerRun": 1,
    "artifacts": [],
    "modes": [],
    "maxOutputTokens": 2000
  }$limits$::jsonb,
  $features$[
    "Кабинет Agent OS",
    "1000 кредитов в месяц",
    "Неограниченные места",
    "Доступ ко всем агентам каталога"
  ]$features$::jsonb,
  true,
  10
from public.marketplace_products p
where p.slug = 'os-base'
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  currency = excluded.currency,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = true,
  updated_at = now();

comment on column public.marketplace_products.copy is
  'Локализованные тексты {ru,en}. Для os-base — карточка подписки на /pricing и в кабинете.';

-- 1000 кредитов — общий пул аккаунта, а не по одному на агента. Списание идёт
-- через существующий consume_credits с product_id = os-base: лимит берётся из
-- marketplace_tiers.limits.creditsPerMonth этой строки, факт — в usage_ledger.
-- Агентские тарифы остаются витриной возможностей; деньги за прогон списывает
-- пул ОС (Шаг 2).
comment on column public.marketplace_tiers.limits is
  'Квоты тарифа. Для os-base creditsPerMonth = 1000 — общий пул аккаунта.';

-- ── 3. Инварианты каталога ─────────────────────────────────────────────────

-- Агенты обязаны существовать и быть опубликованными: иначе витрина пуста,
-- а /agents/[slug] нечего собирать.
do $$
declare
  v_live_agents integer;
begin
  select count(*) into v_live_agents
    from public.marketplace_products
   where kind = 'agent' and status = 'live';

  if v_live_agents = 0 then
    raise exception
      '107: в каталоге нет live-агентов. Примените 085_marketplace_seed_agents и 086_marketplace_prices до 107.';
  end if;
end $$;

-- Связки — только draft до Шага 7. Не трогаем archived: снятый вручную товар
-- не должен воскреснуть.
update public.marketplace_products
   set status = 'draft',
       updated_at = now()
 where kind = 'bundle'
   and status = 'live';

-- ── 4. Проверка цены ОС ─────────────────────────────────────────────────────

do $$
declare
  v_price numeric(10, 2);
begin
  select t.price_usd into v_price
    from public.marketplace_tiers t
    join public.marketplace_products p on p.id = t.product_id
   where p.slug = 'os-base' and t.tier = 'standard' and t.is_active;

  if v_price is distinct from 29.00 then
    raise exception '107: цена os-base должна быть 29.00, получено %', v_price;
  end if;
end $$;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('107', '107_pricing')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select p.slug, p.kind, p.status, t.tier, t.price_usd, t.term_days, t.limits
--     from public.marketplace_products p
--     join public.marketplace_tiers t on t.product_id = p.id
--    where p.slug = 'os-base';
--   -- ожидаем: subscription | live | standard | 29.00 | 30 |
--   --          {"runsPerMonth":1000,"creditsPerMonth":1000,…}
--
--   select kind, status, count(*) from public.marketplace_products
--    group by kind, status order by kind, status;
--   -- ожидаем: agent | live | >0;  bundle | draft | 2;  subscription | live | 1
