-- ─────────────────────────────────────────────────────────────────────────────
-- 086: цены утверждены — Standard получает реальную цену, витрина продаёт.
--
-- Зачем отдельная миграция, а не правка 085: 085 уже применена и записана в
-- `applied_migrations`, поэтому её изменения на проде не переиграются. Цены —
-- это UPDATE поверх уже существующего каталога плюс один новый товар (Sales
-- Outreach), которого в 085 не было.
--
-- Что делает:
--   1. добавляет девятый товар `sales-outreach` (роль `sales-closer`) с тремя
--      тарифами — в утверждённом прайсе он есть, в каталоге его не было;
--   2. проставляет цену Standard у всех девяти товаров;
--   3. оставляет Mindful и Super Smart с ценой 0 — это «По запросу»/апгрейд;
--   4. страхует `status = 'live'`, чтобы заявка и checkout не упирались в draft.
--
-- Почему Mindful и Super Smart остаются с нулём: витрина печатает 0 как «По
-- запросу», а `resolveAgentPaymentSku` отклоняет `priceUsd <= 0` — то есть
-- выдуманная цифра в счёт не попадёт. Владелец утвердил только Standard.
--
-- Идемпотентность: upsert по slug и (product_id, tier), UPDATE по slug. Повторный
-- прогон ничего не дублирует и не двигает id, на которые ссылаются
-- `account_installed_agents` и `marketplace_orders`.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Девятый товар: Sales Outreach ─────────────────────────────────────────
--
-- `agent_id` — подзапрос, а не join: на базе без роли 035 товар всё равно должен
-- появиться карточкой (NULL = «карточка есть, исполнять нечего», см. 085).

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, featured, sort_order, icon, copy, version)
values (
  'sales-outreach',
  (select id from public.agents where slug = 'sales-closer'),
  'agent',
  'sales',
  'live',
  false,
  90,
  'trending-up',
  $copy${
    "ru": {
      "name": "Sales Outreach",
      "summary": "Разбирает входящие заявки по вашему ICP и готовит черновики первых сообщений и ответов.",
      "description": "Квалифицирует заявки по профилю клиента, отмечает анти-персоны и готовит черновик ответа на каждую: что уточнить, что предложить и какое следующее действие. Отправляет и решает человек — агент не ведёт переписку сам и не обещает сделок.",
      "features": [
        "Разбор заявок по ICP",
        "Черновики первых сообщений",
        "Отметка анти-персон",
        "Следующее действие по каждой заявке"
      ]
    },
    "en": {
      "name": "Sales Outreach",
      "summary": "Sorts inbound requests against your ICP and drafts the first messages and replies.",
      "description": "Qualifies requests against the client profile, flags anti-personas and drafts a reply for each one: what to clarify, what to offer and the next action. A human sends and decides — the agent never runs the conversation and does not promise deals.",
      "features": [
        "ICP-based qualification",
        "Draft first messages",
        "Anti-persona flags",
        "Next action per request"
      ]
    }
  }$copy$::jsonb,
  '1.0.0'
)
on conflict (slug) do update set
  agent_id = coalesce(excluded.agent_id, public.marketplace_products.agent_id),
  category = excluded.category,
  status = excluded.status,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version;

-- ── 2. Тарифы девятого товара ────────────────────────────────────────────────

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  products.id,
  seed.tier,
  seed.title,
  seed.price_usd,
  'USD',
  30,
  seed.limits::jsonb,
  '[]'::jsonb,
  true,
  seed.sort_order
from public.marketplace_products products
cross join (
  values
    (
      'standard',
      'Standard',
      149,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      10
    ),
    (
      'mindful',
      'Mindful',
      0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      20
    ),
    (
      'super-smart',
      'Super Smart',
      0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      30
    )
) as seed (tier, title, price_usd, limits, sort_order)
where products.slug = 'sales-outreach'
on conflict (product_id, tier) do update set
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

-- ── 3. Утверждённый прайс Standard ───────────────────────────────────────────
--
-- Одна строка на товар: цену меняют точечно, а не «всем по кругу», иначе
-- случайная правка прайса одного агента задела бы остальные.
-- Mindful и Super Smart не трогаем: у них остаётся 0 = «По запросу».
-- `term_days = 30` — обязательное условие checkout (`payments.ts:56-61`).

update public.marketplace_tiers tiers
   set price_usd = prices.price_usd,
       term_days = 30,
       is_active = true
  from (
    values
      ('ax-designer', 99),
      ('aeo-auditor', 49),
      ('support-quality', 99),
      ('cro-inspector', 149),
      ('legal-compliance', 199),
      ('hr-lead-hunter', 99),
      ('content-agent', 79),
      ('research-agent', 149),
      ('sales-outreach', 149)
  ) as prices (slug, price_usd)
  join public.marketplace_products products on products.slug = prices.slug
 where tiers.product_id = products.id
   and tiers.tier = 'standard';

-- ── 4. Страховка: все девять товаров продаются ───────────────────────────────
--
-- `status = 'draft'` пропускает карточку только в админку: витрина и заявка её
-- не увидят. Прайс утверждён — значит товар опубликован.

update public.marketplace_products
   set status = 'live'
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
values ('086', '086_marketplace_prices')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select p.slug, t.tier, t.price_usd, t.term_days, t.is_active
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where t.tier = 'standard'
--    order by p.sort_order;
--   -- ожидаем девять строк: 99, 49, 99, 149, 199, 99, 79, 149, 149;
--   -- term_days = 30 и is_active = true у всех.
--
--   select count(*) as priced
--     from public.marketplace_tiers where price_usd > 0;
--   -- ожидаем 9: по одной цене на товар (Mindful и Super Smart — «По запросу»).
--
--   select p.slug, p.status, p.agent_id
--     from public.marketplace_products p
--    order by p.sort_order;
--   -- ожидаем девять товаров, status = 'live' у всех;
--   -- agent_id = NULL только если роль (035/037/068/070/075/078) не применена.
--
--   select version, name from public.applied_migrations where version = '086';
