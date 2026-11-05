-- ─────────────────────────────────────────────────────────────────────────────
-- 085: каталог витрины — восемь товаров вместо одного.
--
-- Зачем. Одна карточка не продаёт: клиенту не с чем сравнить, а featured-полка,
-- фильтр по категориям и тарифная лестница на одном товаре выглядят пусто.
-- Восемь — это те роли, которые уже есть в ростере и которые можно продать
-- сегодня: AX-дизайнер и семь клиентских ролей. Остальные роли ростера —
-- внутренние операции студии, на полку они не попадают: продавать кухню нельзя.
--
-- Почему price_usd = 0 у 23 из 24 тарифов, а status = 'live' и is_active = true:
--   • владелец утвердил одну цену — стандартный тариф AX-дизайнера, $99;
--   • 0 витрина печатает как «По запросу» (`tierHasPrice` в catalog-ui.ts), а в
--     checkout такая строка не попадает: `resolveAgentPaymentSku` отклоняет
--     `priceUsd <= 0` и `termDays < 1` (lib/marketplace/payments.ts:56-61);
--   • значит карточка живая и заявку собрать можно, но счёт не выставится по
--     выдуманной цифре;
--   • включение остальных цен — UPDATE в конце файла, без деплоя кода.
--
-- Почему agent_id — подзапрос, а не join с agents: на старой базе роли из
-- 029/037/068/070/075 могут отсутствовать, и `insert ... from agents join`
-- просто не вернул бы строки — товар молча исчез бы с витрины. Подзапрос даёт
-- agent_id = NULL: карточка существует, но товар не исполняется и не
-- оплачивается (`payments.ts:49-51`). Это видно в проверке внизу и лечится
-- применением миграции с ролью, а не правкой этого файла.
--
-- Почему EN-блок обязателен даже там, где название английское: `parseProductCopy`
-- падает на неполном блоке и подставляет `agents.name/description` роли для
-- обеих локалей (lib/marketplace/schema.ts:54-71), то есть английская витрина
-- показала бы русский текст.
--
-- Идемпотентность: `on conflict (slug)` для товаров и `(product_id, tier)` для
-- тарифов. Повторный запуск обновляет текст и лимиты, но не создаёт дубли и не
-- меняет id — на id ссылаются `account_installed_agents` и `marketplace_orders`.
--
-- Номер 085, а не 084: '084' уже занят файлом 084_artifact_publish_action.sql, а
-- `applied_migrations` — первичный ключ по version. Самозапись ниже добавляет
-- собственную строку '085'; бэкфилл в 042_migration_guardian.sql пополнен тем же
-- файлом, иначе tests/migration-checker.test.mts падает на «каждая миграция в
-- журнале».
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── Товары ───────────────────────────────────────────────────────────────────
--
-- `icon` — слаг lucide из карты `components/marketplace/product-icon.tsx`;
-- неизвестный слаг не ломает вёрстку, но рисует иконку категории.
-- `agent_slug` здесь — только ключ для подзапроса, в таблицу он не пишется.

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, featured, sort_order, icon, copy, version)
select
  seed.slug,
  (select agents.id from public.agents where agents.slug = seed.agent_slug),
  'agent',
  seed.category,
  'live',
  seed.featured,
  seed.sort_order,
  seed.icon,
  seed.copy::jsonb,
  '1.0.0'
from (
  values
    (
      'ax-designer',
      'ax-designer',
      'audit',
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
          "name": "AX Designer",
          "summary": "Designs a machine-readable system contract for AI agents: intents, actions, states and errors.",
          "description": "Checks whether an external agent can complete a task on your site or service: finds actions, verifies field and error semantics, builds an intent map and drafts machine-readable files. It never publishes without human approval.",
          "features": [
            "Intent and action map",
            "DOM semantics and ARIA checks",
            "JSON-LD, llms.txt and capability manifest drafts",
            "End-to-end acceptance scenario"
          ]
        }
      }$copy$
    ),
    (
      'aeo-auditor',
      'client-aeo-auditor',
      'marketing',
      true,
      20,
      'aeo-site',
      $copy${
        "ru": {
          "name": "AEO-аудитор",
          "summary": "Проверяет, что сайт говорит AI-краулерам: структурированные данные, llms.txt, robots, sitemap и FAQ.",
          "description": "Разбирает техническую базу для ответов AI-систем: JSON-LD и микроразметку, наличие llms.txt, правила robots.txt для AI-краулеров, sitemap и FAQ. Показывает пробелы и три приоритетные правки с обоснованием. Не обещает цитирований и позиций в ChatGPT, Perplexity или Gemini: результат — исправленный сайт, а не место в ответе.",
          "features": [
            "Проверка JSON-LD и микроразметки",
            "llms.txt, robots.txt для AI-краулеров, sitemap",
            "Аудит FAQ и сущностей бренда",
            "Три приоритетные правки с обоснованием"
          ]
        },
        "en": {
          "name": "AEO Auditor",
          "summary": "Checks what your site tells AI crawlers: structured data, llms.txt, robots, sitemap and FAQ.",
          "description": "Reviews the technical groundwork for AI answers: JSON-LD and microdata, llms.txt, robots.txt rules for AI crawlers, sitemap and FAQ. Lists the gaps and three priority fixes with reasoning. It does not promise citations or rankings in ChatGPT, Perplexity or Gemini: the deliverable is a fixed site, not a place in the answer.",
          "features": [
            "JSON-LD and microdata review",
            "llms.txt, robots.txt for AI crawlers, sitemap",
            "FAQ and brand entity audit",
            "Three priority fixes with reasoning"
          ]
        }
      }$copy$
    ),
    (
      'cro-inspector',
      'cro-optimizer',
      'marketing',
      false,
      30,
      'chart-column',
      $copy${
        "ru": {
          "name": "CRO-инспектор",
          "summary": "Показывает, где лендинг теряет заявки: оффер, CTA, доверие и визуальный шум.",
          "description": "Смотрит первый экран и путь до заявки: понятен ли оффер, виден ли CTA, хватает ли сигналов доверия, не мешает ли визуальный шум. Возвращает список находок с приоритетом — что править первым и почему. Гипотеза не превращается в A/B-тест без вашего решения и трафика.",
          "features": [
            "Разбор оффера и первого экрана",
            "CTA и путь до заявки",
            "Сигналы доверия и возражения",
            "Приоритетный список правок"
          ]
        },
        "en": {
          "name": "CRO Inspector",
          "summary": "Shows where a landing page loses leads: offer, CTA, trust and visual noise.",
          "description": "Reviews the first screen and the path to a lead: whether the offer is clear, the CTA is visible, trust signals are enough and visual noise gets in the way. Returns a ranked list of findings — what to fix first and why. A hypothesis does not become an A/B test without your decision and traffic.",
          "features": [
            "Offer and first-screen review",
            "CTA and the path to a lead",
            "Trust signals and objections",
            "Ranked fix list"
          ]
        }
      }$copy$
    ),
    (
      'legal-compliance',
      'legal-compliance',
      'ops',
      false,
      40,
      'shield',
      $copy${
        "ru": {
          "name": "Legal & Compliance",
          "summary": "Разбор GDPR, EU AI Act и 152-ФЗ плюс черновики Privacy Policy и DPA.",
          "description": "Проверяет сайт и продукт под требования GDPR, EU AI Act и 152-ФЗ: какие данные собираются, на каком основании, что написано в политике и чего не хватает в договоре с обработчиком. Собирает черновики Privacy Policy и DPA. Это не юридическая консультация: черновик проверяет юрист, решение и подпись остаются за человеком.",
          "features": [
            "Карта обработки персональных данных",
            "Пробелы в политике по GDPR и 152-ФЗ",
            "Риски по EU AI Act для AI-функций",
            "Черновики Privacy Policy и DPA"
          ]
        },
        "en": {
          "name": "Legal & Compliance",
          "summary": "A GDPR, EU AI Act and 152-FZ review plus drafts of a Privacy Policy and a DPA.",
          "description": "Reviews the site and the product against GDPR, EU AI Act and 152-FZ: what data is collected, on which basis, what the policy says and what the processor agreement is missing. Produces drafts of a Privacy Policy and a DPA. This is not legal advice: a lawyer reviews the draft, and the decision and signature stay with a human.",
          "features": [
            "Personal data processing map",
            "Policy gaps under GDPR and 152-FZ",
            "EU AI Act risks for AI features",
            "Privacy Policy and DPA drafts"
          ]
        }
      }$copy$
    ),
    (
      'support-quality',
      'support-concierge',
      'support',
      true,
      50,
      'life-buoy',
      $copy${
        "ru": {
          "name": "Support Quality",
          "summary": "Аудит ответов поддержки по вашей базе знаний: где ответ врёт и где теряет клиента.",
          "description": "Сверяет ответы поддержки с вашей базой знаний: где ответ расходится с фактами, где клиент уходит без решения, что дописать в базе. Нужны ваши собственные диалоги, поэтому это надстройка к AI-консьержу, а не отдельный вход: без данных клиента аудит не запускается.",
          "features": [
            "Сверка ответов с базой знаний",
            "Случаи, где клиент ушёл без решения",
            "Пробелы и противоречия в базе знаний",
            "Работает на диалогах вашего консьержа"
          ]
        },
        "en": {
          "name": "Support Quality",
          "summary": "Audits support answers against your knowledge base: where an answer is wrong and where it loses the client.",
          "description": "Compares support answers with your knowledge base: where an answer contradicts the facts, where the client leaves without a resolution, what to add to the base. It needs your own dialogues, so it is an add-on to the AI concierge rather than a standalone entry: without client data the audit does not run.",
          "features": [
            "Answers checked against the knowledge base",
            "Cases where the client left unresolved",
            "Gaps and contradictions in the base",
            "Runs on your concierge conversations"
          ]
        }
      }$copy$
    ),
    (
      'hr-lead-hunter',
      'client-hr-hunter',
      'hr',
      false,
      60,
      'users',
      $copy${
        "ru": {
          "name": "HR Lead Hunter",
          "summary": "Находит компании-цели и первые сообщения для HR-аутрича.",
          "description": "Собирает список компаний под ваш профиль найма: название, город, отрасль, почему подходит и контактный канал. На каждую цель — черновик первого сообщения до 90 слов. Ничего не отправляется автоматически: правки и отправку делаете вы.",
          "features": [
            "Список компаний-целей по профилю найма",
            "Обоснование по каждой цели",
            "Контактный канал",
            "Черновик первого сообщения до 90 слов"
          ]
        },
        "en": {
          "name": "HR Lead Hunter",
          "summary": "Finds target companies and first messages for HR outreach.",
          "description": "Builds a list of companies for your hiring profile: name, city, industry, why it fits and a contact channel. For every target — a first-message draft of up to 90 words. Nothing is sent automatically: you make the edits and press send.",
          "features": [
            "Target company list for your hiring profile",
            "A reason for every target",
            "Contact channel",
            "First-message draft up to 90 words"
          ]
        }
      }$copy$
    ),
    (
      'content-agent',
      'linkedin-scribe',
      'marketing',
      false,
      70,
      'megaphone',
      $copy${
        "ru": {
          "name": "Контент-агент",
          "summary": "Контент-план, посты под три сегмента и черновики кейсов из вашей базы знаний.",
          "description": "Собирает контент-план и посты под три сегмента: малый бизнес, средний и крупный. Кейсы пишет только по фактам из вашей базы знаний — цифры не выдумываются, недостающие данные помечены вопросом к вам. Черновики уходят на вычитку человеку, публикации от агента нет.",
          "features": [
            "Контент-план на месяц",
            "Посты под три сегмента",
            "Черновики кейсов по фактам базы знаний",
            "Места без данных помечены вопросом"
          ]
        },
        "en": {
          "name": "Content Agent",
          "summary": "A content plan, posts for three segments and case-study drafts from your knowledge base.",
          "description": "Builds a content plan and posts for three segments: small, mid-size and enterprise. Case studies are written only from facts in your knowledge base — no invented numbers, and every missing data point is flagged as a question to you. Drafts go to a human editor; the agent does not publish.",
          "features": [
            "A one-month content plan",
            "Posts for three segments",
            "Case drafts from knowledge-base facts",
            "Missing data flagged as questions"
          ]
        }
      }$copy$
    ),
    (
      'research-agent',
      'competitor-scout',
      'analytics',
      false,
      80,
      'globe',
      $copy${
        "ru": {
          "name": "Research-агент",
          "summary": "Карта конкурентов: цены, позиционирование и пробелы в оффере.",
          "description": "Собирает карту конкурентов: кто на рынке, по каким ценам продаёт, как позиционируется и какие места в оффере не заняты. Пока это услуга студии по заявке: вы оставляете запрос, прогон делаем мы и отдаём разбор. Запуска «из кабинета» у товара ещё нет.",
          "features": [
            "Список конкурентов и их цены",
            "Сравнение позиционирования",
            "Незанятые места в оффере",
            "Поставка как услуга по заявке"
          ]
        },
        "en": {
          "name": "Research Agent",
          "summary": "A competitor landscape: pricing, positioning and gaps in the offer.",
          "description": "Builds a competitor landscape: who is on the market, at what prices, how they position and which parts of the offer are unclaimed. For now it is delivered as a studio service on request: you leave a request, we run the research and return the analysis. There is no self-serve run in the account yet.",
          "features": [
            "Competitor list with pricing",
            "Positioning comparison",
            "Unclaimed space in the offer",
            "Delivered as a service on request"
          ]
        }
      }$copy$
    )
) as seed (slug, agent_slug, category, featured, sort_order, icon, copy)
on conflict (slug) do update set
  -- coalesce, а не excluded напрямую: отсутствующая роль не должна отвязать уже
  -- работающий товар от agent_id, иначе повторный прогон на старой базе сломал
  -- бы исполнение. NULL остаётся NULL только там, где роли не было никогда.
  agent_id = coalesce(excluded.agent_id, marketplace_products.agent_id),
  category = excluded.category,
  status = excluded.status,
  featured = excluded.featured,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version;

-- ── Тарифы ───────────────────────────────────────────────────────────────────
--
-- Три тарифа у каждого товара — лестница сравнения, а не «одна цена и две
-- пустые колонки». `sort_order` 10/20/30 задаёт порядок в модалке.
--
-- `limits` — единственный серверный источник квот: `null` в runsPerMonth
-- означает безлимит, `safetyRunsPerDay` остаётся внутренним предохранителем,
-- `maxPagesPerRun` не может быть 0 — иначе гейт заблокирует запуск до оплаты
-- токенов. `artifacts` заполнен только у AX-дизайнера: публикация файлов есть
-- только у него (084_artifact_publish_action.sql).
--
-- `id` тарифов не задаётся: у AX-дизайнера identity держится не на uuid, а на
-- `(product_id, tier)` — на них и разрешается конфликт, поэтому существующие
-- строки 083 сохраняют свой id вместе с установками и заказами.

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
  seed.features::jsonb,
  true,
  seed.sort_order
from public.marketplace_products products
join (
  values
    ('ax-designer', 'standard', 'Standard', 99,
      '{"runsPerMonth":5,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":["contract"],"maxOutputTokens":1600}',
      '["5 аудитов в месяц","DOM-снимок и карта действий","Отчёт без машиночитаемых артефактов"]', 10),
    ('ax-designer', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":100,"maxPagesPerRun":2,"artifacts":["llms_txt"],"modes":["contract","acceptance"],"maxOutputTokens":3200}',
      '["Безлимит аудитов","Черновик llms.txt","Правки семантики и приёмка"]', 20),
    ('ax-designer', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":200,"maxPagesPerRun":3,"artifacts":["jsonld","llms_txt","capability_manifest"],"modes":["contract","acceptance","orchestration"],"maxOutputTokens":4800}',
      '["Всё из Mindful","JSON-LD и capability-манифест","Оркестрационный контракт и приоритет"]', 30),
    ('aeo-auditor', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 аудита в месяц","Один сайт в прогоне","Отчёт по structured data и robots"]', 10),
    ('aeo-auditor', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит аудитов","Два сайта в прогоне","Повторная проверка после правок"]', 20),
    ('aeo-auditor', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три сайта в прогоне","Разбор вместе с контент-планом"]', 30),
    ('cro-inspector', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 разбора в месяц","Одна страница в прогоне","Отчёт по офферу и CTA"]', 10),
    ('cro-inspector', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит разборов","Две страницы в прогоне","Повторная проверка после правок"]', 20),
    ('cro-inspector', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три страницы в прогоне","Сверка с AEO-аудитом"]', 30),
    ('legal-compliance', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 проверки в месяц","Один документ в прогоне","Разбор по GDPR, EU AI Act и 152-ФЗ"]', 10),
    ('legal-compliance', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит проверок","Два документа в прогоне","Черновик Privacy Policy"]', 20),
    ('legal-compliance', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три документа в прогоне","Черновики Privacy Policy и DPA"]', 30),
    ('support-quality', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 разбора в месяц","Один набор диалогов в прогоне","Сверка ответов с базой знаний"]', 10),
    ('support-quality', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит разборов","Два набора диалогов в прогоне","Повторный разбор после правок базы"]', 20),
    ('support-quality', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три набора диалогов в прогоне","Приоритет правок базы знаний"]', 30),
    ('hr-lead-hunter', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 поиска в месяц","Один профиль найма в прогоне","Список целей с обоснованием"]', 10),
    ('hr-lead-hunter', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит поисков","Два профиля в прогоне","Черновики первых сообщений"]', 20),
    ('hr-lead-hunter', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три профиля в прогоне","Повторный подбор после правок профиля"]', 30),
    ('content-agent', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 прогона в месяц","Один сегмент в прогоне","Контент-план без текстов"]', 10),
    ('content-agent', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит прогонов","Два сегмента в прогоне","Посты и черновики кейсов"]', 20),
    ('content-agent', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три сегмента в прогоне","Сквозной план под три сегмента"]', 30),
    ('research-agent', 'standard', 'Standard', 0,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}',
      '["4 исследования в месяц","Один рынок в прогоне","Список конкурентов с ценами"]', 10),
    ('research-agent', 'mindful', 'Mindful', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}',
      '["Безлимит исследований","Два рынка в прогоне","Разбор позиционирования"]', 20),
    ('research-agent', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}',
      '["Всё из Mindful","Три рынка в прогоне","Пробелы в оффере и приоритет"]', 30)
) as seed (product_slug, tier, title, price_usd, limits, features, sort_order)
  on seed.product_slug = products.slug
on conflict (product_id, tier) do update set
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

-- ── Тарифные фичи выключены до локализации ───────────────────────────────────
--
-- `marketplace_tiers.features` — один `string[]`, без пары языков. Всё, что в нём
-- лежит, печатается на обеих витринах как есть: на /en/marketplace это был бы
-- русский текст в карточке тарифа. Поэтому сид кладёт фичи только в
-- локализованный `copy` продукта (`copy.ru.features` / `copy.en.features`), а у
-- тарифа остаются цена, срок и лимиты — они и различают уровни.
--
-- Возвращать фичи в тариф нужно вместе с локализованной колонкой (или jsonb
-- `{ru,en}` + правило разбора в `parseFeatures`), а не раньше: иначе английская
-- витрина снова начнёт показывать русский текст. Строка ниже нужна, чтобы
-- повторный прогон на базе, где фичи уже лежат, привёл её к тому же состоянию.
update public.marketplace_tiers
   set features = '[]'::jsonb
 where jsonb_typeof(features) = 'array'
   and jsonb_array_length(features) > 0;

commit;

-- Самозапись в журнал (соглашение 042). После commit: строка журнала — факт
-- «файл применён», она не должна откатываться вместе с сидом.
--
-- `do nothing` — страховка от повторного применения: история версий должна
-- остаться неизменной, а не перезаписываться при прогоне сида ещё раз.
insert into public.applied_migrations (version, name)
values ('085', '085_marketplace_seed_agents')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, status, featured, sort_order, agent_id
--     from public.marketplace_products order by sort_order;
--   -- ожидаем 8 строк: ax-designer, aeo-auditor, cro-inspector,
--   -- legal-compliance, support-quality, hr-lead-hunter, content-agent,
--   -- research-agent; featured = true у трёх (10, 20, 50).
--
--   select p.slug, t.tier, t.price_usd, t.term_days, t.is_active, t.sort_order
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--     order by p.sort_order, t.sort_order;
--   -- ожидаем 24 строки (8 × 3), term_days = 30 и is_active = true у всех;
--   -- price_usd > 0 ровно у одной строки: ax-designer / standard ($99).
--
--   select count(*) as tiers from public.marketplace_tiers;
--
--   -- Товар без роли: карточка есть, но исполнять и оплачивать нечего.
--   select slug from public.marketplace_products where agent_id is null;
--   -- пусто — все восемь ролей на месте; строка в ответе означает, что нужную
--   -- миграцию роли (029 linkedin-scribe, 037 legal-compliance,
--   -- 068 client-hr-hunter, 070 client-aeo-auditor, 075 core roles,
--   -- 078 ax-designer) ещё не применили.
--
--   select version, name from public.applied_migrations where version = '085';
--
-- Включение продажи после утверждения цен (выполнять вручную, не этой миграцией):
--   update public.marketplace_tiers t
--     set price_usd = <цена>
--     where t.product_id = (select id from public.marketplace_products where slug = '<slug>')
--       and t.tier = '<standard|mindful|super-smart>';
--   -- Три условия checkout уже выполнены сидом: status = 'live', term_days = 30,
--   -- is_active = true. Остаётся price_usd > 0 — и resolveAgentPaymentSku
--   -- перестанет отклонять счёт (lib/marketplace/payments.ts:56-61).
