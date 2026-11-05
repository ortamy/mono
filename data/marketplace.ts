import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';

/**
 * Файловый сид витрины — fallback для локальной разработки и падений БД.
 *
 * Правда на проде — `public.marketplace_products` / `marketplace_tiers`
 * (миграции 079/083). Этот файл не «вторая витрина», а тот же каталог в форме,
 * которую можно прочитать без Supabase. Если строки в БД есть, они приоритетнее.
 *
 * Цены и `isActive: false` — намеренно: владелец ещё не утвердил прайс.
 * Публичная витрина такие тарифы не показывает, а админская выдача работает.
 * После утверждения цен — UPDATE в БД (см. хвост 083), без правки кода.
 */

const CREATED_AT = '2026-11-05T00:00:00.000Z';

export const MARKETPLACE_SEED: MarketplaceCatalogItem[] = [
  {
    id: '9f1a0000-0000-4000-8000-000000000001',
    slug: 'ax-designer',
    agentId: null,
    agentSlug: 'ax-designer',
    kind: 'agent',
    category: 'audit',
    status: 'draft',
    featured: true,
    sortOrder: 10,
    icon: 'scan-search',
    coverUrl: null,
    version: '1.0.0',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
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
        name: 'AX designer',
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
        priceUsd: 0,
        currency: 'USD',
        termDays: 30,
        limits: {
          runsPerMonth: 5,
          safetyRunsPerDay: 20,
          maxPagesPerRun: 1,
          artifacts: [],
          modes: ['contract'],
          maxOutputTokens: 1600,
        },
        features: [
          '5 аудитов в месяц',
          'DOM-снимок и карта действий',
          'Отчёт без машиночитаемых артефактов',
        ],
        isActive: false,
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
          artifacts: ['llms_txt'],
          modes: ['contract', 'acceptance'],
          maxOutputTokens: 3200,
        },
        features: ['Безлимит аудитов', 'Черновик llms.txt', 'Правки семантики и приёмка'],
        isActive: false,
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
          artifacts: ['jsonld', 'llms_txt', 'capability_manifest'],
          modes: ['contract', 'acceptance', 'orchestration'],
          maxOutputTokens: 4800,
        },
        features: [
          'Всё из Mindful',
          'JSON-LD и capability-манифест',
          'Оркестрационный контракт и приоритет',
        ],
        isActive: false,
        sortOrder: 30,
      },
    ],
  },
];
