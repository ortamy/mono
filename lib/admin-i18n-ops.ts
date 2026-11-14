/**
 * Подписи для операционных вкладок админки: платежи (книга заказов `orders`),
 * заявки, диалоги и карточка клиента.
 *
 * Почему отдельным модулем, а не в lib/admin-i18n.ts: тот файл описывает экраны,
 * которые были до MVP (`overview`, `clients`, `analytics`), и уже вырос до 1800
 * строк, где причины решений теряются среди строк словаря. Здесь живёт один
 * связный блок — «деньги и поддержка», — и его проще читать целиком.
 *
 * Правила подписей кнопок те же, что во всём проекте (docs/ENGINEERING_RULES.md
 * §5): максимум два слова, никаких переносов.
 */

import type {
  MarketplaceOrderKind,
  MarketplaceOrderProvider,
  MarketplaceOrderStatus,
} from './marketplace/types';
// Только тип: статус x402 живёт в изоморфном lib/admin/types.ts, чтобы роут,
// стор и словарь валидировали один и тот же список.
import type { AdminX402Status } from './admin/types';

export interface AdminOpsMessages {
  /** Вкладка «Платежи»: единая книга заказов `orders` (миграция 106). */
  payments: {
    heading: string;
    subtitle: string;
    empty: string;
    emptyHint: string;
    thDate: string;
    thClient: string;
    thProduct: string;
    thAmount: string;
    thStatus: string;
    thProvider: string;
    thNote: string;
    periodAll: string;
    period30: string;
    period90: string;
    periodAria: string;
    countLabel: (count: number) => string;
    /** «Оплачено: $N» — только фактические деньги, без заявок. */
    paidLabel: (amount: string) => string;
    /** «В работе: N» — заявки и неоплаченные счета. */
    openLabel: (count: number) => string;
    /** Срок доступа, зафиксированный в заказе: «до 12 дек 2026». */
    grantUntil: (date: string) => string;
    statuses: Record<MarketplaceOrderStatus, string>;
    kinds: Record<MarketplaceOrderKind, string>;
    providers: Record<MarketplaceOrderProvider, string>;
    /**
     * Журнал x402-платежей (`x402_payments`, миграция 126) — отдельный блок
     * под книгой заказов. Ключи с префиксом `x402`, чтобы не смешивать с
     * заказами: у них свои статусы (`success`/`failed`), а не `paid`/`refunded`.
     */
    x402Heading: string;
    x402Subtitle: string;
    x402Empty: string;
    x402EmptyHint: string;
    /** Журнал не читается: Supabase не настроен. Показывается вместо списка. */
    x402Unavailable: string;
    x402ThDate: string;
    x402ThStatus: string;
    x402ThAmount: string;
    x402ThPayer: string;
    x402ThTx: string;
    /** Подпись вместо пустого адреса плательщика. */
    x402PayerUnknown: string;
    /** Подпись вместо отсутствующего хэша (у `failed` его нет). */
    x402TxUnknown: string;
    /** Подпись причины отказа в строке `failed`. */
    x402ErrorLabel: string;
    /** «вызовов: N» — все строки журнала, и успешные, и отказы. */
    x402CountLabel: (count: number) => string;
    /** «выручка: $N.NN» — только `success`. */
    x402RevenueLabel: (amount: string) => string;
    /** «отказов: N» — `failed`: денег нет, но попытки были. */
    x402FailedLabel: (count: number) => string;
    x402Statuses: Record<AdminX402Status, string>;
  };
  /** Вкладка «Заявки»: таблица `leads`. */
  leads: {
    heading: string;
    subtitle: string;
    empty: string;
    thDate: string;
    thClient: string;
    /** «Контакт»: имя (жирным) и телефон одной колонкой — это один человек. */
    thContact: string;
    thPhone: string;
    thService: string;
    thVisit: string;
    thStatus: string;
    thSource: string;
    /**
     * Колонка «Сегмент · Агент»: два уровня в одной ячейке (090). Заголовок
     * сознательно длиннее остальных и переносится на две строки в `<thead>`:
     * так колонка объясняет, что под бейджем стоит агент/продукт.
     */
    thSegmentAgent: string;
    segments: Record<'smb' | 'mid' | 'enterprise' | 'unknown', string>;
    filterSegmentAria: string;
    segmentAll: string;
    /** Фильтр «все лиды на агента/продукт» (090). */
    filterProductAria: string;
    productAll: string;
    noAgent: string;
    /** Бейдж демо/тестовой заявки рядом с именем клиента. */
    demoBadge: string;
    /** Подсказка к бейджу: строка видна, но в метрики не входит. */
    demoHint: string;
    statuses: Record<'new' | 'contacted' | 'booked' | 'won' | 'lost', string>;
    filterAll: string;
    filterAria: string;
    countLabel: (count: number) => string;
    notesLabel: string;
    notesPlaceholder: string;
    saveNotes: string;
    saving: string;
    saved: string;
    openThread: string;
    noVisit: string;
    noService: string;
    goalLabel: string;
  };
  /** Вкладка «Диалоги»: журнал `account_chat_logs` и legacy `chat_logs`. */
  dialogs: {
    heading: string;
    subtitle: string;
    empty: string;
    emptyHint: string;
    thStarted: string;
    thClient: string;
    thMessages: string;
    thLast: string;
    openThread: string;
    threadTitle: string;
    threadEmpty: string;
    threadLoading: string;
    closeThread: string;
    messagesCount: (count: number) => string;
    visitor: string;
    bot: string;
  };
  /** Карточка клиента и блокировка. */
  account: {
    open: string;
    title: string;
    subtitle: string;
    paymentsTitle: string;
    paymentsEmpty: string;
    /** Активность клиента внутри карточки: заявки и диалоги. */
    clientLeads: string;
    clientDialogs: string;
    clientLeadsEmpty: string;
    clientDialogsEmpty: string;
    blockTitle: string;
    blockTrigger: string;
    unblockTrigger: string;
    blockReasonLabel: string;
    blockReasonPlaceholder: string;
    blockConfirm: string;
    blockCancel: string;
    blockedBanner: (reason: string) => string;
    paidUntil: string;
    paidUntilDerived: string;
    noPaidUntil: string;
    lastPayment: string;
    lastPaymentNone: string;
    openInDashboard: string;
    close: string;
    knowledgeYes: string;
    knowledgeNo: string;
    intelligenceLabel: string;
    intelligenceUntilLabel: string;
    intelligenceAuto: string;
    intelligenceSaved: string;
    intelligenceFailed: string;
    intelligenceHint: string;
    /** Артефакты уровня: аудит сайта и конкурентные заметки. */
    artifacts: {
      title: string;
      audit: string;
      auditing: string;
      noAudit: string;
      findings: string;
      signals: string;
      unavailable: string;
      locked: string;
      error: string;
      competitors: string;
      name: string;
      website: string;
      finding: string;
      add: string;
      remove: string;
      limit: string;
      empty: string;
    };
    dialogsLabel: string;
    createdLabel: string;
    periodInfo: (until: string) => string;
    blockError: string;
    unblocked: string;
    blockedNotice: string;
  };
  /** Очередь HITL: ответ и закрытие обращения прямо из админки. */
  hitl: {
    code: (code: string) => string;
    waiting: (minutes: number) => string;
    replyPlaceholder: string;
    send: string;
    close: string;
    sent: string;
    closed: string;
    openTelegram: string;
  };
  /** Активация тарифа: дополнения к существующей модалке. */
  activate: {
    currencyLabel: string;
    periodsLabel: string;
    periodsOne: string;
    periodsHint: (until: string) => string;
    periodPreview: (until: string) => string;
    untilLabel: string;
  };
}

export const ADMIN_OPS_RU: AdminOpsMessages = {
  payments: {
    heading: 'Платежи',
    subtitle:
      'Единая книга заказов: подписка Agent OS, агенты, связки и услуги — сумма, статус и шлюз.',
    empty: 'Заказов ещё нет',
    emptyHint: 'Заказ появляется при покупке в витрине или запросе из кабинета клиента.',
    thDate: 'Создан',
    thClient: 'Клиент',
    thProduct: 'Продукт',
    thAmount: 'Сумма',
    thStatus: 'Статус',
    thProvider: 'Шлюз',
    thNote: 'Заметка',
    periodAll: 'Всё время',
    period30: '30 дней',
    period90: '90 дней',
    periodAria: 'Период заказов',
    countLabel: (count) => `заказов: ${count}`,
    paidLabel: (amount) => `оплачено: $${amount}`,
    openLabel: (count) => `в работе: ${count}`,
    grantUntil: (date) => `до ${date}`,
    statuses: {
      requested: 'Заявка',
      pending_payment: 'Ждёт оплаты',
      paid: 'Оплачен',
      granted: 'Доступ выдан',
      fulfilled: 'Выполнен',
      cancelled: 'Отменён',
      expired: 'Истёк',
      refunded: 'Возврат',
    },
    kinds: {
      subscription: 'Подписка',
      agent: 'Агент',
      bundle: 'Связка',
      service: 'Услуга',
    },
    providers: {
      manual: 'Вручную',
      blockbee: 'BlockBee',
      stripe: 'Stripe',
    },
    x402Heading: 'x402 · агентские платежи',
    x402Subtitle:
      'Журнал платных вызовов API: кто заплатил, сколько и с каким исходом. Выручка — только по успешным расчётам в USDC.',
    x402Empty: 'Платежей x402 ещё нет',
    x402EmptyHint: 'Запись появляется, когда автономный агент оплачивает платный вызов через x402.',
    x402Unavailable: 'Журнал x402 недоступен: база не настроена.',
    x402ThDate: 'Дата',
    x402ThStatus: 'Статус',
    x402ThAmount: 'Сумма',
    x402ThPayer: 'Плательщик',
    x402ThTx: 'Транзакция',
    x402PayerUnknown: 'неизвестен',
    x402TxUnknown: 'нет хэша',
    x402ErrorLabel: 'Причина',
    x402CountLabel: (count) => `вызовов: ${count}`,
    x402RevenueLabel: (amount) => `выручка: ${amount}`,
    x402FailedLabel: (count) => `отказов: ${count}`,
    x402Statuses: {
      success: 'Оплачен',
      failed: 'Отказ',
    },
  },
  leads: {
    heading: 'Заявки',
    subtitle: 'Реальные заявки из виджета: имя, телефон, услуга и статус обработки.',
    empty: 'Заявок ещё нет',
    thDate: 'Получена',
    thClient: 'Клиент',
    thContact: 'Контакт',
    thPhone: 'Телефон',
    thService: 'Услуга',
    thVisit: 'Визит',
    thStatus: 'Статус',
    thSource: 'Источник',
    thSegmentAgent: 'Сегмент · Агент',
    segments: {
      smb: 'SMB',
      mid: 'Mid-market',
      enterprise: 'Enterprise',
      unknown: 'Не определён',
    },
    filterSegmentAria: 'Фильтр по сегменту заявки',
    segmentAll: 'Все сегменты',
    filterProductAria: 'Фильтр по агенту или продукту',
    productAll: 'Все агенты',
    noAgent: '—',
    demoBadge: 'Демо',
    demoHint: 'Демо-данные: не входят в метрики',
    statuses: {
      new: 'Новая',
      contacted: 'Связались',
      booked: 'Записан',
      won: 'Клиент',
      lost: 'Отказ',
    },
    filterAll: 'Все',
    filterAria: 'Фильтр по статусу заявки',
    countLabel: (count) => `заявок: ${count}`,
    notesLabel: 'Заметка',
    notesPlaceholder: 'Что договорились, когда перезвонить',
    saveNotes: 'Сохранить',
    saving: 'Сохраняем',
    saved: 'Сохранено',
    openThread: 'Диалог',
    noVisit: '—',
    noService: '—',
    goalLabel: 'Запрос',
  },
  dialogs: {
    heading: 'Диалоги',
    subtitle: 'Последние диалоги бота: что спрашивали и что он ответил.',
    empty: 'Диалогов ещё нет',
    emptyHint: 'У пилотных клиентов журнал в базу не пишется — только у аккаунтов с ключом sk_live_.',
    thStarted: 'Начат',
    thClient: 'Клиент',
    thMessages: 'Сообщений',
    thLast: 'Последняя реплика',
    openThread: 'Открыть',
    threadTitle: 'Диалог',
    threadEmpty: 'В этом диалоге нет сообщений',
    threadLoading: 'Загружаем диалог',
    closeThread: 'Закрыть',
    messagesCount: (count) => `${count} сообщ.`,
    visitor: 'Посетитель',
    bot: 'Бот',
  },
  account: {
    open: 'Карточка',
    title: 'Карточка клиента',
    subtitle: 'Платежи, срок подписки и блокировка в одном месте.',
    paymentsTitle: 'Платежи клиента',
    paymentsEmpty: 'Платежей нет',
    clientLeads: 'Заявки клиента',
    clientDialogs: 'Диалоги клиента',
    clientLeadsEmpty: 'Заявок нет',
    clientDialogsEmpty: 'Диалогов нет',
    blockTitle: 'Блокировка',
    blockTrigger: 'Заблокировать',
    unblockTrigger: 'Разблокировать',
    blockReasonLabel: 'Причина',
    blockReasonPlaceholder: 'Например: не оплачен сентябрь',
    blockConfirm: 'Заблокировать',
    blockCancel: 'Отмена',
    blockedBanner: (reason) => `Заблокирован: ${reason}`,
    paidUntil: 'Оплачено до',
    paidUntilDerived: 'расчёт из платежей',
    noPaidUntil: 'Срок не задан',
    lastPayment: 'Последний платёж',
    lastPaymentNone: 'Платежей не было',
    openInDashboard: 'Кабинет',
    close: 'Закрыть',
    knowledgeYes: 'загружена',
    knowledgeNo: 'нет',
    intelligenceLabel: 'Уровень интеллекта',
    intelligenceUntilLabel: 'Действует до',
    intelligenceAuto: 'Из сегмента',
    intelligenceSaved: 'Уровень обновлён',
    intelligenceFailed: 'Не удалось изменить уровень',
    intelligenceHint:
      'Глубина анализа. Тариф и срок подписки не меняются. Пустая дата — бессрочно; после срока действует уровень сегмента.',
    artifacts: {
      title: 'Материалы уровня',
      audit: 'Аудит',
      auditing: 'Снимаем…',
      noAudit: 'Аудита ещё нет',
      findings: 'Наблюдения',
      signals: 'Сигналы',
      unavailable: 'Таблица артефактов не создана — примените миграцию 071.',
      locked: 'Аудит откроется клиенту с уровня Mindful.',
      error: 'Не удалось загрузить материалы',
      competitors: 'Конкуренты',
      name: 'Название',
      website: 'Сайт',
      finding: 'Наблюдение',
      add: 'Добавить',
      remove: 'Удалить',
      limit: 'До шести заметок.',
      empty: 'Заметок пока нет.',
    },
    dialogsLabel: 'Диалоги',
    createdLabel: 'Регистрация',
    periodInfo: (until) => `Оплачено до ${until}`,
    blockError: 'Не удалось изменить блокировку',
    unblocked: 'Клиент разблокирован',
    blockedNotice: 'Клиент заблокирован',
  },
  hitl: {
    code: (code) => `#${code}`,
    waiting: (minutes) => (minutes < 1 ? 'ждёт меньше минуты' : `ждёт ${minutes} мин`),
    replyPlaceholder: 'Ответ посетителю',
    send: 'Ответить',
    close: 'Закрыть',
    sent: 'Ответ доставлен в виджет',
    closed: 'Обращение закрыто',
    openTelegram: 'Telegram',
  },
  activate: {
    currencyLabel: 'Валюта',
    periodsLabel: 'Периодов',
    periodsOne: '1 месяц',
    periodsHint: (until) => `Оплачено до ${until}`,
    periodPreview: (until) => `Оплачено до ${until}`,
    untilLabel: 'Оплачено до',
  },
};

export const ADMIN_OPS_EN: AdminOpsMessages = {
  payments: {
    heading: 'Payments',
    subtitle:
      'One orders ledger: Agent OS subscription, agents, bundles and services — amount, status and gateway.',
    empty: 'No orders yet',
    emptyHint: 'An order appears when someone buys in the storefront or requests from the client cabinet.',
    thDate: 'Created',
    thClient: 'Client',
    thProduct: 'Product',
    thAmount: 'Amount',
    thStatus: 'Status',
    thProvider: 'Gateway',
    thNote: 'Note',
    periodAll: 'All time',
    period30: '30 days',
    period90: '90 days',
    periodAria: 'Orders period',
    countLabel: (count) => `orders: ${count}`,
    paidLabel: (amount) => `paid: $${amount}`,
    openLabel: (count) => `open: ${count}`,
    grantUntil: (date) => `until ${date}`,
    statuses: {
      requested: 'Requested',
      pending_payment: 'Awaiting payment',
      paid: 'Paid',
      granted: 'Granted',
      fulfilled: 'Fulfilled',
      cancelled: 'Cancelled',
      expired: 'Expired',
      refunded: 'Refunded',
    },
    kinds: {
      subscription: 'Subscription',
      agent: 'Agent',
      bundle: 'Bundle',
      service: 'Service',
    },
    providers: {
      manual: 'Manual',
      blockbee: 'BlockBee',
      stripe: 'Stripe',
    },
    x402Heading: 'x402 · agent payments',
    x402Subtitle:
      'Paid API call log: who settled, how much and with what outcome. Revenue counts successful USDC settlements only.',
    x402Empty: 'No x402 payments yet',
    x402EmptyHint: 'A row appears when an autonomous agent pays for a paid call over x402.',
    x402Unavailable: 'x402 log is unavailable: the database is not configured.',
    x402ThDate: 'Date',
    x402ThStatus: 'Status',
    x402ThAmount: 'Amount',
    x402ThPayer: 'Payer',
    x402ThTx: 'Transaction',
    x402PayerUnknown: 'unknown',
    x402TxUnknown: 'no hash',
    x402ErrorLabel: 'Reason',
    x402CountLabel: (count) => `calls: ${count}`,
    x402RevenueLabel: (amount) => `revenue: ${amount}`,
    x402FailedLabel: (count) => `failed: ${count}`,
    x402Statuses: {
      success: 'Settled',
      failed: 'Failed',
    },
  },
  leads: {
    heading: 'Leads',
    subtitle: 'Real widget leads: name, phone, service and handling status.',
    empty: 'No leads yet',
    thDate: 'Received',
    thClient: 'Client',
    thContact: 'Contact',
    thPhone: 'Phone',
    thService: 'Service',
    thVisit: 'Visit',
    thStatus: 'Status',
    thSource: 'Source',
    thSegmentAgent: 'Segment · Agent',
    segments: {
      smb: 'SMB',
      mid: 'Mid-market',
      enterprise: 'Enterprise',
      unknown: 'Unknown',
    },
    filterSegmentAria: 'Filter by lead segment',
    segmentAll: 'All segments',
    filterProductAria: 'Filter by agent or product',
    productAll: 'All agents',
    noAgent: '—',
    demoBadge: 'Demo',
    demoHint: 'Demo data — excluded from metrics',
    statuses: {
      new: 'New',
      contacted: 'Contacted',
      booked: 'Booked',
      won: 'Customer',
      lost: 'Lost',
    },
    filterAll: 'All',
    filterAria: 'Filter by lead status',
    countLabel: (count) => `leads: ${count}`,
    notesLabel: 'Note',
    notesPlaceholder: 'What was agreed, when to call back',
    saveNotes: 'Save',
    saving: 'Saving',
    saved: 'Saved',
    openThread: 'Dialog',
    noVisit: '—',
    noService: '—',
    goalLabel: 'Request',
  },
  dialogs: {
    heading: 'Dialogs',
    subtitle: 'Recent bot dialogs: what visitors asked and what the bot answered.',
    empty: 'No dialogs yet',
    emptyHint: 'Pilot clients keep no database log — only accounts with sk_live_ keys do.',
    thStarted: 'Started',
    thClient: 'Client',
    thMessages: 'Messages',
    thLast: 'Last line',
    openThread: 'Open',
    threadTitle: 'Dialog',
    threadEmpty: 'No messages in this dialog',
    threadLoading: 'Loading dialog',
    closeThread: 'Close',
    messagesCount: (count) => `${count} msg`,
    visitor: 'Visitor',
    bot: 'Bot',
  },
  account: {
    open: 'Details',
    title: 'Client details',
    subtitle: 'Payments, subscription term and blocking in one place.',
    paymentsTitle: 'Client payments',
    paymentsEmpty: 'No payments',
    clientLeads: 'Client leads',
    clientDialogs: 'Client dialogs',
    clientLeadsEmpty: 'No leads',
    clientDialogsEmpty: 'No dialogs',
    blockTitle: 'Blocking',
    blockTrigger: 'Block',
    unblockTrigger: 'Unblock',
    blockReasonLabel: 'Reason',
    blockReasonPlaceholder: 'e.g. September not paid',
    blockConfirm: 'Block',
    blockCancel: 'Cancel',
    blockedBanner: (reason) => `Blocked: ${reason}`,
    paidUntil: 'Paid until',
    paidUntilDerived: 'derived from payments',
    noPaidUntil: 'No term set',
    lastPayment: 'Last payment',
    lastPaymentNone: 'No payments yet',
    openInDashboard: 'Dashboard',
    close: 'Close',
    knowledgeYes: 'loaded',
    knowledgeNo: 'none',
    intelligenceLabel: 'Intelligence level',
    intelligenceUntilLabel: 'Active until',
    intelligenceAuto: 'From segment',
    intelligenceSaved: 'Level updated',
    intelligenceFailed: 'Could not change the level',
    intelligenceHint:
      'Analysis depth. The plan and its term do not change. An empty date means no expiry; after it, the segment level applies.',
    artifacts: {
      title: 'Level materials',
      audit: 'Audit',
      auditing: 'Capturing…',
      noAudit: 'No audit yet',
      findings: 'Findings',
      signals: 'Signals',
      unavailable: 'The artifacts table is missing — apply migration 071.',
      locked: 'The audit becomes visible at the Mindful level.',
      error: 'Could not load materials',
      competitors: 'Competitors',
      name: 'Name',
      website: 'Website',
      finding: 'Finding',
      add: 'Add',
      remove: 'Remove',
      limit: 'Up to six notes.',
      empty: 'No notes yet.',
    },
    dialogsLabel: 'Dialogs',
    createdLabel: 'Registered',
    periodInfo: (until) => `Paid until ${until}`,
    blockError: 'Could not change blocking',
    unblocked: 'Client unblocked',
    blockedNotice: 'Client blocked',
  },
  hitl: {
    code: (code) => `#${code}`,
    waiting: (minutes) => (minutes < 1 ? 'waiting under a minute' : `waiting ${minutes} min`),
    replyPlaceholder: 'Reply to the visitor',
    send: 'Reply',
    close: 'Close',
    sent: 'Reply delivered to the widget',
    closed: 'Conversation closed',
    openTelegram: 'Telegram',
  },
  activate: {
    currencyLabel: 'Currency',
    periodsLabel: 'Periods',
    periodsOne: '1 month',
    periodsHint: (until) => `Paid until ${until}`,
    periodPreview: (until) => `Paid until ${until}`,
    untilLabel: 'Paid until',
  },
};
