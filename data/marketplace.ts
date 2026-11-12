import { applyStage3Pricing } from '@/lib/marketplace/pricing';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';

/**
 * Файловый сид витрины — fallback для локальной разработки и падений БД.
 *
 * Правда на проде — `public.marketplace_products` / `marketplace_tiers`
 * (миграции 079/083/085/086). Этот файл не «вторая витрина», а тот же каталог в
 * форме, которую можно прочитать без Supabase. Если строки в БД есть, они
 * приоритетнее.
 *
 * Семнадцать товаров — полка «готовые агенты», а не весь ростер ролей: у каждого есть
 * runtime-роль (`agentSlug`) и карточка в 085/086/098. Исполняемого рантайма пока нет
 * у большинства из них, поэтому они продаются заявкой; `kind` отвечает на вопрос
 * «что продаём», а не «что уже запускается кнопкой». Исключения: анонсы в статусе
 * `draft` (`customer-insights`, `eval-agent`), которые нужны админке, а не покупателю,
 * и три анонса вертикалей (`legal-doc-analyzer`, `omnichannel-support`,
 * `outbound-sales-hunter`) — они `live`, потому что стоят в публичном каталоге, но
 * не продаются: их слаги лежат в `STUB_AGENT_SLUGS`.
 *
 * Три разовых аудита (AEO, Web3 Trust, B2A Readiness) делят один сканер 24
 * проверок и отличаются только профилем отчёта: порядком топ-3, trust-блоком и
 * текстами. Это упаковка, а не второй рантайм.
 *
 * Цены (этап 3): Standard — утверждённая цена (от $49); Mindful — Standard ×
 * 3.5 (`$49 → $171.50`, `$99 → $346.50`); Super Smart — 0, то есть Custom /
 * Contact Sales. Ноль никогда не доходит до checkout: `resolveAgentPaymentSku`
 * отклоняет `priceUsd <= 0`, а запуск открывается только ручной выдачей админа.
 */

const CREATED_AT = '2026-11-05T00:00:00.000Z';

const MARKETPLACE_SEED_RAW: MarketplaceCatalogItem[] = [
  {
    id: '9f1a0000-0000-4000-8000-000000000001',
    slug: 'ax-designer',
    // Ранний доступ: логика агента ещё дорабатывается (см. миграцию 115).
    isBeta: true,
    agentId: null,
    agentSlug: 'ax-designer',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'audit',
    status: 'live',
    featured: true,
    sortOrder: 10,
    icon: 'scan-search',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'AX-дизайнер',
          summary:
            'Проектирует контракт системы для AI-агентов: намерения, действия, состояния и ошибки.',
          description:
            'Проверяет, сможет ли внешний агент выполнить задачу на вашем сайте или в сервисе: находит действия, проверяет подписи полей и ошибок, собирает карту намерений и черновики машиночитаемых файлов. Ничего не публикует без одобрения человека.',
          features: [
            'Карта намерений и действий',
            'Проверка DOM-семантики и ARIA',
            'Черновики JSON-LD, llms.txt и capability-манифеста',
            'Приёмка сценария end-to-end',
          ],
        },
      en: {
          name: 'AX Designer',
          summary:
            'Designs a machine-readable system contract for AI agents: intents, actions, states and errors.',
          description:
            'Checks whether an external agent can complete a task on your site or service: finds actions, verifies field and error semantics, builds an intent map and drafts machine-readable files. It never publishes without human approval.',
          features: [
            'Intent and action map',
            'DOM semantics and ARIA checks',
            'JSON-LD, llms.txt and capability manifest drafts',
            'End-to-end acceptance scenario',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000101',
        productId: '9f1a0000-0000-4000-8000-000000000001',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 99,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 5,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: ["jsonld"],
          modes: ["contract"],
          maxOutputTokens: 1600,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000102',
        productId: '9f1a0000-0000-4000-8000-000000000001',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 100,
          maxPagesPerRun: 2,
          artifacts: ["llms_txt"],
          modes: ["contract","acceptance"],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000103',
        productId: '9f1a0000-0000-4000-8000-000000000001',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 200,
          maxPagesPerRun: 3,
          artifacts: ["jsonld","llms_txt","capability_manifest"],
          modes: ["contract","acceptance","orchestration"],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000002',
    slug: 'aeo-auditor',
    // Единственный агент вне беты: логика и приёмка уже стабильны.
    isBeta: false,
    agentId: null,
    agentSlug: 'client-aeo-auditor',
    kind: 'agent',
    /*
     * Assisted: клиент покупает аудит, оставляет бриф (сайт + конкуренты), а
     * прогон и PDF делает студия в админке. Кнопки self-serve у товара нет.
     */
    deliveryMode: 'assisted',
    category: 'marketing',
    status: 'live',
    featured: true,
    sortOrder: 20,
    icon: 'aeo-site',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'AEO-аудитор',
          summary:
            'Проверяет, что сайт говорит AI-краулерам: структурированные данные, llms.txt, robots, sitemap и FAQ.',
          description:
            'Разбирает техническую базу для ответов AI-систем: JSON-LD и микроразметку, наличие llms.txt, правила robots.txt для AI-краулеров, sitemap и FAQ. Показывает пробелы и три приоритетные правки с обоснованием. Не обещает цитирований и позиций в ChatGPT, Perplexity или Gemini: результат — исправленный сайт, а не место в ответе.',
          features: [
            'Проверка JSON-LD и микроразметки',
            'llms.txt, robots.txt для AI-краулеров, sitemap',
            'Аудит FAQ и сущностей бренда',
            'Три приоритетные правки с обоснованием',
          ],
        },
      en: {
          name: 'AEO Auditor',
          summary:
            'Checks what your site tells AI crawlers: structured data, llms.txt, robots, sitemap and FAQ.',
          description:
            'Reviews the technical groundwork for AI answers: JSON-LD and microdata, llms.txt, robots.txt rules for AI crawlers, sitemap and FAQ. Lists the gaps and three priority fixes with reasoning. It does not promise citations or rankings in ChatGPT, Perplexity or Gemini: the deliverable is a fixed site, not a place in the answer.',
          features: [
            'JSON-LD and microdata review',
            'llms.txt, robots.txt for AI crawlers, sitemap',
            'FAQ and brand entity audit',
            'Three priority fixes with reasoning',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000201',
        productId: '9f1a0000-0000-4000-8000-000000000002',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 49,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000202',
        productId: '9f1a0000-0000-4000-8000-000000000002',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000203',
        productId: '9f1a0000-0000-4000-8000-000000000002',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000003',
    slug: 'cro-inspector',
    isBeta: true,
    agentId: null,
    agentSlug: 'cro-optimizer',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'marketing',
    // Скрыт перед запуском: рантайм — внутренний агент студии, не продукт.
    status: 'draft',
    featured: false,
    sortOrder: 30,
    icon: 'chart-column',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'CRO-инспектор',
          summary:
            'Показывает, где лендинг теряет заявки: оффер, CTA, доверие и визуальный шум.',
          description:
            'Смотрит первый экран и путь до заявки: понятен ли оффер, виден ли CTA, хватает ли сигналов доверия, не мешает ли визуальный шум. Возвращает список находок с приоритетом — что править первым и почему. Гипотеза не превращается в A/B-тест без вашего решения и трафика.',
          features: [
            'Разбор оффера и первого экрана',
            'CTA и путь до заявки',
            'Сигналы доверия и возражения',
            'Приоритетный список правок',
          ],
        },
      en: {
          name: 'CRO Inspector',
          summary:
            'Shows where a landing page loses leads: offer, CTA, trust and visual noise.',
          description:
            'Reviews the first screen and the path to a lead: whether the offer is clear, the CTA is visible, trust signals are enough and visual noise gets in the way. Returns a ranked list of findings — what to fix first and why. A hypothesis does not become an A/B test without your decision and traffic.',
          features: [
            'Offer and first-screen review',
            'CTA and the path to a lead',
            'Trust signals and objections',
            'Ranked fix list',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000301',
        productId: '9f1a0000-0000-4000-8000-000000000003',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000302',
        productId: '9f1a0000-0000-4000-8000-000000000003',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000303',
        productId: '9f1a0000-0000-4000-8000-000000000003',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000004',
    slug: 'legal-compliance',
    isBeta: true,
    agentId: null,
    agentSlug: 'legal-compliance',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'ops',
    // Скрыт перед запуском: задача в БД — аудит архитектуры студии.
    status: 'draft',
    featured: false,
    sortOrder: 40,
    icon: 'shield',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'Legal & Compliance',
          summary:
            'Разбор GDPR, EU AI Act и 152-ФЗ плюс черновики Privacy Policy и DPA.',
          description:
            'Проверяет сайт и продукт под требования GDPR, EU AI Act и 152-ФЗ: какие данные собираются, на каком основании, что написано в политике и чего не хватает в договоре с обработчиком. Собирает черновики Privacy Policy и DPA. Это не юридическая консультация: черновик проверяет юрист, решение и подпись остаются за человеком.',
          features: [
            'Карта обработки персональных данных',
            'Пробелы в политике по GDPR и 152-ФЗ',
            'Риски по EU AI Act для AI-функций',
            'Черновики Privacy Policy и DPA',
          ],
        },
      en: {
          name: 'Legal & Compliance',
          summary:
            'A GDPR, EU AI Act and 152-FZ review plus drafts of a Privacy Policy and a DPA.',
          description:
            'Reviews the site and the product against GDPR, EU AI Act and 152-FZ: what data is collected, on which basis, what the policy says and what the processor agreement is missing. Produces drafts of a Privacy Policy and a DPA. This is not legal advice: a lawyer reviews the draft, and the decision and signature stay with a human.',
          features: [
            'Personal data processing map',
            'Policy gaps under GDPR and 152-FZ',
            'EU AI Act risks for AI features',
            'Privacy Policy and DPA drafts',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000401',
        productId: '9f1a0000-0000-4000-8000-000000000004',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 199,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000402',
        productId: '9f1a0000-0000-4000-8000-000000000004',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000403',
        productId: '9f1a0000-0000-4000-8000-000000000004',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000005',
    slug: 'support-quality',
    isBeta: true,
    agentId: null,
    agentSlug: 'support-concierge',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'support',
    // Скрыт перед запуском: lifecycle-ветка, а не аудит поддержки.
    status: 'draft',
    featured: true,
    sortOrder: 50,
    icon: 'life-buoy',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'Support Quality',
          summary:
            'Аудит ответов поддержки по вашей базе знаний: где ответ врёт и где теряет клиента.',
          description:
            'Сверяет ответы поддержки с вашей базой знаний: где ответ расходится с фактами, где клиент уходит без решения, что дописать в базе. Нужны ваши собственные диалоги, поэтому это надстройка к AI-консьержу, а не отдельный вход: без данных клиента аудит не запускается.',
          features: [
            'Сверка ответов с базой знаний',
            'Случаи, где клиент ушёл без решения',
            'Пробелы и противоречия в базе знаний',
            'Работает на диалогах вашего консьержа',
          ],
        },
      en: {
          name: 'Support Quality',
          summary:
            'Audits support answers against your knowledge base: where an answer is wrong and where it loses the client.',
          description:
            'Compares support answers with your knowledge base: where an answer contradicts the facts, where the client leaves without a resolution, what to add to the base. It needs your own dialogues, so it is an add-on to the AI concierge rather than a standalone entry: without client data the audit does not run.',
          features: [
            'Answers checked against the knowledge base',
            'Cases where the client left unresolved',
            'Gaps and contradictions in the base',
            'Runs on your concierge conversations',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000501',
        productId: '9f1a0000-0000-4000-8000-000000000005',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 99,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000502',
        productId: '9f1a0000-0000-4000-8000-000000000005',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000503',
        productId: '9f1a0000-0000-4000-8000-000000000005',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000006',
    slug: 'hr-lead-hunter',
    isBeta: true,
    agentId: null,
    agentSlug: 'client-hr-hunter',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'hr',
    // Скрыт перед запуском: у роли нет инструментов поиска компаний.
    status: 'draft',
    featured: false,
    sortOrder: 60,
    icon: 'users',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'HR Lead Hunter',
          summary:
            'Находит компании-цели и первые сообщения для HR-аутрича.',
          description:
            'Собирает список компаний под ваш профиль найма: название, город, отрасль, почему подходит и контактный канал. На каждую цель — черновик первого сообщения до 90 слов. Ничего не отправляется автоматически: правки и отправку делаете вы.',
          features: [
            'Список компаний-целей по профилю найма',
            'Обоснование по каждой цели',
            'Контактный канал',
            'Черновик первого сообщения до 90 слов',
          ],
        },
      en: {
          name: 'HR Lead Hunter',
          summary:
            'Finds target companies and first messages for HR outreach.',
          description:
            'Builds a list of companies for your hiring profile: name, city, industry, why it fits and a contact channel. For every target — a first-message draft of up to 90 words. Nothing is sent automatically: you make the edits and press send.',
          features: [
            'Target company list for your hiring profile',
            'A reason for every target',
            'Contact channel',
            'First-message draft up to 90 words',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000601',
        productId: '9f1a0000-0000-4000-8000-000000000006',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 99,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000602',
        productId: '9f1a0000-0000-4000-8000-000000000006',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000603',
        productId: '9f1a0000-0000-4000-8000-000000000006',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000007',
    slug: 'content-agent',
    isBeta: true,
    agentId: null,
    agentSlug: 'linkedin-scribe',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'marketing',
    // Скрыт перед запуском: роль пишет пост для mono., а не контент клиента.
    status: 'draft',
    featured: false,
    sortOrder: 70,
    icon: 'megaphone',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'Контент-агент',
          summary:
            'Контент-план, посты под три сегмента и черновики кейсов из вашей базы знаний.',
          description:
            'Собирает контент-план и посты под три сегмента: малый бизнес, средний и крупный. Кейсы пишет только по фактам из вашей базы знаний — цифры не выдумываются, недостающие данные помечены вопросом к вам. Черновики уходят на вычитку человеку, публикации от агента нет.',
          features: [
            'Контент-план на месяц',
            'Посты под три сегмента',
            'Черновики кейсов по фактам базы знаний',
            'Места без данных помечены вопросом',
          ],
        },
      en: {
          name: 'Content Agent',
          summary:
            'A content plan, posts for three segments and case-study drafts from your knowledge base.',
          description:
            'Builds a content plan and posts for three segments: small, mid-size and enterprise. Case studies are written only from facts in your knowledge base — no invented numbers, and every missing data point is flagged as a question to you. Drafts go to a human editor; the agent does not publish.',
          features: [
            'A one-month content plan',
            'Posts for three segments',
            'Case drafts from knowledge-base facts',
            'Missing data flagged as questions',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000701',
        productId: '9f1a0000-0000-4000-8000-000000000007',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 79,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000702',
        productId: '9f1a0000-0000-4000-8000-000000000007',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000703',
        productId: '9f1a0000-0000-4000-8000-000000000007',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000008',
    slug: 'research-agent',
    isBeta: true,
    agentId: null,
    agentSlug: 'competitor-scout',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'analytics',
    // Скрыт перед запуском: у роли нет ни промпта, ни задачи.
    status: 'draft',
    featured: false,
    sortOrder: 80,
    icon: 'globe',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'Research-агент',
          summary:
            'Карта конкурентов: цены, позиционирование и пробелы в оффере.',
          description:
            'Собирает карту конкурентов: кто на рынке, по каким ценам продаёт, как позиционируется и какие места в оффере не заняты. Пока это услуга студии по заявке: вы оставляете запрос, прогон делаем мы и отдаём разбор. Запуска «из кабинета» у товара ещё нет.',
          features: [
            'Список конкурентов и их цены',
            'Сравнение позиционирования',
            'Незанятые места в оффере',
            'Поставка как услуга по заявке',
          ],
        },
      en: {
          name: 'Research Agent',
          summary:
            'A competitor landscape: pricing, positioning and gaps in the offer.',
          description:
            'Builds a competitor landscape: who is on the market, at what prices, how they position and which parts of the offer are unclaimed. For now it is delivered as a studio service on request: you leave a request, we run the research and return the analysis. There is no self-serve run in the account yet.',
          features: [
            'Competitor list with pricing',
            'Positioning comparison',
            'Unclaimed space in the offer',
            'Delivered as a service on request',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000801',
        productId: '9f1a0000-0000-4000-8000-000000000008',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000802',
        productId: '9f1a0000-0000-4000-8000-000000000008',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000803',
        productId: '9f1a0000-0000-4000-8000-000000000008',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000009',
    slug: 'sales-outreach',
    isBeta: true,
    agentId: null,
    agentSlug: 'sales-closer',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'sales',
    // Скрыт перед запуском: читает глобальные лиды студии, не клиента.
    status: 'draft',
    featured: false,
    sortOrder: 90,
    icon: 'trending-up',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
          name: 'Sales Outreach',
          summary:
            'Разбирает входящие заявки по вашему ICP и готовит черновики первых сообщений и ответов.',
          description:
            'Квалифицирует заявки по профилю клиента, отмечает анти-персоны и готовит черновик ответа на каждую: что уточнить, что предложить и какое следующее действие. Отправляет и решает человек — агент не ведёт переписку сам и не обещает сделок.',
          features: [
            'Разбор заявок по ICP',
            'Черновики первых сообщений',
            'Отметка анти-персон',
            'Следующее действие по каждой заявке',
          ],
        },
      en: {
          name: 'Sales Outreach',
          summary:
            'Sorts inbound requests against your ICP and drafts the first messages and replies.',
          description:
            'Qualifies requests against the client profile, flags anti-personas and drafts a reply for each one: what to clarify, what to offer and the next action. A human sends and decides — the agent never runs the conversation and does not promise deals.',
          features: [
            'ICP-based qualification',
            'Draft first messages',
            'Anti-persona flags',
            'Next action per request',
          ],
        },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000901',
        productId: '9f1a0000-0000-4000-8000-000000000009',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000902',
        productId: '9f1a0000-0000-4000-8000-000000000009',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000903',
        productId: '9f1a0000-0000-4000-8000-000000000009',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      }
    ],
  },
  /*
   * AI Financial Analyst — продаваемая роль с HITL (миграция 098).
   *
   * Карточка повторяет строки `marketplace_products` из миграции: файловый сид
   * нужен локальной разработке и тем запускам, где база недоступна. Описание —
   * требование владельца, включая срок 48 часов: это SLA поставки, а не
   * `term_days` тарифа (тот — срок подписки, 30 дней у всех).
   *
   * Standard-цена $299 утверждена; Mindful и Super Smart считает
   * `applyStage3Pricing` ниже (1046.50 и 0), поэтому числа здесь не дублируются.
   * `creditsPerMonth` у Standard явный: `applyStage3Pricing` выводит из него
   * кредиты верхних уровней, и файл должен показывать те же 15/60/150, что БД.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000010',
    slug: 'ai-financial-analyst',
    isBeta: true,
    agentId: null,
    agentSlug: 'ai-financial-analyst',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'ops',
    // Скрыт до появления формы брифа в кабинете.
    status: 'draft',
    featured: false,
    sortOrder: 100,
    icon: 'chart-column',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    copy: {
      ru: {
        name: 'AI Financial Analyst',
        summary:
          'Финансовая модель и аудит от ИИ под контролем профессионального экономиста. Срок: 48 часов.',
        description:
          'Собирает структуру финансовой модели по вводным клиента — P&L, Cash Flow и Unit Economics — и текстовое резюме для инвестора. Каждая цифра помечена источником: что прислал клиент, что посчитано формулой, что оценено диапазоном. Агент не отправляет результат клиенту: черновик проверяет, правит и подписывает экономист-партнёр, поэтому к вам приходит модель с проверенной арифметикой и явными допущениями. Срок: 48 часов.',
        features: [
          'P&L по месяцам и итогу периода',
          'Cash Flow: burn, остаток денег и runway',
          'Unit Economics: CAC, LTV, payback',
          'Резюме для инвестора на 250–400 слов',
          'Проверка и подпись экономиста-партнёра',
        ],
      },
      en: {
        name: 'AI Financial Analyst',
        summary:
          "Financial model and audit by AI under a professional economist's control. Delivery: 48 hours.",
        description:
          "Builds the structure of a financial model from the client's inputs — P&L, Cash Flow and Unit Economics — plus a written summary for investors. Every figure is tagged with its source: what the client provided, what was calculated, what was estimated as a range. The agent never sends the result: a partner economist reviews, edits and signs the draft, so you receive a model with checked arithmetic and explicit assumptions. Delivery: 48 hours.",
        features: [
          'P&L by month and for the period',
          'Cash Flow: burn, cash balance and runway',
          'Unit Economics: CAC, LTV, payback',
          'Investor summary of 250–400 words',
          'Reviewed and signed by a partner economist',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000001001',
        productId: '9f1a0000-0000-4000-8000-000000000010',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 299,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          // 4 800 одинаково на всех уровнях: модель в 2 000 токенов обрывается
          // на середине Cash Flow, и тариф не должен резать документ.
          maxOutputTokens: 4800,
          creditsPerMonth: 15,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000001002',
        productId: '9f1a0000-0000-4000-8000-000000000010',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000001003',
        productId: '9f1a0000-0000-4000-8000-000000000010',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, и на
        // английской витрине она печатала бы русский текст. Фичи продукта живут
        // в copy.ru.features / copy.en.features и уже переведены.
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  /*
   * Анонс «Агента-исследователя болей». Статус `draft` — намеренно: публичный
   * каталог отдаёт только `live` (`lib/marketplace/catalog.ts`, `filterCatalog`),
   * поэтому клиент карточку не увидит, а админка увидит (`includeDraft`).
   *
   * `agentId: null` — как у остальных карточек файлового сида: связь с ролью
   * держит `agentSlug`, а в БД — `agent_id` (миграция `110`). Рантайма у роли
   * ещё нет, поэтому `customer-insights` лежит в `STUB_AGENT_SLUGS`: карточка
   * в админке показывает «В разработке» и не запускается.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000011',
    slug: 'customer-insights',
    // Черновик: в каталог не попадает, бета-бейдж ему не нужен.
    isBeta: false,
    agentId: null,
    agentSlug: 'customer-insights',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'analytics',
    status: 'draft',
    featured: false,
    sortOrder: 110,
    icon: 'chart-column',
    coverUrl: null,
    version: '0.1.0',
    createdAt: '2026-11-09T00:00:00.000Z',
    updatedAt: '2026-11-09T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Агент-исследователь болей',
        summary:
          'Находит реальные боли клиентов на основе отзывов и обсуждений в сети.',
        description:
          'Собирает публичные высказывания людей — отзывы, обсуждения, вопросы — и превращает их в проверяемые инсайты: в чём именно боль, как её решают сейчас и сколько это стоит, кто платит и когда, какая фича закрывает разрыв. У каждого утверждения есть ссылка на источник, а оценка возможности считается формулой, а не «на глаз».',
        features: [
          'Боли с доказательствами: цитата, ссылка, дата',
          'Как люди решают проблему сейчас и чем платят',
          'Приоритизация по частоте, интенсивности и цене обхода',
          'Идея фичи с границами MVP и критериями отказа',
        ],
      },
      en: {
        name: 'Customer Insights Agent',
        summary:
          'Finds real customer pains in reviews and public discussions across the web.',
        description:
          'Collects public statements — reviews, discussions, questions — and turns them into verifiable insights: what the pain actually is, how people cope with it today and what that costs, who pays and when, and which feature closes the gap. Every claim links to its source, and the opportunity score is computed by a formula, not guessed.',
        features: [
          'Pains with evidence: quote, link, date',
          'Current workarounds and what people already pay',
          'Prioritisation by frequency, intensity and cost of coping',
          'Feature idea with MVP scope and kill criteria',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000001011',
        productId: '9f1a0000-0000-4000-8000-000000000011',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: ['contract'],
          maxOutputTokens: 2400,
          // Та же арифметика, что 088/091: max(3, round(149 / 20)) = 7.
          creditsPerMonth: 7,
        },
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000001012',
        productId: '9f1a0000-0000-4000-8000-000000000011',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000001013',
        productId: '9f1a0000-0000-4000-8000-000000000011',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  /*
   * «Eval Agent» — заглушка плана Evals: оценка качества других агентов на
   * «Золотом датасете». Статус `draft` — единственная видимая граница: публичный
   * каталог отдаёт только `live` (`lib/marketplace/catalog.ts`), поэтому клиент
   * карточку не увидит, а админка увидит (`includeDraft`).
   *
   * Тарифов нет намеренно: это внутренний инструмент студии, а не товар на
   * продажу. Пустой `tiers` означает «купить нельзя» — и публичный каталог всё
   * равно отфильтровал бы карточку (`item.tiers.length > 0`), даже если кто-то
   * переведёт её в `live` раньше времени. Когда появится рантайм и цена —
   * тарифы добавятся здесь и в миграции `113`.
   *
   * `agentId: null` — как у остальных карточек файлового сида: связь с ролью
   * держит `agentSlug`, а в БД — `agent_id` (миграция `113`). Рантайма у роли
   * ещё нет, поэтому `eval-agent` лежит в `STUB_AGENT_SLUGS`.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000012',
    slug: 'eval-agent',
    // Внутренний черновик, не продаётся.
    isBeta: false,
    agentId: null,
    agentSlug: 'eval-agent',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'internal',
    status: 'draft',
    featured: false,
    sortOrder: 120,
    icon: 'shield',
    coverUrl: null,
    version: '0.1.0',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Контролёр качества',
        summary:
          'Автоматически тестирует других AI-агентов на «Золотом датасете», находит регрессии и предлагает правки в промпты.',
        description:
          'Прогоняет агентов по заранее размеченному «Золотому датасету»: сравнивает ответ с эталоном и рубрикой, фиксирует падение качества между версиями промпта и объясняет, какой именно пункт инструкции сломался. На выходе — отчёт с регрессиями и конкретной правкой промпта, а не общая оценка «стало хуже».',
        features: [
          'Прогон агента по «Золотому датасету» с рубрикой оценки',
          'Сравнение версий промпта и поиск регрессий',
          'Конкретные правки в промпт с доказательством из фикстуры',
        ],
      },
      en: {
        name: 'Quality Evaluator',
        summary:
          'Automatically tests other AI agents against a golden dataset, catches regressions and proposes prompt fixes.',
        description:
          'Runs agents against a pre-labelled golden dataset: compares each answer with the reference and the rubric, records quality drops between prompt versions, and explains which instruction broke. The output is a regression report with a concrete prompt fix, not a vague "it got worse".',
        features: [
          'Golden-dataset runs scored against a rubric',
          'Prompt-version comparison and regression detection',
          'Concrete prompt fixes backed by a failing fixture',
        ],
      },
    },
    tiers: [],
  },
  /*
   * Анонсы трёх вертикалей: Legal, Support, Sales. Это заглушки — у ролей ещё
   * нет рантайма, поэтому купить их нельзя.
   *
   * Почему `status: 'live'`, а не `draft`: публичный каталог отдаёт только
   * `live` (`lib/marketplace/catalog.ts`, `filterCatalog`), а задача анонса —
   * стоять в `/agents` и показывать направление развития. «Живёт в каталоге» и
   * «можно купить» здесь разные вещи: второй гейт — `STUB_AGENT_SLUGS`
   * (`lib/agents/types.ts`). Он один на сервер, витрину и админку: карточка
   * получает бейдж «В разработке», кнопка покупки выключена, а роуты заказа
   * отвечают 409. Поэтому слаги продублированы в `STUB_AGENT_SLUGS` — без этой
   * строки живая карточка с ценой стала бы продаваемым товаром без рантайма.
   *
   * Тарифы нужны, чтобы карточка прошла фильтр `tiers.length > 0` и показывала
   * будущую цену; Standard — утверждённая цена, Mindful/Super считает
   * `applyStage3Pricing` ниже. `isBeta: false` — анонс не ранний доступ.
   *
   * На проде те же строки создаёт миграция `118_marketplace_stub_agents.sql`.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000013',
    slug: 'legal-doc-analyzer',
    // Анонс, не бета: раннего доступа ещё нет.
    isBeta: false,
    agentId: null,
    agentSlug: 'legal-doc-analyzer',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'legal',
    status: 'live',
    featured: false,
    sortOrder: 130,
    icon: 'scale',
    coverUrl: null,
    version: '0.1.0',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Юрист по контрактам',
        summary:
          'Анализ контрактов и проверка на соответствие GDPR/152-ФЗ. Найдет риски до подписания.',
        description:
          'Читает договор целиком и показывает, что именно опасно подписывать: кабальные условия, размытые формулировки ответственности, штрафы и автопродление. Проверяет обработку персональных данных на соответствие GDPR и 152-ФЗ и готовит список правок с цитатой из пункта и объяснением последствий для бизнеса. Это ассистент юриста, а не юридическое заключение: финальное решение принимает человек.',
        features: [
          'Разбор рисков по пунктам с цитатами из договора',
          'Проверка обработки персональных данных (GDPR, 152-ФЗ)',
          'Список правок и вопросов к контрагенту',
          'Сроки, штрафы и автопродление — отдельным списком',
        ],
      },
      en: {
        name: 'Contract Legal Analyzer',
        summary:
          'Contract review and GDPR / 152-FZ compliance checks. Finds risks before you sign.',
        description:
          'Reads the whole contract and shows what is dangerous to sign: one-sided clauses, vague liability wording, penalties and auto-renewal. Checks personal-data processing against GDPR and 152-FZ and prepares a list of edits with the exact clause quoted and the business consequence explained. It is a legal assistant, not legal advice: a human makes the final call.',
        features: [
          'Clause-by-clause risk review with quotes',
          'Personal-data checks (GDPR, 152-FZ)',
          'Edit list and questions for the counterparty',
          'Deadlines, penalties and auto-renewal in one list',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000131',
        productId: '9f1a0000-0000-4000-8000-000000000013',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 199,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: ['contract'],
          maxOutputTokens: 2400,
          // Та же арифметика, что 088/091: max(3, round(199 / 20)) = 10.
          creditsPerMonth: 10,
        },
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000132',
        productId: '9f1a0000-0000-4000-8000-000000000013',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000133',
        productId: '9f1a0000-0000-4000-8000-000000000013',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000014',
    slug: 'omnichannel-support',
    isBeta: false,
    agentId: null,
    agentSlug: 'omnichannel-support',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'support',
    status: 'live',
    featured: false,
    sortOrder: 140,
    icon: 'life-buoy',
    coverUrl: null,
    version: '0.1.0',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Омниканальная поддержка',
        summary:
          'Единый AI-агент поддержки для Telegram, WhatsApp и Email. Снимет 70% нагрузки с первой линии.',
        description:
          'Отвечает клиентам в Telegram, WhatsApp и на почте по одной базе знаний: не теряет историю при переходе между каналами, задаёт уточняющие вопросы и передаёт диалог человеку, когда тема выходит за рамки регламента. Типовые вопросы закрывает сам, а повторяющиеся ответы обновляет в базе знаний.',
        features: [
          'Один агент на Telegram, WhatsApp и Email',
          'Единая база знаний и история диалога',
          'Передача человеку с контекстом и причиной',
          'Ответы по регламенту — без выдуманных фактов',
        ],
      },
      en: {
        name: 'Omnichannel Support',
        summary:
          'One AI support agent for Telegram, WhatsApp and Email. Takes 70% of the first-line load.',
        description:
          'Answers customers in Telegram, WhatsApp and email from a single knowledge base: keeps the history across channels, asks clarifying questions and hands the dialog to a human when the topic is outside the playbook. Routine questions are closed by the agent, and repeated answers update the knowledge base.',
        features: [
          'One agent for Telegram, WhatsApp and Email',
          'Single knowledge base and dialog history',
          'Human handoff with context and reason',
          'Playbook-bound answers, no invented facts',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000141',
        productId: '9f1a0000-0000-4000-8000-000000000014',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: ['contract'],
          maxOutputTokens: 2400,
          // max(3, round(149 / 20)) = 7.
          creditsPerMonth: 7,
        },
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000142',
        productId: '9f1a0000-0000-4000-8000-000000000014',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000143',
        productId: '9f1a0000-0000-4000-8000-000000000014',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  {
    id: '9f1a0000-0000-4000-8000-000000000015',
    slug: 'outbound-sales-hunter',
    isBeta: false,
    agentId: null,
    agentSlug: 'outbound-sales-hunter',
    kind: 'agent',
    deliveryMode: 'self-serve',
    category: 'sales',
    status: 'live',
    featured: false,
    sortOrder: 150,
    icon: 'trending-up',
    coverUrl: null,
    version: '0.1.0',
    createdAt: '2026-11-10T00:00:00.000Z',
    updatedAt: '2026-11-10T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Охотник за B2B-лидами',
        summary:
          'Автономный поиск B2B-лидов, квалификация по ICP и генерация первых сообщений.',
        description:
          'Собирает компании и контакты из открытых источников и проверяет их по вашему ICP: отрасль, размер, география, сигналы роста. Для подходящих лидов готовит первое сообщение по вашему офферу и объясняет, почему компания попала в выборку. Ничего не отправляет без одобрения человека.',
        features: [
          'Поиск лидов из открытых источников',
          'Квалификация по ICP с объяснением решения',
          'Первое сообщение под ваш оффер',
          'Черновики на одобрение — без автоотправки',
        ],
      },
      en: {
        name: 'Outbound Sales Hunter',
        summary:
          'Autonomous B2B lead sourcing, ICP qualification and first-message generation.',
        description:
          'Collects companies and contacts from public sources and checks them against your ICP: industry, size, geography, growth signals. For every qualified lead it drafts a first message based on your offer and explains why the company fits. Nothing is sent without human approval.',
        features: [
          'Lead sourcing from public sources',
          'ICP qualification with reasoning',
          'First message matched to your offer',
          'Drafts for approval — never auto-sent',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-000000000151',
        productId: '9f1a0000-0000-4000-8000-000000000015',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 99,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: ['contract'],
          maxOutputTokens: 2400,
          // max(3, round(99 / 20)) = 5.
          creditsPerMonth: 5,
        },
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000152',
        productId: '9f1a0000-0000-4000-8000-000000000015',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-000000000153',
        productId: '9f1a0000-0000-4000-8000-000000000015',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  /*
   * Web3 Trust Audit — второй разовый аудит на том же исполнителе, что AEO.
   *
   * Вариант A: `agent_id` указывает на роль `client-aeo-auditor`, а товара два.
   * Миграция 120 снимает уникальный индекс «одна роль = один товар»: роль —
   * исполнитель, товар — упаковка, и `entitlements`/`orders` держатся на
   * `product_id`, а не на роли.
   *
   * Продаётся assisted, как AEO: клиент оплачивает, оставляет бриф, студию
   * прогоняет сканер и отдаёт PDF. `isBeta: false` — BETA-дисклеймер подрывал бы
   * само обещание «trust»; решение владельца можно поменять одной строкой.
   *
   * Standard $149 — утверждённая цена; Mindful/Super Smart пересчитает
   * `applyStage3Pricing` (521.50 и «по запросу»), как у остальных товаров.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000016',
    slug: 'web3-trust-audit',
    isBeta: false,
    agentId: null,
    agentSlug: 'client-aeo-auditor',
    kind: 'agent',
    deliveryMode: 'assisted',
    category: 'audit',
    status: 'live',
    featured: false,
    sortOrder: 25,
    icon: 'shield',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-12T00:00:00.000Z',
    updatedAt: '2026-11-12T00:00:00.000Z',
    copy: {
      ru: {
        name: 'Web3 Trust Audit',
        summary:
          'Проверяет сигналы доверия крипто-проекта для AI-поиска: Organization, sameAs, FAQ, llms.txt.',
        description:
          'Аудит той же технической базы из 24 проверок, но с акцентом на то, что инвестор и AI-поисковик могут проверить: кто стоит за проектом (Organization), где подтверждаемые профили (sameAs), отвечает ли сайт на вопросы инвестора (FAQPage) и что проекту разрешено цитировать (llms.txt). Показывает пробелы и три приоритетные правки с обоснованием. Не обещает позиций в ChatGPT, Perplexity или Gemini: результат — проверяемые сигналы на сайте, а не место в ответе.',
        features: [
          'Organization и sameAs в JSON-LD',
          'FAQPage и llms.txt для AI-краулеров',
          'Официальные каналы, контакты и отзывы',
          'Три приоритетные правки с обоснованием',
        ],
      },
      en: {
        name: 'Web3 Trust Audit',
        summary:
          'Checks a crypto project trust signals for AI search: Organization, sameAs, FAQ, llms.txt.',
        description:
          'An audit of the same 24-check technical base, focused on what an investor and an AI search engine can verify: who is behind the project (Organization), where the verifiable profiles are (sameAs), whether the site answers investor questions (FAQPage) and what the project allows to be cited (llms.txt). Lists the gaps and three priority fixes with reasoning. It does not promise rankings in ChatGPT, Perplexity or Gemini: the deliverable is verifiable signals on the site, not a place in the answer.',
        features: [
          'Organization and sameAs in JSON-LD',
          'FAQPage and llms.txt for AI crawlers',
          'Official channels, contacts and reviews',
          'Three priority fixes with reasoning',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-0000000000161',
        productId: '9f1a0000-0000-4000-8000-000000000016',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, а
        // фичи продукта уже переведены в copy.ru.features / copy.en.features.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-0000000000162',
        productId: '9f1a0000-0000-4000-8000-000000000016',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-0000000000163',
        productId: '9f1a0000-0000-4000-8000-000000000016',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
  /*
   * B2A Readiness Audit — третий разовый аудит на том же исполнителе.
   *
   * Роль — код, товар — упаковка: `agent_id` указывает на `client-aeo-auditor`,
   * а лицо отчёта выбирается по слагу в `profileForProductSlug`. Сканер и
   * рубрика не меняются: профиль `b2a-readiness` переставляет топ-3
   * (Offer → Organization → Contact), добавляет блок «Machine-readable data» и
   * честно говорит, что проверка Offer подтверждает тип схемы, а не цену.
   *
   * Standard $149 — утверждённая цена; Mindful/Super Smart пересчитает
   * `applyStage3Pricing` (521.50 и «по запросу»), как у остальных товаров.
   * `sort_order: 26` держит аудитную семью рядом: AEO 20, Web3 25, B2A 26.
   */
  {
    id: '9f1a0000-0000-4000-8000-000000000017',
    slug: 'b2a-readiness-audit',
    isBeta: false,
    agentId: null,
    agentSlug: 'client-aeo-auditor',
    kind: 'agent',
    deliveryMode: 'assisted',
    category: 'audit',
    status: 'live',
    featured: false,
    sortOrder: 26,
    icon: 'cpu',
    coverUrl: null,
    version: '1.0.0',
    createdAt: '2026-11-12T00:00:00.000Z',
    updatedAt: '2026-11-12T00:00:00.000Z',
    copy: {
      ru: {
        name: 'B2A Readiness Audit',
        summary:
          'Проверяет, готов ли сайт к автономным AI-покупателям: машиночитаемый оффер, сигналы доверия и контактные маршруты.',
        description:
          'Аудит на той же базе из 24 проверок, но с акцентом на путь автономного покупателя: видит ли агент оффер (Offer/Service), кто продавец (Organization), можно ли сверить его профили (sameAs), отвечает ли сайт на вопросы (FAQPage), что разрешено цитировать (llms.txt) и как связаться с человеком. Показывает пробелы и три приоритетные правки с готовыми Organization/FAQPage и llms.txt. Не проверяет конкретные цены и API-эндпоинты и не обещает, что агенты начнут покупать: результат — проверяемые машиночитаемые сигналы на сайте.',
        features: [
          'Offer/Service в JSON-LD: объект покупки',
          'Organization и sameAs: продавец и проверяемые профили',
          'FAQPage и llms.txt: ответы и правила цитирования',
          'Контакты и HTML без JS: маршрут к человеку',
          'Три приоритетные правки с готовыми Organization/FAQPage и llms.txt',
        ],
      },
      en: {
        name: 'B2A Readiness Audit',
        summary:
          'Checks if your site is ready for autonomous AI buyers: machine-readable offer, trust signals and agent-friendly contact routes.',
        description:
          'An audit on the same 24-check base, focused on the autonomous buyer journey: can an agent see the offer (Offer/Service), who is the seller (Organization), can it verify the seller profiles (sameAs), does the site answer buying questions (FAQPage), what may be cited (llms.txt), and how to reach a human. Lists the gaps and three priority fixes with ready-to-paste Organization/FAQPage and llms.txt. It does not verify actual prices or API endpoints and does not promise that agents will buy: the deliverable is verifiable machine-readable signals on the site.',
        features: [
          'Offer/Service JSON-LD: the object to buy',
          'Organization and sameAs: seller and verifiable profiles',
          'FAQPage and llms.txt: answers and citation rules',
          'Contact links and HTML without JS: a route to a human',
          'Three priority fixes with ready-to-paste Organization/FAQPage and llms.txt',
        ],
      },
    },
    tiers: [
      {
        id: '9f1a0000-0000-4000-8000-0000000000171',
        productId: '9f1a0000-0000-4000-8000-000000000017',
        tier: 'standard',
        title: 'Standard',
        priceUsd: 149,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 4,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: [],
          maxOutputTokens: 2000,
        },
        // Пусто намеренно: features тарифа — одна строка без локализации, а
        // фичи продукта уже переведены в copy.ru.features / copy.en.features.
        features: [],
        isActive: true,
        sortOrder: 10,
      },
      {
        id: '9f1a0000-0000-4000-8000-0000000000172',
        productId: '9f1a0000-0000-4000-8000-000000000017',
        tier: 'mindful',
        title: 'Mindful',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 60,
          maxPagesPerRun: 2,
          artifacts: [],
          modes: [],
          maxOutputTokens: 3200,
        },
        features: [],
        isActive: true,
        sortOrder: 20,
      },
      {
        id: '9f1a0000-0000-4000-8000-0000000000173',
        productId: '9f1a0000-0000-4000-8000-000000000017',
        tier: 'super-smart',
        title: 'Super Smart',
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: null,
          safetyRunsPerDay: 120,
          maxPagesPerRun: 3,
          artifacts: [],
          modes: [],
          maxOutputTokens: 4800,
        },
        features: [],
        isActive: true,
        sortOrder: 30,
      },
    ],
  },
];

/**
 * Витрина с ценами этапа 3.
 *
 * Сырые карточки выше хранят утверждённые Standard-цены и «По запросу» у
 * верхних уровней. Правило (`lib/marketplace/pricing.ts`) применяется один раз
 * здесь: Mindful = Standard × 3.5, Super Smart = Custom (0), плюс конечные
 * лимиты кредитов вместо старого `null`. Тот же расчёт делает миграция 091 в
 * БД, поэтому локальная витрина и прод показывают одинаковые цифры.
 */
export const MARKETPLACE_SEED: MarketplaceCatalogItem[] = MARKETPLACE_SEED_RAW.map(
  (product) => ({
    ...product,
    tiers: applyStage3Pricing(product.tiers),
  }),
);
