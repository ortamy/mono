-- ─────────────────────────────────────────────────────────────────────────────
-- 118: три анонса вертикалей Legal, Support, Sales — карточки в каталоге,
-- которые пока нельзя купить.
--
-- Зачем. Рынок выбран, направления решено застолбить публично: покупатель
-- должен видеть, что каталог растёт, а мы — не терять карточки между
-- релизами. Но рантайма у ролей нет: ни промпта, ни графа, ни списания
-- кредитов. Поэтому товар `live` (публичный каталог отдаёт только `live`,
-- `lib/marketplace/catalog.ts`), а покупка закрыта отдельным списком:
--
--   • слаги лежат в `STUB_AGENT_SLUGS` (`lib/agents/types.ts`); витрина
--     показывает бейдж «В разработке» и выключенную кнопку «Купить»
--     (`isStub` в DTO, `copy.card.badgeStub` / `copy.detail.stubHint`);
--   • `POST /api/marketplace/orders` отвечает 409 `STUB_NOT_SELLABLE`, а
--     `resolveAgentPaymentSku` не выдаёт SKU — оплатить нельзя даже прямым
--     запросом;
--   • в `/admin/agents` карточки показывают бейдж «В разработке» и не
--     запускаются: роль есть, рантайма нет.
--
-- Статус `live`, а не `draft`, намеренно: `draft` означал бы «клиент не видит
-- карточку», а задача анонса — ровно обратная. Продаваемость в этом репозитории
-- отдельное свойство, и его держит `STUB_AGENT_SLUGS`, а не `status`.
--
-- Идемпотентность: повторный прогон не дублирует роли, товары и тарифы;
-- статус товара НЕ перезаписывается — его выставляет человек.
--
-- Номер 118: 117 занят параллельной работой (`117_launch_aeo_only.sql`),
-- `applied_migrations.version` — первичный ключ. Миграции 105+ регистрируются
-- сами, в бэкфилл 042 их добавлять нельзя (042 применяется раньше).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Роли-заглушки ────────────────────────────────────────────────────────
--
-- `on-demand`/`idle` — запуск кнопкой из карточки, не по расписанию. «В
-- разработке» живёт в `STUB_AGENT_SLUGS`: один список закрывает панель,
-- паспорт, граф и API одновременно.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category)
values
  (
    'legal-doc-analyzer',
    'Contract Legal Analyzer',
    'Анализ контрактов и проверка на соответствие GDPR/152-ФЗ: риски, правки и вопросы к контрагенту до подписания. Запуск откроется вместе с рантаймом.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'omnichannel-support',
    'Omnichannel Support',
    'Единый AI-агент поддержки для Telegram, WhatsApp и Email: единая база знаний, история диалога и передача человеку. Запуск откроется вместе с рантаймом.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'outbound-sales-hunter',
    'Outbound Sales Hunter',
    'Автономный поиск B2B-лидов, квалификация по ICP и генерация первых сообщений с одобрением человеком. Запуск откроется вместе с рантаймом.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Служебные поля заданы продуктом, а не админом: приводим их к контракту
-- заглушки, чтобы карточка в админке не разошлась с остальными анонсами.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug in ('legal-doc-analyzer', 'omnichannel-support', 'outbound-sales-hunter');

-- ── 2. Товары витрины ───────────────────────────────────────────────────────
--
-- `delivery_mode = 'self-serve'` — заявленное намерение продукта; пока роль в
-- `STUB_AGENT_SLUGS`, запуск всё равно закрыт и на сервере, и в UI.
-- `sort_order` 130/140/150 — после живой полки и анонсов 110/113.

insert into public.marketplace_products
  (slug, agent_id, kind, delivery_mode, category, status, featured, sort_order, icon, cover_url, copy, version)
select
  seed.slug,
  agents.id,
  'agent',
  'self-serve',
  seed.category,
  'live',
  false,
  seed.sort_order,
  seed.icon,
  null,
  seed.copy::jsonb,
  '0.1.0'
from (
  values
    (
      'legal-doc-analyzer',
      'legal',
      130,
      'scale',
      $copy${
        "ru": {
          "name": "Юрист по контрактам",
          "summary": "Анализ контрактов и проверка на соответствие GDPR/152-ФЗ. Найдет риски до подписания.",
          "description": "Читает договор целиком и показывает, что именно опасно подписывать: кабальные условия, размытые формулировки ответственности, штрафы и автопродление. Проверяет обработку персональных данных на соответствие GDPR и 152-ФЗ и готовит список правок с цитатой из пункта и объяснением последствий для бизнеса. Это ассистент юриста, а не юридическое заключение: финальное решение принимает человек.",
          "features": [
            "Разбор рисков по пунктам с цитатами из договора",
            "Проверка обработки персональных данных (GDPR, 152-ФЗ)",
            "Список правок и вопросов к контрагенту",
            "Сроки, штрафы и автопродление — отдельным списком"
          ]
        },
        "en": {
          "name": "Contract Legal Analyzer",
          "summary": "Contract review and GDPR / 152-FZ compliance checks. Finds risks before you sign.",
          "description": "Reads the whole contract and shows what is dangerous to sign: one-sided clauses, vague liability wording, penalties and auto-renewal. Checks personal-data processing against GDPR and 152-FZ and prepares a list of edits with the exact clause quoted and the business consequence explained. It is a legal assistant, not legal advice: a human makes the final call.",
          "features": [
            "Clause-by-clause risk review with quotes",
            "Personal-data checks (GDPR, 152-FZ)",
            "Edit list and questions for the counterparty",
            "Deadlines, penalties and auto-renewal in one list"
          ]
        }
      }$copy$
    ),
    (
      'omnichannel-support',
      'support',
      140,
      'life-buoy',
      $copy${
        "ru": {
          "name": "Омниканальная поддержка",
          "summary": "Единый AI-агент поддержки для Telegram, WhatsApp и Email. Снимет 70% нагрузки с первой линии.",
          "description": "Отвечает клиентам в Telegram, WhatsApp и на почте по одной базе знаний: не теряет историю при переходе между каналами, задаёт уточняющие вопросы и передаёт диалог человеку, когда тема выходит за рамки регламента. Типовые вопросы закрывает сам, а повторяющиеся ответы обновляет в базе знаний.",
          "features": [
            "Один агент на Telegram, WhatsApp и Email",
            "Единая база знаний и история диалога",
            "Передача человеку с контекстом и причиной",
            "Ответы по регламенту — без выдуманных фактов"
          ]
        },
        "en": {
          "name": "Omnichannel Support",
          "summary": "One AI support agent for Telegram, WhatsApp and Email. Takes 70% of the first-line load.",
          "description": "Answers customers in Telegram, WhatsApp and email from a single knowledge base: keeps the history across channels, asks clarifying questions and hands the dialog to a human when the topic is outside the playbook. Routine questions are closed by the agent, and repeated answers update the knowledge base.",
          "features": [
            "One agent for Telegram, WhatsApp and Email",
            "Single knowledge base and dialog history",
            "Human handoff with context and reason",
            "Playbook-bound answers, no invented facts"
          ]
        }
      }$copy$
    ),
    (
      'outbound-sales-hunter',
      'sales',
      150,
      'trending-up',
      $copy${
        "ru": {
          "name": "Охотник за B2B-лидами",
          "summary": "Автономный поиск B2B-лидов, квалификация по ICP и генерация первых сообщений.",
          "description": "Собирает компании и контакты из открытых источников и проверяет их по вашему ICP: отрасль, размер, география, сигналы роста. Для подходящих лидов готовит первое сообщение по вашему офферу и объясняет, почему компания попала в выборку. Ничего не отправляет без одобрения человека.",
          "features": [
            "Поиск лидов из открытых источников",
            "Квалификация по ICP с объяснением решения",
            "Первое сообщение под ваш оффер",
            "Черновики на одобрение — без автоотправки"
          ]
        },
        "en": {
          "name": "Outbound Sales Hunter",
          "summary": "Autonomous B2B lead sourcing, ICP qualification and first-message generation.",
          "description": "Collects companies and contacts from public sources and checks them against your ICP: industry, size, geography, growth signals. For every qualified lead it drafts a first message based on your offer and explains why the company fits. Nothing is sent without human approval.",
          "features": [
            "Lead sourcing from public sources",
            "ICP qualification with reasoning",
            "First message matched to your offer",
            "Drafts for approval — never auto-sent"
          ]
        }
      }$copy$
    )
) as seed (slug, category, sort_order, icon, copy)
join public.agents on agents.slug = seed.slug
on conflict (slug) do update set
  -- coalesce, а не excluded: повторный прогон не должен отвязывать уже
  -- связанную роль. Статус не трогаем — его выставляет человек.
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
-- Standard — утверждённые цены: $199 / $149 / $99. Mindful — по общему правилу
-- этапа 3 (Standard × 3.5): $696.50 / $521.50 / $346.50. Super Smart — Custom
-- / $0 (`lib/marketplace/pricing.ts`, миграция 091). Кредиты — арифметика 088:
-- max(3, round(price / 20)) = 10 / 7 / 5, затем ×4 у Mindful и ×10 у Super.
--
-- `features` пуст намеренно (соглашение 085/098): колонка одна на оба языка, и
-- на /en/agents она печатала бы русский текст. Фичи продукта живут в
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
    ('legal-doc-analyzer', 'standard', 'Standard', 199.00,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":2400,"creditsPerMonth":10,"maxCreditsPerRun":8,"maxToolCallsPerRun":6}', 10),
    ('legal-doc-analyzer', 'mindful', 'Mindful', 696.50,
      '{"runsPerMonth":10,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200,"creditsPerMonth":40,"maxCreditsPerRun":8,"maxToolCallsPerRun":8}', 20),
    ('legal-doc-analyzer', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":30,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":100,"maxCreditsPerRun":8,"maxToolCallsPerRun":12}', 30),
    ('omnichannel-support', 'standard', 'Standard', 149.00,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":2400,"creditsPerMonth":7,"maxCreditsPerRun":8,"maxToolCallsPerRun":6}', 10),
    ('omnichannel-support', 'mindful', 'Mindful', 521.50,
      '{"runsPerMonth":10,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200,"creditsPerMonth":28,"maxCreditsPerRun":8,"maxToolCallsPerRun":8}', 20),
    ('omnichannel-support', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":30,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":70,"maxCreditsPerRun":8,"maxToolCallsPerRun":12}', 30),
    ('outbound-sales-hunter', 'standard', 'Standard', 99.00,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":2400,"creditsPerMonth":5,"maxCreditsPerRun":8,"maxToolCallsPerRun":6}', 10),
    ('outbound-sales-hunter', 'mindful', 'Mindful', 346.50,
      '{"runsPerMonth":10,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200,"creditsPerMonth":20,"maxCreditsPerRun":8,"maxToolCallsPerRun":8}', 20),
    ('outbound-sales-hunter', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":30,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":50,"maxCreditsPerRun":8,"maxToolCallsPerRun":12}', 30)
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
values ('118', '118_marketplace_stub_agents')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, category, priority, agent_type from public.agents
--   where slug in ('legal-doc-analyzer','omnichannel-support','outbound-sales-hunter');
--   -- три строки, category = 'internal', priority = 'on-demand'
--
--   select slug, category, status, agent_id, sort_order from public.marketplace_products
--   where slug in ('legal-doc-analyzer','omnichannel-support','outbound-sales-hunter');
--   -- status = 'live', agent_id не null, sort_order 130/140/150
--
--   select p.slug, t.tier, t.price_usd, t.limits->>'creditsPerMonth' as credits
--   from public.marketplace_tiers t
--   join public.marketplace_products p on p.id = t.product_id
--   where p.slug in ('legal-doc-analyzer','omnichannel-support','outbound-sales-hunter')
--   order by p.slug, t.sort_order;
--   -- standard 199/10, 149/7, 99/5; mindful 696.50/40, 521.50/28, 346.50/20;
--   -- super-smart 0/100, 0/70, 0/50
--
--   select count(*) from public.applied_migrations where version = '118';
--   -- ожидаем 1
