import type { AccountPlan } from '@/lib/accounts/types';

/**
 * Модель внутренних метрик админки.
 *
 * Модуль изоморфный: типы импортирует и серверный агрегатор, и клиентские
 * панели. Поэтому здесь только данные и подписи — ни `fs`, ни `next/server`.
 */

export interface DailyMetricPoint {
  /** Локальная дата Тбилиси, YYYY-MM-DD. */
  date: string;
  value: number;
}

export interface MetricBlock {
  current: number;
  previous: number;
  /** null — сравнивать не с чем (прошлый период пуст). */
  deltaPct: number | null;
}

export interface MrrMetric extends MetricBlock {
  currency: string;
}

export interface PaidClientsMetric extends MetricBlock {
  target: number;
  free: number;
  conversionPct: number;
}

export interface FunnelStep {
  id: 'registered' | 'knowledge' | 'dialog' | 'paid';
  label: string;
  count: number;
  /** Доля от первого шага (регистрации), %. */
  sharePct: number;
  /** Потери относительно предыдущего шага, %. null для первого шага. */
  lossPct: number | null;
}

export interface PlanMetric {
  plan: AccountPlan;
  count: number;
  mrr: number;
}

export interface ApiErrorEntry {
  id: string;
  at: string;
  source: string;
  message: string;
}

export interface WidgetMetricSummary {
  opens: number;
  messages: number;
  bookingStarted: number;
  bookingCompleted: number;
  /** completed / opens, %. */
  conversionPct: number;
  /** completed / started, %. */
  startedToCompletedPct: number;
  /** supabase — widget_events; file — временный счётчик lib/widget-metrics.ts. */
  source: 'supabase' | 'file';
}

export interface ParserMetricSummary {
  sitesChecked: number;
  widgetsFound: number;
  scans: number;
  uniqueSites: number;
  byWidget: { widget: string; count: number }[];
  recent: { url: string; widget: string; foundAt: string | null }[];
}

export interface SystemMetricSummary {
  llmRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** Сколько вызовов ушло на DeepSeek после отказа OpenRouter. */
  fallbacks: number;
  errors: number;
  hitlEscalations: number;
  /** Сессии, которые ждут менеджера прямо сейчас. */
  waitingNow: number;
  recentErrors: ApiErrorEntry[];
}

export interface AdminMetrics {
  generatedAt: string;
  rangeDays: number;
  storageMode: 'supabase' | 'file';
  kpi: {
    mrr: MrrMetric;
    paidClients: PaidClientsMetric;
    leads: MetricBlock;
    dialogs: MetricBlock;
    registrations: MetricBlock;
  };
  series: {
    registrations: DailyMetricPoint[];
    dialogs: DailyMetricPoint[];
    leads: DailyMetricPoint[];
  };
  funnel: FunnelStep[];
  plans: PlanMetric[];
  widget: WidgetMetricSummary;
  parser: ParserMetricSummary;
  system: SystemMetricSummary;
  /** Некритичные проблемы: нет миграции, упал запрос, файловый fallback. */
  warnings: string[];
}
