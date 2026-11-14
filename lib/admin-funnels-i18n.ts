import type {
  FunnelId,
  FunnelWindow,
  HealthCheckId,
  HealthStatus,
  InsightSeverity,
} from '@/lib/admin/funnels/types';

/**
 * Подписи раздела «Воронки».
 *
 * Отдельный модуль, а не `lib/admin-i18n.ts`: строк здесь много, они нужны
 * одной панели и меняются вместе с ней. Так же сделано для FinOps
 * (`lib/admin-finops-i18n.ts`) — общий словарь админки не растёт от каждого
 * экрана.
 *
 * Сервер возвращает коды (`reason`, `code`, `dataGaps`), а не готовый текст:
 * это единственная причина, по которой раздел вообще может быть двуязычным —
 * цифры одинаковые, формулировки разные.
 */

type Params = Record<string, string | number>;

export interface FunnelsCopy {
  title: string;
  subtitle: string;
  storageFile: string;
  warningsTitle: string;
  loading: string;
  errorTitle: string;
  retry: string;
  refresh: string;
  windowAria: string;
  windowLabels: Record<FunnelWindow, string>;
  emptyTitle: string;
  emptyHint: string;
  noData: string;
  more: (count: string) => string;
  card: {
    entries: string;
    success: string;
    inFlight: string;
    stages: string;
    signals: string;
    open: string;
    close: string;
  };
  funnelTitles: Record<FunnelId, string>;
  funnelDescriptions: Record<FunnelId, string>;
  stageLabels: Record<string, string>;
  stage: {
    ofEntry: (percent: string) => string;
    loss: (count: string, percent: string) => string;
    median: (hours: string) => string;
    stuck: (count: string) => string;
    money: (value: string) => string;
    notTracked: string;
    start: string;
    noLoss: string;
  };
  bottlenecks: {
    title: string;
    empty: string;
    loss: (count: string, percent: string) => string;
    stuck: (count: string) => string;
    open: string;
  };
  health: {
    title: string;
    hint: string;
    statuses: Record<HealthStatus, string>;
    checks: Record<HealthCheckId, string>;
    reasons: Record<string, string | ((params: Params) => string)>;
  };
  insights: {
    title: string;
    empty: string;
    severities: Record<InsightSeverity, string>;
    codes: Record<string, (params: Params) => string>;
    actions: Record<string, string>;
  };
  fulfillment: {
    title: string;
    hint: string;
    empty: string;
    mark: string;
    marking: string;
    marked: string;
    failed: string;
    paidAt: string;
    amount: string;
  };
  dataGaps: { title: string; codes: Record<string, string> };
  products: { title: string; entries: string; success: string; empty: string };
}

const RU: FunnelsCopy = {
  title: 'Воронки',
  subtitle:
    'Путь клиента и агента от входа до продукта: AEO-аудит, подписка, агенты, проекты, x402. Только счётчики, деньги и состояние контура — без email и телефонов.',
  storageFile: 'Файловый режим: часть источников читается не из Supabase.',
  warningsTitle: 'Источники прочитаны не полностью',
  loading: 'Считаем воронки…',
  errorTitle: 'Не удалось прочитать воронки',
  retry: 'Повторить',
  refresh: 'Обновить',
  windowAria: 'Окно воронки',
  windowLabels: { 7: '7 дней', 30: '30 дней', 90: '90 дней' },
  emptyTitle: 'Данных пока нет',
  emptyHint: 'Воронка покажет этапы, когда в окне появятся первые записи.',
  noData: 'нет данных',
  more: (count) => `ещё ${count}`,
  card: {
    entries: 'вошло',
    success: 'успех',
    inFlight: 'в работе',
    stages: 'Этапы',
    signals: 'Сигналы',
    open: 'Открыть',
    close: 'Свернуть',
  },
  funnelTitles: {
    'aeo-audit': 'AEO-аудит',
    'widget-subscription': 'Подписка на виджет',
    'marketplace-agent': 'Агенты',
    'project-impl': 'Внедрение',
    'x402-payments': 'Оплата агентов (x402)',
  },
  funnelDescriptions: {
    'aeo-audit': 'Гостевой счёт: начал чекаут → оплатил → получил письмо → аудит выдан.',
    'widget-subscription': 'Кабинет: регистрация → база знаний → первый диалог → платный план.',
    'marketplace-agent': 'Заказ агента → оплата → доступ → первый успешный прогон.',
    'project-impl': 'Проект: создан → в работе → выигран → сдан.',
    'x402-payments': '402 выдан → подпись предъявлена → settle прошёл → транзакция записана.',
  },
  stageLabels: {
    'checkout-started': 'Чекаут начат',
    'checkout-paid': 'Оплачено',
    'email-sent': 'Письмо ушло',
    'audit-fulfilled': 'Аудит выдан',
    registered: 'Регистрация',
    'knowledge-loaded': 'База знаний',
    'first-dialog': 'Первый диалог',
    'subscription-paid': 'Платный план',
    'order-requested': 'Заказ создан',
    'order-paid': 'Заказ оплачен',
    'access-granted': 'Доступ выдан',
    'first-agent-run': 'Первый прогон',
    'project-created': 'Проект создан',
    'project-in-progress': 'В работе',
    'project-won': 'Выигран',
    'project-delivered': 'Сдан',
    'payment-presented': 'Оплата предъявлена',
    'challenge-issued': '402 выдан',
    'challenge-signed': 'Подпись предъявлена',
    settled: 'Settle прошёл',
    'tx-recorded': 'Транзакция записана',
  },
  stage: {
    ofEntry: (percent) => `${percent} от входа`,
    loss: (count, percent) => `−${count} · ${percent}`,
    median: (hours) => `медиана ${hours}`,
    stuck: (count) => `${count} висят`,
    money: (value) => value,
    notTracked: 'не измеряется',
    start: 'начало воронки',
    noLoss: 'потерь нет',
  },
  bottlenecks: {
    title: 'Где теряем',
    empty: 'Потерь на этапах нет',
    loss: (count, percent) => `${count} не дошли (${percent})`,
    stuck: (count) => `${count} висят сверх SLA`,
    open: 'Открыть счета',
  },
  health: {
    title: 'Техническое здоровье',
    hint: 'По фактам из базы: пинги не выполняются, поэтому «нет данных» — не «всё хорошо».',
    statuses: {
      ok: 'норма',
      warn: 'внимание',
      down: 'сбой',
      unknown: 'нет данных',
    },
    checks: {
      blockbee: 'BlockBee',
      resend: 'Resend',
      'cron-email': 'Свип писем',
      supabase: 'Чтение БД',
    },
    reasons: {
      ok: 'в пределах нормы',
      'not-configured': 'ключ не задан — контур выключен',
      'no-sessions': 'счетов пока нет',
      'no-paid-history': 'оплат ещё не было — судить не о чем',
      'stale-payments': (p) =>
        `последняя оплата ${p.hours} ч назад, ${p.openCount} счетов висят`,
      'open-sessions': (p) => `${p.count} счетов открыты больше 2 часов`,
      backlog: (p) => `${p.count} писем не ушло, старейшее ${p.oldestHours} ч`,
      'backlog-and-errors': (p) => `${p.count} писем в долге, ошибок ${p.errors}`,
      'send-errors': (p) => `ошибок отправки: ${p.errors}`,
      'no-sends': 'оплаты есть, писем нет',
      'backlog-not-drained': (p) => `свип не добрал ${p.count} писем`,
      'file-mode': 'файловый режим — часть данных не из БД',
      'read-warnings': (p) => `не прочитано источников: ${p.count}`,
    },
  },
  insights: {
    title: 'Сигналы',
    empty: 'Сигналов нет: конверсия и контур в пределах нормы.',
    severities: { critical: 'критично', warning: 'внимание', info: 'к сведению' },
    codes: {
      'stuck-checkout': (p) => `${p.count} счетов висят больше 2 ч (старейший ${p.oldestHours} ч)`,
      'payment-silent': (p) => `оплат нет ${p.hours} ч при ${p.openCount} открытых счетах — проверьте контур`,
      'paid-not-fulfilled': (p) =>
        `${p.count} оплачено, но не выдано; старейшее ${p.oldestHours} ч при SLA ${p.slaHours} ч`,
      'email-backlog': (p) => `${p.count} писем не ушло; старейшее ${p.oldestHours} ч`,
      'lead-source-silent': (p) => `источник «${p.source}» замолчал: было ${p.prev7} за прошлую неделю`,
      'conversion-drop': (p) =>
        `конверсия ${p.currentPct}% против ${p.previousPct}% неделей раньше (${p.started} входов)`,
      'identity-gap': (p) =>
        `${p.withoutEmail} из ${p.total} заявок с форм, где email ожидается, — без него (${p.sharePct}%); часть воронки не сшивается`,
      'project-delivery-sla': (p) =>
        `${p.count} проектов выиграны, но не сданы; старейший ${p.oldestDays} дн`,
      'x402-settle-failing': (p) =>
        `x402: ${p.failed} отказов за 24 ч при ${p.settled} успешных — проверьте фасилитатор и обработчик`,
      'x402-silent': (p) =>
        `x402: отказы есть, но settle не проходил ${p.hours} ч — проверьте контур`,
    },
    actions: {
      funnels: 'Открыть воронку',
      payments: 'Открыть платежи',
      leads: 'Открыть заявки',
      projects: 'Открыть проекты',
      agents: 'Открыть агентов',
    },
  },
  fulfillment: {
    title: 'Оплачено, но не выдано',
    hint: 'SLA обещания — 48 часов. Отметка ставит оператор после сдачи аудита; кто и когда — в журнале действий.',
    empty: 'Все оплаченные заказы выданы.',
    mark: 'Отметить',
    marking: 'Отмечаем…',
    marked: 'Отмечено',
    failed: 'Не удалось отметить',
    paidAt: 'оплачено',
    amount: 'сумма',
  },
  dataGaps: {
    title: 'Пробелы данных',
    codes: {
      'aeo-audit-not-persisted': 'Аудит до чекаута не сохраняется — воронка начинается со счёта',
      'aeo-fulfillment-manual': 'Выдача аудита отмечается вручную',
      'aeo-underpaid':
        'Недоплаченные AEO-счета: деньги получены частично и не закрываются отметкой выдачи',
      'subscription-mrr-not-payments': 'Деньги подписки — MRR по плану, а не сумма из книги платежей',
      'marketplace-manual-grants-excluded': 'Ручные выдачи без заказа не входят в когорту',
      'marketplace-run-attribution': 'Прогон учитывается только с атрибуцией marketplace',
      'projects-not-linked-to-leads': 'Проект не связан с заявкой — склейка по человеку невозможна',
      'x402-funnel-since-128':
        'Воронка измеряется с миграции 128: строки до неё не имеют request_id и в когорту не входят',
      'x402-request-id-missing':
        'У части челленджей нет request_id — связка с платежом не сходится, они считаются потерей',
      'x402-verify-failures-not-logged':
        'Отказы verify не попадают в журнал платежей — видны только как подписанный челлендж без settle',
      'x402-no-buyer-identity':
        'Идентичности агента нет: плательщик — кошелёк, у отказа адреса может не быть',
      'unlinked-identities': 'Часть строк без личности не попала в счётчики',
      'missing-timestamps': 'Часть строк без времени входа исключена',
      'empty-window': 'В окне нет записей',
      'partial-sources': 'Часть источников не прочитана — цифры неполные',
    },
  },
  products: {
    title: 'По продуктам',
    entries: 'заказов',
    success: 'успех',
    empty: 'Заказов пока нет',
  },
};

const EN: FunnelsCopy = {
  title: 'Funnels',
  subtitle:
    'The path of a customer and an agent from entry to product: AEO audit, subscription, agents, projects, x402. Counters, money and pipeline health only — no email or phone numbers.',
  storageFile: 'File mode: some sources are not read from Supabase.',
  warningsTitle: 'Sources were not fully read',
  loading: 'Computing funnels…',
  errorTitle: 'Could not read the funnels',
  retry: 'Retry',
  refresh: 'Refresh',
  windowAria: 'Funnel window',
  windowLabels: { 7: '7 days', 30: '30 days', 90: '90 days' },
  emptyTitle: 'No data yet',
  emptyHint: 'The funnel will show stages once the window has its first records.',
  noData: 'no data',
  more: (count) => `+${count} more`,
  card: {
    entries: 'entered',
    success: 'success',
    inFlight: 'in flight',
    stages: 'Stages',
    signals: 'Signals',
    open: 'Open',
    close: 'Close',
  },
  funnelTitles: {
    'aeo-audit': 'AEO audit',
    'widget-subscription': 'Widget subscription',
    'marketplace-agent': 'Agents',
    'project-impl': 'Implementation',
    'x402-payments': 'Agent payments (x402)',
  },
  funnelDescriptions: {
    'aeo-audit': 'Guest checkout: started → paid → email sent → audit delivered.',
    'widget-subscription': 'Cabinet: signup → knowledge base → first dialog → paid plan.',
    'marketplace-agent': 'Agent order → payment → access → first successful run.',
    'project-impl': 'Project: created → in progress → won → delivered.',
    'x402-payments': '402 issued → signature presented → settled → transaction recorded.',
  },
  stageLabels: {
    'checkout-started': 'Checkout started',
    'checkout-paid': 'Paid',
    'email-sent': 'Email sent',
    'audit-fulfilled': 'Audit delivered',
    registered: 'Signup',
    'knowledge-loaded': 'Knowledge base',
    'first-dialog': 'First dialog',
    'subscription-paid': 'Paid plan',
    'order-requested': 'Order created',
    'order-paid': 'Order paid',
    'access-granted': 'Access granted',
    'first-agent-run': 'First run',
    'project-created': 'Project created',
    'project-in-progress': 'In progress',
    'project-won': 'Won',
    'project-delivered': 'Delivered',
    'payment-presented': 'Payment presented',
    'challenge-issued': '402 issued',
    'challenge-signed': 'Signature presented',
    settled: 'Settled',
    'tx-recorded': 'Transaction recorded',
  },
  stage: {
    ofEntry: (percent) => `${percent} of entry`,
    loss: (count, percent) => `−${count} · ${percent}`,
    median: (hours) => `median ${hours}`,
    stuck: (count) => `${count} stuck`,
    money: (value) => value,
    notTracked: 'not tracked',
    start: 'start of the funnel',
    noLoss: 'no loss',
  },
  bottlenecks: {
    title: 'Where we lose',
    empty: 'No stage losses',
    loss: (count, percent) => `${count} did not proceed (${percent})`,
    stuck: (count) => `${count} past SLA`,
    open: 'Open invoices',
  },
  health: {
    title: 'Technical health',
    hint: 'Derived from database facts: no pings, so “no data” is not “all good”.',
    statuses: { ok: 'ok', warn: 'attention', down: 'down', unknown: 'no data' },
    checks: {
      blockbee: 'BlockBee',
      resend: 'Resend',
      'cron-email': 'Email sweep',
      supabase: 'Database reads',
    },
    reasons: {
      ok: 'within normal',
      'not-configured': 'no key — the circuit is off',
      'no-sessions': 'no invoices yet',
      'no-paid-history': 'no payments yet — nothing to judge',
      'stale-payments': (p) => `last payment ${p.hours}h ago, ${p.openCount} invoices waiting`,
      'open-sessions': (p) => `${p.count} invoices open longer than 2 hours`,
      backlog: (p) => `${p.count} emails unsent, oldest ${p.oldestHours}h`,
      'backlog-and-errors': (p) => `${p.count} emails overdue, ${p.errors} errors`,
      'send-errors': (p) => `send errors: ${p.errors}`,
      'no-sends': 'payments exist, no emails sent',
      'backlog-not-drained': (p) => `sweep did not drain ${p.count} emails`,
      'file-mode': 'file mode — some data is not from the database',
      'read-warnings': (p) => `sources not read: ${p.count}`,
    },
  },
  insights: {
    title: 'Signals',
    empty: 'No signals: conversion and the payment circuit are within normal.',
    severities: { critical: 'critical', warning: 'attention', info: 'for info' },
    codes: {
      'stuck-checkout': (p) => `${p.count} invoices stuck over 2h (oldest ${p.oldestHours}h)`,
      'payment-silent': (p) => `no payments for ${p.hours}h with ${p.openCount} open invoices — check the circuit`,
      'paid-not-fulfilled': (p) =>
        `${p.count} paid but not delivered; oldest ${p.oldestHours}h against a ${p.slaHours}h SLA`,
      'email-backlog': (p) => `${p.count} emails unsent; oldest ${p.oldestHours}h`,
      'lead-source-silent': (p) => `source “${p.source}” went silent: ${p.prev7} last week`,
      'conversion-drop': (p) =>
        `conversion ${p.currentPct}% vs ${p.previousPct}% a week earlier (${p.started} entries)`,
      'identity-gap': (p) =>
        `${p.withoutEmail} of ${p.total} leads from email-collecting forms lack it (${p.sharePct}%); part of the funnel cannot be joined`,
      'project-delivery-sla': (p) =>
        `${p.count} projects won but not delivered; oldest ${p.oldestDays} days`,
      'x402-settle-failing': (p) =>
        `x402: ${p.failed} failures in 24h with ${p.settled} succeeded — check the facilitator and handler`,
      'x402-silent': (p) =>
        `x402: failures exist but no settle for ${p.hours}h — check the circuit`,
    },
    actions: {
      funnels: 'Open funnels',
      payments: 'Open payments',
      leads: 'Open leads',
      projects: 'Open projects',
      agents: 'Open agents',
    },
  },
  fulfillment: {
    title: 'Paid but not delivered',
    hint: 'The promise is 48 hours. The operator marks it after delivery; who and when is in the action log.',
    empty: 'Every paid order has been delivered.',
    mark: 'Mark',
    marking: 'Marking…',
    marked: 'Marked',
    failed: 'Could not mark',
    paidAt: 'paid',
    amount: 'amount',
  },
  dataGaps: {
    title: 'Data gaps',
    codes: {
      'aeo-audit-not-persisted': 'The pre-checkout audit is not persisted — the funnel starts at the invoice',
      'aeo-fulfillment-manual': 'Audit delivery is marked manually',
      'aeo-underpaid': 'Underpaid AEO invoices: money arrived in part and cannot be closed by delivery marking',
      'subscription-mrr-not-payments': 'Subscription money is plan MRR, not the payment book',
      'marketplace-manual-grants-excluded': 'Manual grants without an order are outside the cohort',
      'marketplace-run-attribution': 'Runs count only with marketplace attribution',
      'projects-not-linked-to-leads': 'A project is not linked to a lead — no person-level join',
      'x402-funnel-since-128':
        'The funnel starts at migration 128: earlier rows have no request_id and are outside the cohort',
      'x402-request-id-missing':
        'Some challenges have no request_id — the link to the payment is missing and counts as a loss',
      'x402-verify-failures-not-logged':
        'Verify failures are not journalled — only a signed challenge without settle is visible',
      'x402-no-buyer-identity':
        'No agent identity: the payer is a wallet, and a failed attempt may have no address',
      'unlinked-identities': 'Some rows had no identity and were not counted',
      'missing-timestamps': 'Some rows had no entry time and were excluded',
      'empty-window': 'No records in the window',
      'partial-sources': 'Some sources were not read — numbers are incomplete',
    },
  },
  products: {
    title: 'By product',
    entries: 'orders',
    success: 'success',
    empty: 'No orders yet',
  },
};

export const ADMIN_FUNNELS_RU = RU;
export const ADMIN_FUNNELS_EN = EN;
