-- ─────────────────────────────────────────────────────────────────────────────
-- 083: первый товар витрины — AX-дизайнер и три тарифа.
--
-- Почему сид в миграции, а не только в data/marketplace.ts: на проде каталог
-- читается из public.marketplace_products. Файловый сид нужен для локальной
-- разработки и падений БД, но сам в базу не попадает.
--
-- Почему товар `draft`, а тарифы `is_active = false`, а price = 0:
--   • цены трёх тарифов ещё не утверждены владельцем — выдуманная цифра в
--     checkout хуже честного «пока недоступно»;
--   • публичная витрина показывает только status='live' и активные тарифы;
--   • включается одним UPDATE после утверждения цен (см. проверку внизу).
-- Это не «пустая карточка»: каталог, grant и тесты уже работают, а продажа
-- включается без деплоя.
--
-- Почему agent_id, а не slug: переименование роли не должно ломать товар.
-- AX-дизайнер создан миграцией 078; если строки нет (старая база), товар
-- создастся с agent_id = NULL и не будет исполняться до применения 078.
--
-- Идемпотентность: on conflict по slug и (product_id, tier).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, featured, sort_order, icon, copy, version)
select
  'ax-designer',
  agents.id,
  'agent',
  'audit',
  'draft',
  true,
  10,
  'scan-search',
  $copy${
    "ru": {
      "name": "AX-дизайнер",
      "summary": "Проектирует контракт системы для AI-агентов: намерения, действия, состояния и ошибки.",
      "description": "Проверяет, сможет ли внешний агент выполнить задачу на вашем сайте или в сервисе: находит действия, проверяет подписи полей и ошибок, собирает карту намерений и черновики машиночитаемых файлов. Ничего не публикует без одобрения человека.",
      "features": [
        "Карта намерений и действий",
        "Проверка DOM-семантики и ARIA",
        "Черновики JSON-LD, llms.txt и capability-манифеста",
        "Приёмка сценария end-to-end"
      ]
    },
    "en": {
      "name": "AX designer",
      "summary": "Designs a machine-readable system contract for AI agents: intents, actions, states and errors.",
      "description": "Checks whether an external agent can complete a task on your site or service: finds actions, verifies field and error semantics, builds an intent map and drafts machine-readable files. It never publishes without human approval.",
      "features": [
        "Intent and action map",
        "DOM semantics and ARIA checks",
        "JSON-LD, llms.txt and capability manifest drafts",
        "End-to-end acceptance scenario"
      ]
    }
  }$copy$::jsonb,
  '1.0.0'
from public.agents
where agents.slug = 'ax-designer'
on conflict (slug) do nothing;

-- Если агент ещё не создан (до 078), товар всё равно должен существовать:
-- иначе витрина молча потеряет флагманский продукт.
insert into public.marketplace_products
  (slug, agent_id, kind, category, status, featured, sort_order, icon, copy, version)
values (
  'ax-designer',
  null,
  'agent',
  'audit',
  'draft',
  true,
  10,
  'scan-search',
  $copy${
    "ru": {
      "name": "AX-дизайнер",
      "summary": "Проектирует контракт системы для AI-агентов: намерения, действия, состояния и ошибки.",
      "description": "Проверяет, сможет ли внешний агент выполнить задачу на вашем сайте или в сервисе.",
      "features": ["Карта намерений и действий", "Проверка DOM-семантики и ARIA"]
    },
    "en": {
      "name": "AX designer",
      "summary": "Designs a machine-readable system contract for AI agents.",
      "description": "Checks whether an external agent can complete a task on your site or service.",
      "features": ["Intent and action map", "DOM semantics and ARIA checks"]
    }
  }$copy$::jsonb,
  '1.0.0'
)
on conflict (slug) do nothing;

-- ── Тарифы ───────────────────────────────────────────────────────────────────
--
-- limits — единственный серверный источник квот. null в runsPerMonth означает
-- «безлимит»; safetyRunsPerDay остаётся внутренним предохранителем.

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  products.id,
  seed.tier,
  seed.title,
  0,
  'USD',
  30,
  seed.limits::jsonb,
  seed.features::jsonb,
  false,
  seed.sort_order
from public.marketplace_products products
cross join (
  values
    (
      'standard',
      'Standard',
      '{"runsPerMonth":5,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":1600}',
      '["5 аудитов в месяц","DOM-снимок и карта действий","Отчёт без машиночитаемых артефактов"]',
      10
    ),
    (
      'mindful',
      'Mindful',
      '{"runsPerMonth":null,"safetyRunsPerDay":100,"maxPagesPerRun":2,"artifacts":["llms_txt"],"modes":["contract","acceptance"],"maxOutputTokens":3200}',
      '["Безлимит аудитов","Черновик llms.txt","Правки семантики и приёмка"]',
      20
    ),
    (
      'super-smart',
      'Super Smart',
      '{"runsPerMonth":null,"safetyRunsPerDay":200,"maxPagesPerRun":3,"artifacts":["jsonld","llms_txt","capability_manifest"],"modes":["contract","acceptance","orchestration"],"maxOutputTokens":4800}',
      '["Всё из Mindful","JSON-LD и capability-манифест","Оркестрационный контракт и приоритет"]',
      30
    )
) as seed (tier, title, limits, features, sort_order)
where products.slug = 'ax-designer'
on conflict (product_id, tier) do nothing;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('083', '083_marketplace_seed_ax')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, status, agent_id from public.marketplace_products where slug = 'ax-designer';
--   select tier, price_usd, term_days, is_active from public.marketplace_tiers
--     join public.marketplace_products p on p.id = product_id
--     where p.slug = 'ax-designer' order by sort_order;
--
-- Включение продажи после утверждения цен (выполнять вручную, не этой миграцией):
--   update public.marketplace_tiers set price_usd = <цена>, is_active = true
--     where product_id = (select id from public.marketplace_products where slug = 'ax-designer');
--   update public.marketplace_products set status = 'live'
--     where slug = 'ax-designer';
