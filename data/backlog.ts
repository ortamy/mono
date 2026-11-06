import type { BacklogItemMeta, BacklogStatus, BacklogTag } from '../lib/backlog/types';

/**
 * Авторский индекс бэклога.
 *
 * Здесь только классификация и указатели на секции `docs/01-product/BACKLOG.md`;
 * тела пунктов не дублируются. Правка текста — в markdown, правка статуса —
 * здесь. Инварианты проверяет `tests/backlog-parse.test.mts`.
 *
 * Даты: `updatedAt` у пунктов не выставляем, пока нет точной даты изменения
 * конкретного пункта. Дата документа — `BACKLOG_UPDATED_AT`.
 */

export const BACKLOG_SOURCE = 'docs/01-product/BACKLOG.md';
export const BACKLOG_UPDATED_AT = '2026-11-07';

/** Порядок групп в списке: сначала то, что требует внимания. */
export const BACKLOG_STATUS_ORDER: BacklogStatus[] = ['in_progress', 'todo', 'done', 'icebox'];

/** Порядок тегов в фильтре и детали. */
export const BACKLOG_TAG_ORDER: BacklogTag[] = [
  'aeo',
  'marketplace',
  'frontend',
  'agents',
  'voice',
  'billing',
  'dashboard',
  'integrations',
  'infra',
  'content',
  'docs',
];

export const BACKLOG_ITEMS: BacklogItemMeta[] = [
  {
    id: 'voice-ai-launch',
    title: 'Голосовой AI-администратор — запуск',
    summary:
      'Страницы /voice и /en/voice, демо звонка, форма, source: voice, sitemap и меню. Услуга продаётся как пилот и внедрение.',
    status: 'done',
    type: 'feature',
    tags: ['voice', 'billing'],
    priority: 'P0',
    source: { doc: BACKLOG_SOURCE, h2: 'Голосовой AI-администратор — запуск' },
  },
  {
    id: 'voice-ai-pilot',
    title: 'Голосовой AI-администратор — пилот',
    summary:
      '3–5 интервью, ручной пилот на одном номере, замер задержки и решение о судьбе направления.',
    status: 'in_progress',
    type: 'ops',
    tags: ['voice'],
    priority: 'P0',
    source: { doc: BACKLOG_SOURCE, h2: 'Голосовой AI-администратор — пилот' },
  },
  {
    id: 'aeo-agent',
    title: 'AEO-агент — аудит и отчёт',
    summary:
      'Аудит сайта по пяти осям, оценка 0–100, Client/Tech Ops, план правок, PDF и повторный запуск.',
    status: 'done',
    type: 'feature',
    tags: ['aeo', 'agents', 'frontend'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO-агент — аудит и отчёт' },
  },
  {
    id: 'integrations-p0',
    title: 'Интеграции P0 — слоты, календарь, WhatsApp',
    summary:
      'Слоты → календарь (занятость и запись) → WhatsApp Business API. Порядок важен: без слотов календарь врёт.',
    status: 'todo',
    type: 'feature',
    tags: ['integrations', 'agents'],
    priority: 'P0',
    source: { doc: BACKLOG_SOURCE, h2: 'Интеграции P0 — слоты, календарь, WhatsApp' },
  },
  {
    id: 'concierge-self-serve',
    title: 'Self-serve онбординг и оплата',
    summary:
      'Онбординг и оплата тарифов без ручной активации; ворота для маркетплейса.',
    status: 'todo',
    type: 'feature',
    tags: ['billing', 'agents'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Self-serve онбординг и оплата' },
  },
  {
    id: 'dashboard-metrics',
    title: 'Метрики кабинета и остановка лимита',
    summary:
      'Метрики по диалогам и заявкам, понятная остановка лимита и остаток квоты.',
    status: 'todo',
    type: 'feature',
    tags: ['dashboard', 'billing'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Метрики кабинета и остановка лимита' },
  },
  {
    id: 'content-cases',
    title: 'Кейсы после первых пилотов',
    summary:
      'Обновить кейсы после первых платных пилотов: что было, что сделали, измеримый результат.',
    status: 'todo',
    type: 'ops',
    tags: ['content'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Кейсы после первых пилотов' },
  },
  {
    id: 'security-audit',
    title: 'Security audit — оставшиеся пункты',
    summary:
      'Закрыть оставшиеся пункты SECURITY_AUDIT: секреты, доступы и публичные поверхности.',
    status: 'todo',
    type: 'debt',
    tags: ['infra'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Security audit — оставшиеся пункты' },
  },
  {
    id: 'architecture-census',
    title: 'Census архитектуры',
    summary:
      'Детерминированный census ARCHITECTURE.md; CI падает на расхождении цифр.',
    status: 'todo',
    type: 'debt',
    tags: ['infra', 'docs'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Census архитектуры' },
  },
  {
    id: 'agentic-affiliate',
    title: 'Agentic Affiliate Network',
    summary:
      'Гипотеза: бесплатный консьерж в обмен на рекомендации партнёров и комиссию с сделки; есть ворота.',
    status: 'icebox',
    type: 'research',
    tags: ['marketplace', 'agents'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Agentic Affiliate Network' },
  },
  {
    id: 'voice-self-serve',
    title: 'Голосовой бот как self-serve',
    summary:
      'Массовый self-serve голосовой бот после подтверждения спроса на пилотах.',
    status: 'icebox',
    type: 'feature',
    tags: ['voice', 'billing'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Голосовой бот как self-serve' },
  },
  {
    id: 'crm-pms',
    title: 'CRM и PMS-интеграции',
    summary:
      '1С, iiko, Exely и вертикальные CRM — после пяти платящих клиентов и конкретного запроса.',
    status: 'icebox',
    type: 'feature',
    tags: ['integrations'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'CRM и PMS-интеграции' },
  },
  {
    id: 'voice-localization-ka',
    title: 'Грузинская локализация /voice',
    summary:
      'Грузинская локализация /voice после подтверждения спроса; английская версия уже есть.',
    status: 'icebox',
    type: 'feature',
    tags: ['voice', 'content'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Грузинская локализация `/voice`' },
  },
  {
    id: 'agent-marketplace',
    title: 'Agent Marketplace — Phase 5',
    summary:
      'Витрина агентов, API/MCP и подписки; ворота: 10+ платящих, внешний API, биллинг.',
    status: 'icebox',
    type: 'feature',
    tags: ['marketplace', 'agents', 'billing'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Agent Marketplace — Phase 5' },
  },
  {
    id: 'hr-hunter',
    title: 'HR Hunter — боевой пайплайн (Phase 2)',
    summary:
      'Демо HR Hunter готово; нет генерации, фильтра очереди и per-account источника проспектов.',
    status: 'todo',
    type: 'feature',
    tags: ['agents', 'marketplace'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'HR Hunter — боевой пайплайн (Phase 2)' },
  },
  {
    id: 'dashboard-analytics',
    title: 'Клиентская аналитика — Phase 3',
    summary:
      'Lead scoring, воронка Scanned→Deal и KPI «стоимость API против лидов»; нужны account_id и ответы.',
    status: 'todo',
    type: 'feature',
    tags: ['dashboard'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Клиентская аналитика — Phase 3' },
  },
];
