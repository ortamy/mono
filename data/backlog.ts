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
export const BACKLOG_UPDATED_AT = '2026-11-13';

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
    id: 'aeo-order-fulfilled',
    title: 'AEO: закрывать заказ после отчёта',
    summary:
      'После completed-отчёта ставить orders.status=fulfilled и показывать account_id/order_id в админском отчёте.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'billing', 'dashboard'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: закрывать заказ после отчёта' },
  },
  {
    id: 'aeo-email-retry',
    title: 'AEO: повтор письма «отчёт готов»',
    summary:
      'Cron или кнопка для completed-отчётов с notified_at IS NULL: Resend мог упасть, клиент не получил ссылку.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'infra'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: повтор письма «отчёт готов»' },
  },
  {
    id: 'aeo-comp-grant-request',
    title: 'AEO: заявка для комп-доступа без заказа',
    summary:
      'Ручная выдача без order_id сейчас не может создать заявку; решить, нужен ли отдельный путь для комп-доступов.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'billing'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: заявка для комп-доступа без заказа' },
  },
  {
    id: 'aeo-multimodel-sov',
    title: 'AEO: мульти-модельный Share of Voice',
    summary:
      '4 модели × 5 промптов, конкурентный SoV, единый движок видимости и блок в UI/PDF.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: мульти-модельный Share of Voice' },
  },
  {
    id: 'aeo-zip-package',
    title: 'AEO: ZIP-пакет файлов',
    summary:
      'llms.txt, jsonld.json, README.txt и checks.csv одним архивом с manifest и sha256; только для Agent OS.',
    status: 'icebox',
    type: 'feature',
    tags: ['aeo', 'marketplace'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: ZIP-пакет файлов' },
  },
  {
    id: 'aeo-vertical-checks',
    title: 'AEO: вертикальные проверки',
    summary:
      'Legal первым, E-commerce после page-level скана: отраслевые проверки, профили рубрики и бенчмарк.',
    status: 'icebox',
    type: 'feature',
    tags: ['aeo', 'marketplace'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: вертикальные проверки' },
  },
  {
    id: 'aeo-client-history',
    title: 'AEO: история и тренд в кабинете',
    summary:
      'Список отчётов и график балла по повторным покупкам вместо одной страницы последнего отчёта.',
    status: 'icebox',
    type: 'feature',
    tags: ['aeo', 'dashboard'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: история и тренд в кабинете' },
  },
  {
    id: 'aeo-multipage-scan',
    title: 'AEO: многостраничный скан',
    summary:
      'Обход 3–5 URL из sitemap и page-level проверки: нужен для E-commerce и карточек товара.',
    status: 'icebox',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'AEO: многостраничный скан' },
  },
  {
    id: 'aeo-static-export',
    title: 'Static export: исключить /api/aeo-agent',
    summary:
      'build:static падает на force-dynamic /api/aeo-agent; добавить маршрут в SERVER_ONLY_ROUTES.',
    status: 'icebox',
    type: 'debt',
    tags: ['infra', 'docs'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Static export: исключить /api/aeo-agent' },
  },
  {
    id: 'web3-prod-rollout',
    title: 'Web3 Trust Audit — прод-миграции и smoke',
    summary:
      'Применить 120/123 на проде, проверить товар, оплату и отчёт с профилем web3-trust; AEO-отчёты не должны измениться.',
    status: 'todo',
    type: 'ops',
    tags: ['aeo', 'marketplace', 'infra'],
    priority: 'P0',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — прод-миграции и smoke' },
  },
  {
    id: 'web3-paywall-ui',
    title: 'Web3 Trust Audit — пейволл и профиль в бесплатном скане',
    summary:
      'Бесплатный скан карточки идёт без профиля, пейволл есть только у B2A; нужен web3-trust и две кнопки.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'marketplace', 'frontend'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — пейволл и профиль в бесплатном скане' },
  },
  {
    id: 'web3-last-report',
    title: 'Web3 Trust Audit — «последний отчёт» по товару',
    summary:
      'Последний отчёт в кабинете не привязан к SKU: карточка Web3 может открыть AEO- или B2A-отчёт.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'dashboard'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — «последний отчёт» по товару' },
  },
  {
    id: 'web3-probe-intents',
    title: 'Web3 Trust Audit — крипто-интенты в Share of Voice',
    summary:
      'Проба видимости строит общие запросы из title/description; нужны инвесторские интенты для крипто-проекта.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — крипто-интенты в Share of Voice' },
  },
  {
    id: 'web3-marketing-links',
    title: 'Web3 Trust Audit — контент и ссылки на витрину',
    summary:
      'CTA в data/lead-gen.ts и блог ведут только на AEO; allowlist check-blog-plan разрешает одну карточку.',
    status: 'todo',
    type: 'ops',
    tags: ['aeo', 'content'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — контент и ссылки на витрину' },
  },
  {
    id: 'web3-admin-labels',
    title: 'Web3 Trust Audit — товар и профиль в админке',
    summary:
      'Карточка, модалка и отчёт в админке называют всё AEO; нужны метка профиля и человекочитаемый SKU.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'dashboard', 'marketplace'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — товар и профиль в админке' },
  },
  {
    id: 'web3-partner-offer',
    title: 'Web3 Trust Audit — партнёрская позиция',
    summary:
      'В PARTNER_OFFERS только AEO; добавить web3-trust-audit как one-time и обновить тесты партнёрки.',
    status: 'icebox',
    type: 'feature',
    tags: ['aeo', 'marketplace', 'billing'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — партнёрская позиция' },
  },
  {
    id: 'web3-specific-checks',
    title: 'Web3 Trust Audit — Web3-специфичные проверки',
    summary:
      'Базовые 24 проверки общие; следующий слой — контракт, аудит, GitHub/X/Etherscan и инвесторские сигналы.',
    status: 'icebox',
    type: 'research',
    tags: ['aeo', 'agents', 'marketplace'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Web3 Trust Audit — Web3-специфичные проверки' },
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
  {
    id: 'interactive-home-demo',
    title: 'Интерактивная демка на главной',
    summary:
      'Переключаемые сценарии на первом экране: посетитель видит, как агент находит проблему и делает работу шаг за шагом.',
    status: 'todo',
    type: 'feature',
    tags: ['frontend', 'marketplace'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Интерактивная демка на главной' },
  },
  {
    id: 'hitl-approvals',
    title: 'Human-in-the-loop — согласование перед публикацией',
    summary:
      'Агент готовит правку или черновик, человек одобряет его до публикации; очередь согласования и журнал решений.',
    status: 'todo',
    type: 'feature',
    tags: ['agents', 'dashboard'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Human-in-the-loop — согласование перед публикацией' },
  },
  {
    id: 'multichannel-content',
    title: 'Мультиканальность — один материал, разные форматы',
    summary:
      'Из одного текста агент собирает посты для Telegram и LinkedIn и письмо для email: разная длина и тон, одни факты.',
    status: 'todo',
    type: 'feature',
    tags: ['content', 'agents'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Мультиканальность — один материал, разные форматы' },
  },
  {
    id: 'stale-data-audit',
    title: 'Аудит устаревших данных',
    summary:
      'Поиск противоречий на сайте клиента: старая цена в блоге против прайса, устаревшие сроки, контакты и условия.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Аудит устаревших данных' },
  },
  {
    id: 'material-bundle',
    title: 'Сборка комплекта материалов',
    summary:
      'Из одного брифа агент собирает лендинг, письмо и FAQ, связанные по фактам, структуре и тону.',
    status: 'todo',
    type: 'feature',
    tags: ['content', 'agents', 'marketplace'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Сборка комплекта материалов' },
  },
  {
    id: 'multi-competitor-analysis',
    title: 'Мульти-конкурентный анализ — 3–5 конкурентов',
    summary:
      'Сравнивать сайт не с одним конкурентом, а с 3–5: общий балл, сильные стороны и разрыв по каждой оси.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Мульти-конкурентный анализ — 3–5 конкурентов' },
  },
  {
    id: 'citation-sources',
    title: 'Разбор источников цитирования',
    summary:
      'Показывать конкретные URL, которые нейросеть использовала в ответе: кто цитируется и почему.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'agents'],
    priority: 'P1',
    source: { doc: BACKLOG_SOURCE, h2: 'Разбор источников цитирования' },
  },
  {
    id: 'fix-templates',
    title: 'Готовые HTML/JSON-LD шаблоны правок',
    summary:
      'Готовые HTML и JSON-LD фрагменты под каждую найденную ошибку: клиент копирует код и вставляет на сайт.',
    status: 'todo',
    type: 'feature',
    tags: ['aeo', 'frontend'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Готовые HTML/JSON-LD шаблоны правок' },
  },
  {
    id: 'industry-landing-redesign',
    title: 'Редизайн отраслевых лендингов',
    summary:
      'Переписать /for-dental и /for-hotels под новые AEO-агенты: другой оффер, сценарии и доказательства.',
    status: 'todo',
    type: 'feature',
    tags: ['frontend', 'content'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Редизайн отраслевых лендингов' },
  },
  {
    id: 'white-label-reports',
    title: 'White-label отчёты для партнёров',
    summary:
      'Отчёты партнёров без логотипа mono.: свой бренд, домен и контакты в PDF и на странице результата.',
    status: 'todo',
    type: 'feature',
    tags: ['marketplace', 'billing'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'White-label отчёты для партнёров' },
  },
  {
    id: 'a2a-auto-service-station',
    title: 'A2A/B2A Auto-Service Station — Phase 13',
    summary:
      'Автосервис для ИИ-агентов: diagnose по openapi.json, оплата fix через x402 и готовые JSON-LD/llms.txt вместо подписки.',
    status: 'icebox',
    type: 'research',
    tags: ['marketplace', 'agents', 'billing'],
    priority: 'P2',
    source: { doc: BACKLOG_SOURCE, h2: 'Phase 13: A2A/B2A Auto-Service Station' },
  },
];
