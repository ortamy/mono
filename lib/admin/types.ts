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
}

export interface AdminPlanCount {
  plan: AccountPlan;
  count: number;
}

/** Сводка для вкладки «Аналитика». */
export interface AdminStats {
  totalAccounts: number;
  paidAccounts: number;
  trialAccounts: number;
  limitAccounts: number;
  disabledWidgets: number;
  dialogsUsed: number;
  /** Сколько сайтов с чужими чат-виджетами нашёл парсер (data/found-chats.json). */
  foundWidgets: number;
  byPlan: AdminPlanCount[];
}

/** Находка парсера — для блока «Аналитика». */
export interface AdminFoundChat {
  url: string;
  widget: string;
}

export interface AdminOverview {
  accounts: AdminAccountRow[];
  stats: AdminStats;
  foundChats: AdminFoundChat[];
  generatedAt: string;
}

export const ADMIN_PLAN_LABELS: Record<AccountPlan, string> = {
  free: 'Free',
  start: 'Старт',
  growth: 'Рост',
  enterprise: 'Enterprise',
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
