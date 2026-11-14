import type { AccountPlan, IntelligenceLevel, OnboardingState } from '@/lib/accounts/types';
import type { LeadSegment } from '@/lib/leads/segments';
import type {
  MarketplaceOrderKind,
  MarketplaceOrderProvider,
  MarketplaceOrderStatus,
  MarketplaceTier,
} from '@/lib/marketplace/types';
import type { AddonLevel } from '@/lib/payments/addons';

/**
 * Модель данных админки.
 *
 * Модуль изоморфный: его импортируют и серверные роуты (сборка обзора), и
 * клиентские панели (таблица клиентов, аналитика). Поэтому здесь только типы и
 * подписи — ни `fs`, ни `crypto`, ни `next/server`.
 */

/**
 * Состояние аккаунта в таблице клиентов.
 *
 * Порядок разбора в `adminRowOf`: blocked → disabled → expired → active →
 * limit → trial. Административная блокировка важнее выключенного виджета
 * (клиент сам выключил, но мы его ещё и заблокировали), а просрочка важнее
 * «просто оплачен» — именно её администратор ищет глазами.
 */
export type AdminAccountStatus = 'active' | 'trial' | 'limit' | 'disabled' | 'expired' | 'blocked';

/** Строка таблицы «Клиенты». Пароль, соль и API-ключ сюда не попадают. */
export interface AdminAccountRow {
  id: string;
  email: string;
  clinicName: string;
  domain: string;
  plan: AccountPlan;
  /**
   * Действующий уровень интеллекта (миграция 069): явная настройка, если она
   * задана, иначе дефолт сегмента. Показывается в таблице клиентов.
   */
  intelligenceLevel: IntelligenceLevel;
  /** Явно заданный уровень без резолва. null — не задан, уровень выведен из tier. */
  intelligenceLevelPurchased: IntelligenceLevel | null;
  /** Срок действия аддона (миграция 071); `null` — бессрочно. */
  intelligenceExpiresAt: string | null;
  /** Уникальные диалоги в журнале (`chatLogs`), а не число сообщений. */
  dialogsUsed: number;
  /** Бесплатный лимит тарифа — тем же числом, что видит клиент в кабинете. */
  dialogLimit: number;
  /** Статус аккаунта для бейджа. */
  status: AdminAccountStatus;
  /**
   * Живой период Agent OS из `subscriptions` (trial/active/past_due).
   * `null` — подписки нет. После 105 `accounts.plan` удалён, поэтому тариф
   * в админке читается отсюда, а не из колонки аккаунта.
   */
  osStatus: 'trial' | 'active' | 'past_due' | null;
  createdAt: string;
  /** Загружена ли база знаний — шаг воронки «Регистрация → Оплата». */
  knowledgeLoaded: boolean;
  /**
   * Флаги мастера настройки (миграция 003). Нужны агентам жизненного цикла:
   * «нет базы знаний» и «не поставили сниппет» — разные письма и разные шаги.
   */
  onboarding: OnboardingState;
  /** Административная блокировка: виджет отвечает 403. */
  blocked: boolean;
  /** Причина для клиента; пусто — не указана. */
  blockedReason: string;
  /** Записанный срок подписки. null — не активировали или запись до миграции 018. */
  planExpiresAt: string | null;
  /**
   * Фактический срок: записанный `plan_expires_at`, а если его нет — выведенный
   * из книги платежей (максимальная дата оплаты + период). Вывод помечен
   * `paidUntilDerived`, чтобы админка не выдавала расчёт за факт.
   */
  paidUntil: string | null;
  /** true — срок выведен из платежей, а не записан при активации. */
  paidUntilDerived: boolean;
  /** Дата последнего платежа из книги выручки. */
  lastPaidAt: string | null;
  /** Сумма последнего платежа (в его валюте). */
  lastPaymentAmount: number | null;
  /** Валюта последнего платежа: USD или GEL. */
  lastPaymentCurrency: string | null;
  /** Способ последнего платежа. */
  lastPaymentMethod: PaymentMethod | null;
}

export interface AdminPlanCount {
  plan: AccountPlan;
  count: number;
}

/** Сводка для вкладки «Аналитика» и блока «Требует внимания». */
export interface AdminStats {
  totalAccounts: number;
  paidAccounts: number;
  trialAccounts: number;
  limitAccounts: number;
  disabledWidgets: number;
  dialogsUsed: number;
  /** Сколько сайтов с чужими чат-виджетами нашёл парсер (data/found-chats.json). */
  foundWidgets: number;
  /** Новые аккаунты за последние 24 часа. */
  newAccounts24h: number;
  /** Сессии, где посетитель ждёт ответа менеджера (HITL). */
  waitingManagers: number;
  /** Заявки из виджета за последние 24 часа. */
  newLeads24h: number;
  byPlan: AdminPlanCount[];
  /** Заблокированные администратором аккаунты. */
  blockedAccounts: number;
  /** Оплаченные, но срок вышел: их и догоняет администратор. */
  expiredAccounts: number;
  /** Срок истекает в ближайшие EXPIRING_SOON_DAYS дней. */
  expiringAccounts: number;
  /** Страховка: платный тариф без срока (запись до миграции 018). */
  openEndedAccounts: number;
}

/** Ожидающая менеджера сессия для блока «Требует внимания». */
export interface AdminWaitingSession {
  sessionId: string;
  apiKey: string;
  clientName?: string;
  reason?: string;
  lastUserMessage?: string;
  updatedAt: string;
  /** Короткий код `#a1b2c3` — по нему менеджер отвечает из Telegram. */
  code?: string;
  /** Сколько минут посетитель ждёт ответа. */
  waitingMinutes?: number;
  /**
   * Чат менеджера и id уведомлений: по ним строится ссылка на тред в
   * Telegram. Без них админка знала «кто ждёт», но не давала перейти к ответу.
   */
  telegramChatId?: string;
  telegramMessageIds?: number[];
}

/** Откуда админка читает данные: Supabase или локальный файл. */
export type AdminStorageMode = 'supabase' | 'file';

/**
 * Что можно активировать и что попадает в книгу платежей: тариф подписки или
 * аддон интеллекта. Уровни (`mindful` / `super-smart`) — такие же SKU, как
 * `start` / `growth`, но живут в `intelligence_*`, а не в `accounts.plan`.
 */
export type PaidPlan = Exclude<AccountPlan, 'free'> | AddonLevel | 'agent';

/** Вид платежа для админских DTO: подписка, аддон или покупка агента. */
export type PaymentKind = 'plan' | 'addon' | 'agent';

export function paymentKindOf(plan: string): PaymentKind {
  if (plan === 'agent') return 'agent';
  if (plan === 'mindful' || plan === 'super-smart') return 'addon';
  return 'plan';
}

/**
 * Способ оплаты. `crypto` — платежи через BlockBee: они приходят сами, но в
 * книге выручки должны быть отличимы от ручных переводов, иначе сверка с
 * блокчейном превращается в догадки.
 */
export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'crypto' | 'other';

/** Валюта ручного платежа. USD — прайс витрины, GEL — перевод через TBC. */
export type PaymentCurrency = 'USD' | 'GEL';

/** Тарифы и суммы по умолчанию для модалки активации. Цены — в USD. */
export const ADMIN_PAID_PLANS: { id: PaidPlan; label: string; amount: number }[] = [
  { id: 'start', label: 'Старт', amount: 49 },
  { id: 'growth', label: 'Рост', amount: 99 },
  { id: 'enterprise', label: 'Премиум', amount: 199 },
];

export const ADMIN_PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'bank_transfer', label: 'Банковский перевод' },
  { id: 'cash', label: 'Наличные' },
  { id: 'card', label: 'Карта' },
  { id: 'crypto', label: 'Крипта (USDT/USDC)' },
  { id: 'other', label: 'Другое' },
];

export const ADMIN_PAYMENT_CURRENCIES: PaymentCurrency[] = ['USD', 'GEL'];

/** Сколько периодов можно оплатить одной активацией (месяцев вперёд). */
export const ADMIN_MAX_PLAN_PERIODS = 12;

/** Находка парсера — для блока «Аналитика». */
export interface AdminFoundChat {
  url: string;
  widget: string;
  /** Когда нашли (ISO). У файлового fallback даты нет. */
  foundAt?: string;
}

export interface AdminOverview {
  accounts: AdminAccountRow[];
  stats: AdminStats;
  foundChats: AdminFoundChat[];
  waitingSessions: AdminWaitingSession[];
  storageMode: AdminStorageMode;
  generatedAt: string;
}

/**
 * Статусы заказа из `orders` — единственного источника правды о деньгах
 * после Большого взрыва (миграция 106).
 *
 * Порядок задаёт и фильтр в API, и порядок статусов в сводке вкладки
 * «Платежи». Держим его здесь, а не в UI: роут валидирует тот же список.
 */
export const ADMIN_ORDER_STATUSES = [
  'requested',
  'pending_payment',
  'paid',
  'granted',
  'fulfilled',
  'cancelled',
  'expired',
  'refunded',
] as const satisfies readonly MarketplaceOrderStatus[];

/**
 * Строка единой книги заказов (`orders`) в форме для админки.
 *
 * `accountEmail`/`accountName` и `productTitle` заполняет роут: стор заказов
 * намеренно не знает про аккаунты и каталог — иначе деньги и имена клиентов
 * срослись бы в один модуль.
 */
export interface AdminOrderRow {
  id: string;
  /** NULL допустим только у архивных строк; для новых заказов всегда есть. */
  accountId: string | null;
  accountEmail: string;
  accountName: string;
  /** subscription | agent | bundle | service. */
  kind: MarketplaceOrderKind;
  /** SKU: `os-base` у подписки, slug товара у агента/связки. */
  skuId: string;
  productId: string | null;
  /** Название товара каталога; null — товар не найден. */
  productTitle: string | null;
  tier: MarketplaceTier | null;
  status: MarketplaceOrderStatus;
  /** Сумма заказа в USD (без вычета скидки — она в `discountUsd`). */
  amountUsd: number;
  /** Промо-скидка в USD; 0 — скидки не было. */
  discountUsd: number;
  currency: string;
  provider: MarketplaceOrderProvider;
  /** Идентификатор счёта у провайдера: адрес BlockBee или id Stripe. */
  providerRef: string | null;
  providerInvoiceUrl: string | null;
  providerInvoiceExpiresAt: string | null;
  promoCode: string | null;
  /** Зафиксированный срок доступа; null — бессрочно/ещё не выдан. */
  grantExpiresAt: string | null;
  note: string;
  requestedAt: string;
  paidAt: string | null;
  grantedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Итоги по книге заказов для шапки вкладки «Платежи».
 *
 * `paidUsd` — только фактически оплаченные/выданные заказы: заявка в
 * `requested` не выручка, и складывать её с деньгами нельзя.
 */
export interface AdminOrderSummary {
  count: number;
  paidUsd: number;
  paidCount: number;
  /** Заявки и счета, которые ещё ждут оплаты. */
  openCount: number;
  byStatus: Record<MarketplaceOrderStatus, number>;
}

/** Заявка из виджета (`leads`) в форме для админки. */
export interface AdminLeadRow {
  id: string;
  accountId: string | null;
  accountName: string;
  accountEmail: string;
  name: string;
  phone: string;
  service: string;
  goal: string;
  /** Желаемая дата визита (свободный текст: дата, иногда с временем). */
  visitDate: string;
  source: string;
  /** Сегмент бизнеса (090): smb | mid | enterprise | unknown. */
  segment: LeadSegment;
  /** Провенанс сегмента: form | page | turnover | manual | import. */
  segmentSource: string | null;
  /** Интерес к агенту/направлению; пустая строка — не указан. */
  agentInterest: string;
  /** id товара каталога, если slug найден (090). */
  productId: string | null;
  /** Стабильный slug товара; пусто — лид не с витрины или товара ещё нет. */
  productSlug: string;
  /** Человеческие названия товара для RU/EN-таблицы. */
  productNameRu: string;
  productNameEn: string;
  /** Pathname страницы, с которой ушла форма (090). */
  pagePath: string;
  /**
   * true — демо/тестовая заявка. Сервер выставляет флаг по source/payload
   * (lib/leads/demo.ts): у `AdminLeadRow` нет payload, и клиент не должен
   * повторять правила сопоставления у себя. Такие строки видны в таблице, но
   * не входят в метрики.
   */
  isDemo: boolean;
  status: 'new' | 'contacted' | 'booked' | 'won' | 'lost';
  notes: string;
  createdAt: string;
}

/** Опция фильтра «Агент/продукт» в таблице заявок (090). */
export interface AdminLeadProductOption {
  id: string;
  slug: string;
  nameRu: string;
  nameEn: string;
}

/** Одно сообщение расшифровки диалога. */
export interface AdminChatMessage {
  id: string;
  role: 'user' | 'assistant';
  message: string;
  createdAt: string;
}

/** Диалог в списке «Диалоги». */
export interface AdminDialogRow {
  dialogId: string;
  accountId: string;
  accountEmail: string;
  accountName: string;
  startedAt: string;
  lastAt: string;
  messageCount: number;
  lastMessage: string;
  lastRole: 'user' | 'assistant';
}

export const ADMIN_PLAN_LABELS: Record<AccountPlan, string> = {
  free: 'Free',
  start: 'Старт',
  growth: 'Рост',
  enterprise: 'Премиум',
};

/** Все тарифы в порядке возрастания: график не должен «прыгать» при нулях. */
export const ADMIN_PLAN_ORDER: AccountPlan[] = ['free', 'start', 'growth', 'enterprise'];

/**
 * Внешний вид статуса для бейджа админки.
 *
 * Цвета — только готовые пары из токенов, и ключи в `tailwind.config.ts` пишутся
 * слитно: `bg-agentos-upSoft` / `border-agentos-upLine`,
 * `bg-agentos-downSoft` / `border-agentos-downLine`. Kebab-вариант
 * (`bg-agentos-up-soft`) не существует, opacity-модификатор (`bg-agentos-down/10`)
 * на `var()`-цветах тоже не генерируется — оба молча оставляли статус без
 * заливки. Здесь один источник для таблицы клиентов и карточки клиента, чтобы
 * статус выглядел одинаково.
 */
export const ADMIN_STATUS_META: Record<
  AdminAccountStatus,
  { label: string; dot: string; pill: string }
> = {
  active: {
    label: 'Активен',
    dot: 'bg-agentos-up',
    pill: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  },
  trial: {
    label: 'Пробный период',
    dot: 'bg-agentos-graphite',
    pill: 'border-agentos-line bg-agentos-soft text-agentos-graphite',
  },
  limit: {
    label: 'Лимит исчерпан',
    dot: 'bg-agentos-down',
    pill: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  },
  disabled: {
    label: 'Виджет выключен',
    dot: 'bg-agentos-faint',
    pill: 'border-agentos-line bg-agentos-bg text-agentos-subtle',
  },
  expired: {
    label: 'Оплата истекла',
    dot: 'bg-agentos-down',
    pill: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  },
  blocked: {
    label: 'Заблокирован',
    dot: 'bg-agentos-down',
    pill: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  },
};

/* -------------------------------------------------------------------------- */
/* x402-платежи (`x402_payments`, миграция 126)                                */
/* -------------------------------------------------------------------------- */

/**
 * Исход попытки x402-платежа — ровно то, что разрешает CHECK-констрейнт 126.
 *
 * `success` — деньги списаны и есть `tx_hash`; `failed` — платежа не было
 * (settle отменился или обработчик упал). Сумма у `failed` — объявленная цена,
 * а не списание, поэтому выручка считается только по `success`.
 */
export const ADMIN_X402_STATUSES = ['success', 'failed'] as const;

export type AdminX402Status = (typeof ADMIN_X402_STATUSES)[number];

/**
 * Строка журнала x402 в форме для админки.
 *
 * `id` — строка, а не number: `bigserial` в ответе Supabase может прийти числом
 * за пределами безопасного целого, и склейка ключей React на этом ломается.
 * `amount` — USDC как число долларов (в БД `numeric(20,6)`), `asset` — 'USDC'.
 */
export interface AdminX402PaymentRow {
  id: string;
  /** Логический SKU: сейчас единственный — `aeo.audit.paid`. */
  serviceId: string;
  status: AdminX402Status;
  amount: number;
  asset: string;
  /** Хэш транзакции Base; null — попытка не дошла до сети. */
  txHash: string | null;
  /** Адрес плательщика; null — фасилитатор не вернул. */
  payer: string | null;
  /** Причина отказа (для `failed`), null у успешных. */
  errorReason: string | null;
  /** Поля миграции 128; отсутствуют на старых строках/до миграции. */
  bazaarStatus?: 'declared' | 'absent' | null;
  facilitatorHost?: string | null;
  network?: string | null;
  httpStatus?: number | null;
  latencyMs?: number | null;
  errorClass?: string | null;
  quotedAmountUsd?: number | null;
  requestId?: string | null;
  createdAt: string;
}

/**
 * Итоги журнала x402 для чипов над списком.
 *
 * `revenueUsd` — только `success`: `failed` в выручку не входит, иначе отказы
 * раздували бы агентскую выручку. `payers` — уникальные адреса успешных.
 */
export interface AdminX402PaymentsSummary {
  count: number;
  successCount: number;
  failedCount: number;
  revenueUsd: number;
  payers: number;
}
