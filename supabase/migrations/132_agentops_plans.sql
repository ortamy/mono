-- ─────────────────────────────────────────────────────────────────────────────
-- 132: AgentOps — тарифы (free / starter / growth / scale).
--
-- Зачем. Phase 0–2 дали телеметрию, но продавать её без плана нельзя: лимит
-- событий, число проектов и срок хранения должны быть данными, а не константой
-- в коде. Тарифы живут там же, где остальная витрина — `marketplace_products`
-- + `marketplace_tiers` (миграции 079/107): отдельной таблицы цен не заводим,
-- иначе появится вторая книга и расхождение с checkout.
--
-- Как это работает:
--   • один продукт = один план (`agentops-free`, `agentops-starter`, ...),
--     `kind='subscription'`, `delivery_mode='self-serve'`;
--   • единственный tier `standard`: цена, срок 30 дней и `limits` — источник
--     правды по квотам (eventsPerMonth, projects, retentionDays, seats,
--     statusPages, pdfExportsPerMonth);
--   • доступ выдаётся `entitlements(sku_id='agentops-*')` через общий
--     checkout/ручную выдачу. Нет entitlement — действует Free: консоль
--     открыта, но с лимитами free.
--
-- Идемпотентность: `on conflict (slug) do update` и
-- `on conflict (product_id, tier)`. Повторный прогон не создаёт дублей и не
-- перетирает историю заказов.
--
-- Применять после 131.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, delivery_mode, featured, sort_order, icon, copy, version)
values
  (
    'agentops-free',
    null,
    'subscription',
    'other',
    'live',
    'self-serve',
    false,
    40,
    'gauge',
    $copy${
      "ru": {
        "name": "AgentOps Free",
        "summary": "1 проект, 100 000 событий в месяц, хранение 7 дней.",
        "description": "Стартовый AgentOps: один проект, базовый дашборд и CSV. Хватает, чтобы увидеть, кто вызывает API и где он ломается.",
        "features": ["1 проект", "100 000 событий/мес", "Хранение 7 дней", "CSV-экспорт"]
      },
      "en": {
        "name": "AgentOps Free",
        "summary": "1 project, 100,000 events per month, 7-day retention.",
        "description": "Starter AgentOps: one project, the core dashboard and CSV. Enough to see who calls the API and where it breaks.",
        "features": ["1 project", "100k events/month", "7-day retention", "CSV export"]
      }
    }$copy$::jsonb,
    '1.0.0'
  ),
  (
    'agentops-starter',
    null,
    'subscription',
    'other',
    'live',
    'self-serve',
    true,
    41,
    'gauge',
    $copy${
      "ru": {
        "name": "AgentOps Starter",
        "summary": "2 проекта, 1 млн событий в месяц, хранение 30 дней.",
        "description": "Для первого API-провайдера: два проекта (prod/staging), топ агентов, паспорт агента и отчёты.",
        "features": ["2 проекта", "1 000 000 событий/мес", "Хранение 30 дней", "Паспорт агента", "PDF-отчёт"]
      },
      "en": {
        "name": "AgentOps Starter",
        "summary": "2 projects, 1M events per month, 30-day retention.",
        "description": "For a first API provider: two projects (prod/staging), top agents, agent passport and reports.",
        "features": ["2 projects", "1M events/month", "30-day retention", "Agent passport", "PDF report"]
      }
    }$copy$::jsonb,
    '1.0.0'
  ),
  (
    'agentops-growth',
    null,
    'subscription',
    'other',
    'live',
    'self-serve',
    false,
    42,
    'gauge',
    $copy${
      "ru": {
        "name": "AgentOps Growth",
        "summary": "5 проектов, 5 млн событий в месяц, хранение 90 дней.",
        "description": "Для продукта с несколькими API и команды: больше проектов, длинная история и публичный Status Page с брендом.",
        "features": ["5 проектов", "5 000 000 событий/мес", "Хранение 90 дней", "Status Page", "10 мест"]
      },
      "en": {
        "name": "AgentOps Growth",
        "summary": "5 projects, 5M events per month, 90-day retention.",
        "description": "For a product with several APIs and a team: more projects, longer history and a branded public Status Page.",
        "features": ["5 projects", "5M events/month", "90-day retention", "Status Page", "10 seats"]
      }
    }$copy$::jsonb,
    '1.0.0'
  ),
  (
    'agentops-scale',
    null,
    'subscription',
    'other',
    'live',
    'self-serve',
    false,
    43,
    'gauge',
    $copy${
      "ru": {
        "name": "AgentOps Scale",
        "summary": "20 проектов, 25 млн событий в месяц, хранение 365 дней.",
        "description": "Для платформы: много проектов, год истории, кастомный домен Status Page и приоритетная поддержка.",
        "features": ["20 проектов", "25 000 000 событий/мес", "Хранение 365 дней", "Кастомный домен", "50 мест"]
      },
      "en": {
        "name": "AgentOps Scale",
        "summary": "20 projects, 25M events per month, 365-day retention.",
        "description": "For a platform: many projects, a year of history, a custom Status Page domain and priority support.",
        "features": ["20 projects", "25M events/month", "365-day retention", "Custom domain", "50 seats"]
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
  t.title,
  t.price_usd,
  'USD',
  30,
  t.limits::jsonb,
  t.features::jsonb,
  true,
  10
from (
  values
    (
      'agentops-free',
      'Free',
      0.00,
      '{"eventsPerMonth":100000,"projects":1,"retentionDays":7,"seats":1,"statusPages":false,"pdfExportsPerMonth":0}',
      '["1 проект","100 000 событий/мес","Хранение 7 дней","CSV-экспорт"]'
    ),
    (
      'agentops-starter',
      'Starter',
      99.00,
      '{"eventsPerMonth":1000000,"projects":2,"retentionDays":30,"seats":3,"statusPages":true,"pdfExportsPerMonth":4}',
      '["2 проекта","1 000 000 событий/мес","Хранение 30 дней","Паспорт агента","PDF-отчёт"]'
    ),
    (
      'agentops-growth',
      'Growth',
      299.00,
      '{"eventsPerMonth":5000000,"projects":5,"retentionDays":90,"seats":10,"statusPages":true,"pdfExportsPerMonth":20}',
      '["5 проектов","5 000 000 событий/мес","Хранение 90 дней","Status Page","10 мест"]'
    ),
    (
      'agentops-scale',
      'Scale',
      999.00,
      '{"eventsPerMonth":25000000,"projects":20,"retentionDays":365,"seats":50,"statusPages":true,"pdfExportsPerMonth":-1}',
      '["20 проектов","25 000 000 событий/мес","Хранение 365 дней","Кастомный домен","50 мест"]'
    )
) as t(slug, title, price_usd, limits, features)
join public.marketplace_products p on p.slug = t.slug
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  currency = excluded.currency,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = true,
  updated_at = now();

comment on column public.marketplace_tiers.limits is
  'Квоты тарифа. Для agentops-*: eventsPerMonth, projects, retentionDays, seats, statusPages, pdfExportsPerMonth (-1 — без лимита).';

commit;

-- Самозапись в журнал (соглашение 042/105+).
insert into public.applied_migrations (version, name)
values ('132', '132_agentops_plans')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, kind, status from public.marketplace_products
--    where slug like 'agentops-%' order by slug;
--   -- ожидаем 4 строки: free, growth, scale, starter; kind = subscription
--
--   select p.slug, t.price_usd, t.limits
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug like 'agentops-%' order by t.price_usd;
--   -- 0 / 99 / 299 / 999, limits с eventsPerMonth и projects
--
--   select version, name from public.applied_migrations where version = '132';
--   -- 132 | 132_agentops_plans
--
--   -- Повторный прогон: без ошибок, дублей нет.
