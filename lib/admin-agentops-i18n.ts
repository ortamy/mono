/**
 * Тексты вкладки «AgentOps» (дашборд B2A).
 *
 * Отдельный модуль, как `lib/admin-i18n-datasets.ts`: основной словарь админки
 * уже 7 000 строк, и продуктовая панель не должна раздувать его ещё на сотню.
 * Оба языка обязательны — это тип, а не пожелание.
 */

export interface AdminAgentOpsMessages {
  heading: string;
  subtitle: string;
  projectLabel: string;
  periodAria: string;
  period7: string;
  period30: string;
  period90: string;

  loading: string;
  empty: string;
  emptyHint: string;
  unavailable: string;
  unavailableHint: string;
  truncated: string;

  calls: string;
  successRate: string;
  errors: string;
  p95: string;
  settled: string;
  uniqueAgents: string;
  identityCoverage: string;

  dailyTitle: string;
  dailySubtitle: string;
  successLegend: string;
  errorLegend: string;

  agentsTitle: string;
  agentsSubtitle: string;
  agentsEmpty: string;
  unknownAgent: string;
  shareLabel: string;
  callsLabel: string;
  errorsLabel: string;
  latencyLabel: string;
  revenueLabel: string;

  failuresTitle: string;
  failuresSubtitle: string;
  failuresEmpty: string;

  recentTitle: string;
  recentSubtitle: string;
  recentEmpty: string;
  colTime: string;
  colRoute: string;
  colStatus: string;
  colAgent: string;
  colLatency: string;
  colPayment: string;

  tierVerified: string;
  tierClaimed: string;
  tierInferred: string;
  tierUnknown: string;

  paymentSettled: string;
  paymentRequired: string;
  paymentFailed: string;
  paymentNone: string;

  updated: (time: string) => string;
  coverageHint: string;

  overviewTab: string;
  requestsTab: string;
  exportSummary: string;
  pdfReport: string;

  requests: {
    title: string;
    subtitle: string;
    filterAgent: string;
    filterStatus: string;
    filterDecline: string;
    filterRoute: string;
    routePlaceholder: string;
    allAgents: string;
    allStatuses: string;
    allDeclines: string;
    apply: string;
    reset: string;
    empty: string;
    loading: string;
    exportCsv: string;
    prev: string;
    next: string;
    pageOf: (from: number, to: number, total: number) => string;
    colTime: string;
    colRoute: string;
    colStatus: string;
    colAgent: string;
    colLatency: string;
    colPayment: string;
    openAgent: string;
  };

  passport: {
    back: string;
    title: string;
    subtitle: string;
    evidence: string;
    identityKey: string;
    firstSeen: string;
    lastSeen: string;
    claims: string;
    noClaims: string;
    routesTitle: string;
    routesEmpty: string;
    recentTitle: string;
    recentEmpty: string;
    exportCsv: string;
    notFound: string;
    unknownHint: string;
  };
}

export const ADMIN_AGENTOPS_RU: AdminAgentOpsMessages = {
  heading: 'AgentOps',
  subtitle:
    'Кто из AI-агентов вызывает API, где запросы ломаются и сколько агенты приносят. Источник — события проекта, а не догадки по кошелькам.',
  projectLabel: 'Проект',
  periodAria: 'Период дашборда',
  period7: '7 дней',
  period30: '30 дней',
  period90: '90 дней',

  loading: 'Загружаем события…',
  empty: 'Событий пока нет',
  emptyHint:
    'Дашборд оживёт после первого вызова API с ключом ingest. Для mono-main это любой платный вызов x402-эндпоинта.',
  unavailable: 'Хранилище AgentOps недоступно',
  unavailableHint:
    'Supabase не настроен или миграции 130/131 ещё не применены. Это не «ноль событий», а отсутствие источника.',
  truncated: 'показаны не все события: достигнут потолок выборки',

  calls: 'Вызовы',
  successRate: 'Успешные',
  errors: 'Ошибки',
  p95: 'p95',
  settled: 'Оплачено, USDC',
  uniqueAgents: 'Агенты',
  identityCoverage: 'Identity',

  dailyTitle: 'Трафик и ошибки по дням',
  dailySubtitle: 'Вызовы и отказы за выбранный период; деньги — только по settled.',
  successLegend: 'Успешные',
  errorLegend: 'Ошибки',

  agentsTitle: 'Топ агентов',
  agentsSubtitle:
    'Группировка по доказанной identity. «Unknown agent» — трафик без заголовков X-Agent-*; он всегда в списке, чтобы доли сходились.',
  agentsEmpty: 'Identity пока не заявлена ни одним агентом',
  unknownAgent: 'Unknown agent',
  shareLabel: 'доля',
  callsLabel: 'вызовов',
  errorsLabel: 'ошибок',
  latencyLabel: 'p95',
  revenueLabel: 'USDC',

  failuresTitle: 'Причины отказов',
  failuresSubtitle: 'Нормализованные классы. Клик по строке — фильтр в «Запросах» появится в Phase 2.',
  failuresEmpty: 'Отказов за период нет',

  recentTitle: 'Последние запросы',
  recentSubtitle: 'Свежие события выбранного проекта: маршрут, статус, агент и оплата.',
  recentEmpty: 'Запросов за период нет',
  colTime: 'Время',
  colRoute: 'Маршрут',
  colStatus: 'Статус',
  colAgent: 'Агент',
  colLatency: 'Latency',
  colPayment: 'Оплата',

  tierVerified: 'Проверен',
  tierClaimed: 'Заявлен',
  tierInferred: 'Выведен',
  tierUnknown: 'Неизвестен',

  paymentSettled: 'оплачен',
  paymentRequired: '402',
  paymentFailed: 'не прошёл',
  paymentNone: '—',

  updated: (time) => `обновлено ${time}`,
  coverageHint:
    'Покрытие identity — доля вызовов с заголовками агента. Проверенных (кошелёк/подпись) пока 0: это Phase 4.',

  overviewTab: 'Обзор',
  requestsTab: 'Запросы',
  exportSummary: 'Экспорт CSV',
  pdfReport: 'PDF-отчёт',

  requests: {
    title: 'Запросы',
    subtitle: 'Каждый вызов с фильтрами: кто, куда, с каким статусом и оплатой.',
    filterAgent: 'Агент',
    filterStatus: 'Статус',
    filterDecline: 'Причина',
    filterRoute: 'Маршрут',
    routePlaceholder: 'например /v1/search',
    allAgents: 'Все агенты',
    allStatuses: 'Все статусы',
    allDeclines: 'Все причины',
    apply: 'Применить',
    reset: 'Сбросить',
    empty: 'Запросов по фильтрам нет',
    loading: 'Загружаем запросы…',
    exportCsv: 'Экспорт CSV',
    prev: 'Назад',
    next: 'Вперёд',
    pageOf: (from, to, total) => `${from}–${to} из ${total}`,
    colTime: 'Время',
    colRoute: 'Маршрут',
    colStatus: 'Статус',
    colAgent: 'Агент',
    colLatency: 'Latency',
    colPayment: 'Оплата',
    openAgent: 'Открыть',
  },

  passport: {
    back: 'Назад',
    title: 'Паспорт агента',
    subtitle: 'Доказательства identity, маршруты и деньги одного агента.',
    evidence: 'Доказательства',
    identityKey: 'Ключ identity',
    firstSeen: 'Первый визит',
    lastSeen: 'Последний визит',
    claims: 'Заявленные поля',
    noClaims: 'Агент не присылал identity-полей',
    routesTitle: 'Маршруты',
    routesEmpty: 'Маршрутов нет',
    recentTitle: 'Последние запросы',
    recentEmpty: 'Запросов нет',
    exportCsv: 'Экспорт CSV',
    notFound: 'Агент не найден',
    unknownHint:
      'Это трафик без заголовков X-Agent-*: имя и оператор неизвестны, поэтому и доказательств нет.',
  },
};

export const ADMIN_AGENTOPS_EN: AdminAgentOpsMessages = {
  heading: 'AgentOps',
  subtitle:
    'Which AI agents call the API, where requests break and how much agents bring in. The source is project events, not guesses from wallets.',
  projectLabel: 'Project',
  periodAria: 'Dashboard period',
  period7: '7 days',
  period30: '30 days',
  period90: '90 days',

  loading: 'Loading events…',
  empty: 'No events yet',
  emptyHint:
    'The dashboard comes alive after the first API call with an ingest key. For mono-main that is any paid call to the x402 endpoint.',
  unavailable: 'AgentOps storage is unavailable',
  unavailableHint:
    'Supabase is not configured or migrations 130/131 are not applied. This is not “zero events”, it is a missing source.',
  truncated: 'not all events shown: the read cap was reached',

  calls: 'Calls',
  successRate: 'Success',
  errors: 'Errors',
  p95: 'p95',
  settled: 'Settled, USDC',
  uniqueAgents: 'Agents',
  identityCoverage: 'Identity',

  dailyTitle: 'Traffic and errors by day',
  dailySubtitle: 'Calls and failures for the period; money counts settled only.',
  successLegend: 'Success',
  errorLegend: 'Errors',

  agentsTitle: 'Top agents',
  agentsSubtitle:
    'Grouped by proven identity. “Unknown agent” is traffic without X-Agent-* headers; it is always listed so the shares add up.',
  agentsEmpty: 'No agent has declared identity yet',
  unknownAgent: 'Unknown agent',
  shareLabel: 'share',
  callsLabel: 'calls',
  errorsLabel: 'errors',
  latencyLabel: 'p95',
  revenueLabel: 'USDC',

  failuresTitle: 'Failure reasons',
  failuresSubtitle: 'Normalised classes. Click-to-filter in Requests arrives in Phase 2.',
  failuresEmpty: 'No failures in the period',

  recentTitle: 'Recent requests',
  recentSubtitle: 'Latest events of the selected project: route, status, agent and payment.',
  recentEmpty: 'No requests in the period',
  colTime: 'Time',
  colRoute: 'Route',
  colStatus: 'Status',
  colAgent: 'Agent',
  colLatency: 'Latency',
  colPayment: 'Payment',

  tierVerified: 'Verified',
  tierClaimed: 'Claimed',
  tierInferred: 'Inferred',
  tierUnknown: 'Unknown',

  paymentSettled: 'settled',
  paymentRequired: '402',
  paymentFailed: 'failed',
  paymentNone: '—',

  updated: (time) => `updated ${time}`,
  coverageHint:
    'Identity coverage is the share of calls with agent headers. Verified ones (wallet/signature) are still 0: that is Phase 4.',

  overviewTab: 'Overview',
  requestsTab: 'Requests',
  exportSummary: 'Export CSV',
  pdfReport: 'PDF report',

  requests: {
    title: 'Requests',
    subtitle: 'Every call with filters: who, where, with which status and payment.',
    filterAgent: 'Agent',
    filterStatus: 'Status',
    filterDecline: 'Reason',
    filterRoute: 'Route',
    routePlaceholder: 'e.g. /v1/search',
    allAgents: 'All agents',
    allStatuses: 'All statuses',
    allDeclines: 'All reasons',
    apply: 'Apply',
    reset: 'Reset',
    empty: 'No requests match the filters',
    loading: 'Loading requests…',
    exportCsv: 'Export CSV',
    prev: 'Prev',
    next: 'Next',
    pageOf: (from, to, total) => `${from}–${to} of ${total}`,
    colTime: 'Time',
    colRoute: 'Route',
    colStatus: 'Status',
    colAgent: 'Agent',
    colLatency: 'Latency',
    colPayment: 'Payment',
    openAgent: 'Open',
  },

  passport: {
    back: 'Back',
    title: 'Agent passport',
    subtitle: 'Identity evidence, routes and money for a single agent.',
    evidence: 'Evidence',
    identityKey: 'Identity key',
    firstSeen: 'First seen',
    lastSeen: 'Last seen',
    claims: 'Claimed fields',
    noClaims: 'This agent sent no identity fields',
    routesTitle: 'Routes',
    routesEmpty: 'No routes',
    recentTitle: 'Recent requests',
    recentEmpty: 'No requests',
    exportCsv: 'Export CSV',
    notFound: 'Agent not found',
    unknownHint:
      'This is traffic without X-Agent-* headers: name and operator are unknown, so there is no evidence to show.',
  },
};
