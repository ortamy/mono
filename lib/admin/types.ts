import type { AccountPlan } from '@/lib/accounts/types';

/**
 * Модель данных админки.
 *
 * Модуль изоморфный: его импортируют и серверные роуты (сборка обзора), и
 * клиентские панели (таблица клиентов, аналитика). Поэтому здесь только типы и
 * подписи — ни `fs`, ни `crypto`, ни `next/server`.
 */

/** Состояние аккаунта в таблице клиентов. */
export type AdminAccountStatus = 'active' | 'trial' | 'limit' | 'disabled';

/** Строка таблицы «Клиенты». Пароль, соль и API-ключ сюда не попадают. */
export interface AdminAccountRow {
  id: string;
  email: string;
  clinicName: string;
  domain: string;
  plan: AccountPlan;
  /** Уникальные диалоги в журнале (`chatLogs`), а не число сообщений. */
  dialogsUsed: number;
  /** Бесплатный лимит тарифа — тем же числом, что видит клиент в кабинете. */
  dialogLimit: number;
  status: AdminAccountStatus;
  createdAt: string;
  /** Загружена ли база знаний — шаг воронки «Регистрация → Оплата». */
  knowledgeLoaded: boolean;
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
}

/** Ожидающая менеджера сессия для блока «Требует внимания». */
export interface AdminWaitingSession {
  sessionId: string;
  apiKey: string;
  clientName?: string;
  reason?: string;
  lastUserMessage?: string;
  updatedAt: string;
}

/** Откуда админка читает данные: Supabase или локальный файл. */
export type AdminStorageMode = 'supabase' | 'file';

/** Платный тариф, который можно активировать из админки. */
export type PaidPlan = Exclude<AccountPlan, 'free'>;

/**
 * Способ оплаты в записи платежа. `crypto` — автоматическое зачисление через
 * Confirmo: такие платежи создаёт вебхук, а не админ, и способ нужен, чтобы в
 * отчётах было видно, откуда пришли деньги.
 */
export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'crypto' | 'other';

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
  { id: 'crypto', label: 'Криптовалюта' },
  { id: 'other', label: 'Другое' },
];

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

export const ADMIN_PLAN_LABELS: Record<AccountPlan, string> = {
  free: 'Free',
  start: 'Старт',
  growth: 'Рост',
  enterprise: 'Премиум',
};

/** Все тарифы в порядке возрастания: график не должен «прыгать» при нулях. */
export const ADMIN_PLAN_ORDER: AccountPlan[] = ['free', 'start', 'growth', 'enterprise'];

export const ADMIN_STATUS_META: Record<
  AdminAccountStatus,
  { label: string; dot: string; pill: string }
> = {
  active: {
    label: 'Активен',
    dot: 'bg-agentos-up',
    pill: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText',
  },
  trial: {
    label: 'Пробный период',
    dot: 'bg-agentos-graphite',
    pill: 'border-agentos-line bg-agentos-soft text-agentos-graphite',
  },
  limit: {
    label: 'Лимит исчерпан',
    dot: 'bg-agentos-down',
    pill: 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down',
  },
  disabled: {
    label: 'Виджет выключен',
    dot: 'bg-agentos-faint',
    pill: 'border-agentos-line bg-agentos-bg text-agentos-subtle',
  },
};
