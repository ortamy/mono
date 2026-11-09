-- ─────────────────────────────────────────────────────────────────────────────
-- 110: «Customer Insights Agent» — товар-анонс в статусе `draft`.
--
-- Зачем. Роль уже спроектирована (Pre-Flight от 2026-11-09), но рантайма нет:
-- нет графа сбора источников, адаптеров и списания кредитов за прогон. Продавать
-- её сейчас нельзя, а потерять между релизами — легко. Поэтому заводим карточку
-- в статусе `draft` и роль-заглушку:
--
--   • публичный каталог отдаёт только `live` (`lib/marketplace/catalog.ts`,
--     `filterCatalog`), поэтому клиент карточку не видит и вопросов не задаёт;
--   • админка читает каталог с `includeDraft` и видит товар;
--   • роль `customer-insights` лежит в `STUB_AGENT_SLUGS`: в `/admin/agents`
--     карточка показывает бейдж «В разработке», кнопка «Запустить» выключена,
--     а `POST /api/admin/agents/run` отвечает 409. Без этого списка карточка
--     позвала бы общий промпт совета директоров на выдуманный отчёт.
--
-- Категория роли — `internal`, а не `client`, намеренно: `category = 'client'`
-- означает «показывать в кабинете клиента», а неподключённый агент там только
-- вызывает вопросы. На запуске категория меняется на `client`, слаг уходит из
-- `STUB_AGENT_SLUGS`, статус товара — на `live`.
--
-- Идемпотентность: повторный прогон не дублирует ни роль, ни товар, ни тарифы.
-- Статус товара при этом НЕ перезаписывается: `live` — это решение человека,
-- и миграция не должна откатывать его назад в `draft`.
--
-- Почему миграция, а не только `data/marketplace.ts`: файловый сид работает
-- лишь при недоступной БД, а витрина на проде читает `marketplace_products`.
-- Карточка из одного файла существовала бы только локально.
--
-- Номер 110: 109 занят параллельной работой (`109_publish_bundles.sql`), а до неё
-- был `108_gate_logic.sql`; `applied_migrations.version` — первичный ключ, две
-- «109» сломали бы журнал. Миграции 105+ регистрируются сами (042 от них этого
-- уже не требует), поэтому в бэкфилл 042 файл не добавляется.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Роль-заглушка ─────────────────────────────────────────────────────────
--
-- `on-demand` — запуск кнопкой из карточки, не по расписанию. `idle` — статус
-- прогона, а не готовности продукта: «в разработке» живёт в `STUB_AGENT_SLUGS`,
-- чтобы один список блокировал кнопку, паспорт, граф и API одновременно.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category)
values (
  'customer-insights',
  'Customer Insights Agent',
  'Находит реальные боли клиентов на основе отзывов и обсуждений в сети: что люди уже пытаются решить, чем платят и чего им не хватает. Запуск откроется вместе с рантаймом.',
  'idle',
  'on-demand',
  'As needed',
  'worker',
  'internal'
)
on conflict (slug) do nothing;

-- Если строку создали вручную под отладку — приводим служебные поля к продукту.
-- Это не «перезапись решения человека»: category/priority/frequency заданы
-- продуктом, а не админом.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'customer-insights';

-- ── 2. Товар витрины ────────────────────────────────────────────────────────
--
-- `status = 'draft'` — единственное отличие от живой карточки. `agent_id`
-- связывает товар с ролью: каталог достаёт `agentSlug` join-ом, а заказы
-- отказываются продавать товар без рантайма.
--
-- `delivery_mode = 'self-serve'` — заявленное намерение продукта; пока роль в
-- `STUB_AGENT_SLUGS`, запуск всё равно закрыт и на сервере, и в UI.

insert into public.marketplace_products
  (slug, agent_id, kind, delivery_mode, category, status, featured, sort_order, icon, cover_url, copy, version)
select
  'customer-insights',
  agents.id,
  'agent',
  'self-serve',
  'analytics',
  'draft',
  false,
  110,
  'chart-column',
  null,
  $copy${
    "ru": {
      "name": "Агент-исследователь болей",
      "summary": "Находит реальные боли клиентов на основе отзывов и обсуждений в сети.",
      "description": "Собирает публичные высказывания людей — отзывы, обсуждения, вопросы — и превращает их в проверяемые инсайты: в чём именно боль, как её решают сейчас и сколько это стоит, кто платит и когда, какая фича закрывает разрыв. У каждого утверждения есть ссылка на источник, а оценка возможности считается формулой, а не «на глаз».",
      "features": [
        "Боли с доказательствами: цитата, ссылка, дата",
        "Как люди решают проблему сейчас и чем платят",
        "Приоритизация по частоте, интенсивности и цене обхода",
        "Идея фичи с границами MVP и критериями отказа"
      ]
    },
    "en": {
      "name": "Customer Insights Agent",
      "summary": "Finds real customer pains in reviews and public discussions across the web.",
      "description": "Collects public statements — reviews, discussions, questions — and turns them into verifiable insights: what the pain actually is, how people cope with it today and what that costs, who pays and when, and which feature closes the gap. Every claim links to its source, and the opportunity score is computed by a formula, not guessed.",
      "features": [
        "Pains with evidence: quote, link, date",
        "Current workarounds and what people already pay",
        "Prioritisation by frequency, intensity and cost of coping",
        "Feature idea with MVP scope and kill criteria"
      ]
    }
  }$copy$::jsonb,
  '0.1.0'
from public.agents
where agents.slug = 'customer-insights'
on conflict (slug) do update set
  -- coalesce, а не excluded: повторный прогон на базе без роли не должен отвязать
  -- уже связанный товар. Статус не трогаем — его выставляет человек.
  agent_id = coalesce(excluded.agent_id, marketplace_products.agent_id),
  kind = excluded.kind,
  delivery_mode = excluded.delivery_mode,
  category = excluded.category,
  featured = excluded.featured,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version,
  updated_at = now();

-- ── 3. Тарифы ───────────────────────────────────────────────────────────────
--
-- Цена Standard — $149 (решение владельца от 2026-11-09). Mindful — по общему
-- правилу этапа 3: Standard × 3.5 = $521.50, Super Smart — Custom / $0
-- (`lib/marketplace/pricing.ts`, миграция 091). Кредиты — та же арифметика, что
-- 088: max(3, round(149 / 20)) = 7, затем ×4 у Mindful и ×10 у Super Smart.
--
-- `features` пуст намеренно (соглашение 085/098): колонка одна на оба языка, и
-- на /en/marketplace она печатала бы русский текст. Фичи продукта живут в
-- `copy.ru.features` / `copy.en.features`.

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
join (
  values
    ('customer-insights', 'standard', 'Standard', 149.00,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":2400,"creditsPerMonth":7,"maxCreditsPerRun":8,"maxToolCallsPerRun":6}', 10),
    ('customer-insights', 'mindful', 'Mindful', 521.50,
      '{"runsPerMonth":10,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200,"creditsPerMonth":28,"maxCreditsPerRun":8,"maxToolCallsPerRun":8}', 20),
    ('customer-insights', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":30,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":70,"maxCreditsPerRun":8,"maxToolCallsPerRun":12}', 30)
) as seed (product_slug, tier, title, price_usd, limits, sort_order)
  on seed.product_slug = products.slug
on conflict (product_id, tier) do update set
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order,
  updated_at = now();

commit;

-- Самоапись в журнал (соглашение 042): после commit, потому что строка журнала —
-- это факт «файл применён» и она не должна откатываться вместе с DML.
insert into public.applied_migrations (version, name)
values ('110', '110_customer_insights_stub')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, category, priority, frequency, agent_type
--   from public.agents where slug = 'customer-insights';
--   -- category = 'internal', priority = 'on-demand'
--
--   select slug, category, status, delivery_mode, agent_id, version
--   from public.marketplace_products where slug = 'customer-insights';
--   -- status = 'draft', delivery_mode = 'self-serve', agent_id не null
--
--   select t.tier, t.price_usd, t.limits->>'creditsPerMonth' as credits
--   from public.marketplace_tiers t
--   join public.marketplace_products p on p.id = t.product_id
--   where p.slug = 'customer-insights' order by t.sort_order;
--   -- standard 149.00 / 7, mindful 521.50 / 28, super-smart 0.00 / 70
--
--   select count(*) from public.marketplace_products where slug = 'customer-insights';
--   -- ожидаем ровно 1 (повторный прогон миграции не дублирует)
