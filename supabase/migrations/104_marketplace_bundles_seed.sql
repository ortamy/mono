-- ─────────────────────────────────────────────────────────────────────────────
-- 104: Маркетплейс — черновой сид под связки и два новых агента.
--
-- Почему draft, а не live: Phase 2 остановлена на схеме. Продукты должны быть
-- готовы к запуску, но каталог не имеет права показать их раньше времени.
-- `marketplace_products.status = 'draft'` скрывает товар из публичного API
-- (lib/marketplace/catalog.ts фильтрует live), а `is_active = true` у тарифов
-- позволяет позже включить продажу одним UPDATE статуса.
--
-- Что создаём:
--   • email-hunter   — $99 Standard, assisted (нет клиентского run-пути);
--   • outreach-agent — $149 Standard, assisted;
--   • bundle-ai-visibility — AEO + CRO + AX, Standard $252.45 (−15% от $297);
--   • bundle-sales-team — Email Hunter + Outreach Agent + Sales Outreach,
--     Standard $337.45 (−15% от $397).
--
-- Связки собираются из существующих товаров, поэтому цены компонентов — из
-- marketplace_tiers (Standard), а не из copy. Стандартная цена связки считается
-- формулой round(0.85 × сумма Standard, 2); Mindful — ×3.5; Super — 0.
--
-- Идемпотентность: on conflict (slug)/(product_id,tier)/(bundle,component).
-- Повторный запуск обновляет тексты и цены, но не меняет id и не воскрешает
-- вручную снятый с продажи товар: status в UPDATE не входит.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Два новых агента ─────────────────────────────────────────────────────

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, delivery_mode, featured, sort_order, icon, copy, version)
select
  seed.slug,
  (select agents.id from public.agents where agents.slug = seed.agent_slug),
  'agent',
  seed.category,
  'draft',
  'assisted',
  false,
  seed.sort_order,
  seed.icon,
  seed.copy::jsonb,
  '1.0.0'
from (values
  (
    'email-hunter',
    'email-hunter',
    'sales',
    110,
    'inbox',
    $copy${
      "ru": {
        "name": "Email Hunter",
        "summary": "Находит публичные рабочие адреса на сайтах проспектов и отдаёт список для аутрича.",
        "description": "Проходит по сайтам проспектов, собирает публичные рабочие email, проверяет формат и делит адреса на ролевые и личные. Не придумывает адреса, не делает SMTP-проверку и ничего не отправляет.",
        "features": ["Сайты проспектов → email", "Проверка формата", "Ролевые и личные адреса", "Экспорт списка"]
      },
      "en": {
        "name": "Email Hunter",
        "summary": "Finds public work emails on prospect sites and returns a list for outreach.",
        "description": "Scans prospect sites, collects public work emails, validates the format and splits role vs personal addresses. It does not invent addresses, run SMTP checks or send anything.",
        "features": ["Prospect sites → emails", "Format validation", "Role and personal addresses", "List export"]
      }
    }$copy$
  ),
  (
    'outreach-agent',
    'outreach-hunter',
    'sales',
    111,
    'users',
    $copy${
      "ru": {
        "name": "Outreach Agent",
        "summary": "Готовит персональные первые сообщения по вашему офферу и списку проспектов.",
        "description": "Берёт список компаний и контактов, собирает контекст и пишет черновики первых сообщений. Отправляет человек: агент не ведёт переписку и не обещает сделок.",
        "features": ["Черновики по проспектам", "Персонализация по контексту", "Пакет для ручной отправки", "Без автоотправки"]
      },
      "en": {
        "name": "Outreach Agent",
        "summary": "Drafts personalised first messages from your offer and a prospect list.",
        "description": "Takes a list of companies and contacts, gathers context and writes first-message drafts. A human sends them: the agent does not run the conversation or promise deals.",
        "features": ["Drafts per prospect", "Context personalisation", "Manual-send package", "No auto-send"]
      }
    }$copy$
  )
) as seed(slug, agent_slug, category, sort_order, icon, copy)
on conflict (slug) do update set
  agent_id = excluded.agent_id,
  copy = excluded.copy,
  icon = excluded.icon,
  delivery_mode = excluded.delivery_mode,
  updated_at = now();

-- ── 2. Тарифы новых агентов ──────────────────────────────────────────────────

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  p.id,
  v.tier,
  v.title,
  v.price,
  'USD',
  30,
  v.limits::jsonb,
  '[]'::jsonb,
  true,
  v.sort_order
from (values
  ('email-hunter', 'standard', 'Standard', 99.00, '{"runsPerMonth":4,"creditsPerMonth":5,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 10),
  ('email-hunter', 'mindful', 'Mindful', 346.50, '{"runsPerMonth":10,"creditsPerMonth":20,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 20),
  ('email-hunter', 'super-smart', 'Super Smart', 0.00, '{"runsPerMonth":30,"creditsPerMonth":50,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 30),
  ('outreach-agent', 'standard', 'Standard', 149.00, '{"runsPerMonth":4,"creditsPerMonth":7,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 10),
  ('outreach-agent', 'mindful', 'Mindful', 521.50, '{"runsPerMonth":10,"creditsPerMonth":28,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 20),
  ('outreach-agent', 'super-smart', 'Super Smart', 0.00, '{"runsPerMonth":30,"creditsPerMonth":70,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 30)
) as v(slug, tier, title, price, limits, sort_order)
join public.marketplace_products p on p.slug = v.slug
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  is_active = true,
  updated_at = now();

-- ── 3. Две связки ───────────────────────────────────────────────────────────

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, delivery_mode, featured, sort_order, icon, copy, version)
select
  seed.slug,
  null,
  'bundle',
  'bundle',
  'draft',
  'assisted',
  false,
  seed.sort_order,
  'boxes',
  seed.copy::jsonb,
  '1.0.0'
from (values
  (
    'bundle-ai-visibility',
    120,
    $copy${
      "ru": {
        "name": "AI-видимость",
        "summary": "Аудит видимости у AI-краулеров, конверсия и контракт для агентов — три агента вместе.",
        "description": "AEO-аудитор проверяет, что сайт сообщает AI-краулерам; CRO-инспектор — где лендинг теряет заявки; AX-дизайнер — готов ли сайт к действиям внешних агентов. Три отчёта и приоритетный список правок, на 15% дешевле суммы.",
        "features": ["AEO + CRO + AX", "Три отчёта", "Приоритетные правки", "−15% от суммы"]
      },
      "en": {
        "name": "AI visibility",
        "summary": "AI-crawler visibility, conversion and agent contract — three agents together.",
        "description": "The AEO Auditor checks what the site tells AI crawlers, the CRO Inspector finds where the landing page loses leads, and the AX Designer checks whether the site is ready for external agents. Three reports and a priority fix list, 15% below the sum.",
        "features": ["AEO + CRO + AX", "Three reports", "Priority fixes", "−15% below the sum"]
      }
    }$copy$
  ),
  (
    'bundle-sales-team',
    121,
    $copy${
      "ru": {
        "name": "Отдел продаж под ключ",
        "summary": "Находит контакты, пишет первым и квалифицирует ответы — три агента вместе.",
        "description": "Email Hunter собирает публичные адреса, Outreach Agent пишет черновики первых сообщений, Sales Outreach квалифицирует ответы по ICP. Отправляет и решает человек; Agent OS подключается отдельно.",
        "features": ["Email Hunter + Outreach Agent + Sales Outreach", "Черновики, а не рассылка", "Квалификация по ICP", "−15% от суммы"]
      },
      "en": {
        "name": "Sales team",
        "summary": "Finds contacts, writes first messages and qualifies replies — three agents together.",
        "description": "Email Hunter collects public addresses, Outreach Agent drafts first messages, Sales Outreach qualifies replies against your ICP. A human sends and decides; Agent OS is connected separately.",
        "features": ["Email Hunter + Outreach Agent + Sales Outreach", "Drafts, not a blast", "ICP qualification", "−15% below the sum"]
      }
    }$copy$
  )
) as seed(slug, sort_order, copy)
on conflict (slug) do update set
  copy = excluded.copy,
  icon = excluded.icon,
  delivery_mode = excluded.delivery_mode,
  updated_at = now();

-- ── 4. Состав связок ────────────────────────────────────────────────────────

insert into public.marketplace_bundle_items
  (bundle_product_id, component_product_id, position)
select
  bundle.id,
  component.id,
  item.position
from (values
  ('bundle-ai-visibility', 'aeo-auditor', 1),
  ('bundle-ai-visibility', 'cro-inspector', 2),
  ('bundle-ai-visibility', 'ax-designer', 3),
  ('bundle-sales-team', 'email-hunter', 1),
  ('bundle-sales-team', 'outreach-agent', 2),
  ('bundle-sales-team', 'sales-outreach', 3)
) as item(bundle_slug, component_slug, position)
join public.marketplace_products bundle on bundle.slug = item.bundle_slug
join public.marketplace_products component on component.slug = item.component_slug
on conflict (bundle_product_id, component_product_id) do update set
  position = excluded.position;

-- ── 5. Тарифы связок: Standard = −15% от суммы Standard компонентов ─────────

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  bundle.id,
  'standard',
  'Standard',
  round(0.85 * sum(component_tier.price_usd), 2),
  'USD',
  30,
  bundle_limits.value::jsonb,
  '[]'::jsonb,
  true,
  10
from (values
  ('bundle-ai-visibility', '{"runsPerMonth":13,"creditsPerMonth":15,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}'),
  ('bundle-sales-team', '{"runsPerMonth":12,"creditsPerMonth":19,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}')
) as bundle_limits(slug, value)
join public.marketplace_products bundle on bundle.slug = bundle_limits.slug
join public.marketplace_bundle_items item on item.bundle_product_id = bundle.id
join public.marketplace_tiers component_tier
  on component_tier.product_id = item.component_product_id
 and component_tier.tier = 'standard'
group by bundle.id, bundle_limits.value
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  is_active = true,
  updated_at = now();

-- Mindful = Standard × 3.5; Super Smart = Custom (0). Лимиты для черновика
-- фиксированные; при запуске их пересчитают под фактический состав.
insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  bundle.id,
  v.tier,
  v.title,
  case when v.tier = 'mindful' then round(standard_tier.price_usd * 3.5, 2) else 0 end,
  'USD',
  30,
  v.limits::jsonb,
  '[]'::jsonb,
  true,
  v.sort_order
from (values
  ('bundle-ai-visibility', 'mindful', 'Mindful', '{"runsPerMonth":30,"creditsPerMonth":60,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 20),
  ('bundle-ai-visibility', 'super-smart', 'Super Smart', '{"runsPerMonth":90,"creditsPerMonth":150,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 30),
  ('bundle-sales-team', 'mindful', 'Mindful', '{"runsPerMonth":30,"creditsPerMonth":76,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 20),
  ('bundle-sales-team', 'super-smart', 'Super Smart', '{"runsPerMonth":90,"creditsPerMonth":190,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 30)
) as v(slug, tier, title, limits, sort_order)
join public.marketplace_products bundle on bundle.slug = v.slug
join public.marketplace_tiers standard_tier
  on standard_tier.product_id = bundle.id
 and standard_tier.tier = 'standard'
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  is_active = true,
  updated_at = now();

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('104', '104_marketplace_bundles_seed')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, kind, status, delivery_mode from public.marketplace_products
--    where slug in ('email-hunter','outreach-agent','bundle-ai-visibility','bundle-sales-team');
--   -- ожидаем 4 draft/assisted
--   select p.slug, t.tier, t.price_usd
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug in ('bundle-ai-visibility','bundle-sales-team')
--    order by p.slug, t.sort_order;
--   -- ожидаем 252.45 / 883.58 / 0 и 337.45 / 1181.08 / 0
--   select count(*) from public.marketplace_bundle_items;
--   -- ожидаем 6
--   select count(*) from public.marketplace_products where status = 'draft';
--   -- ожидаем 4 (при чистой базе без других черновиков)
