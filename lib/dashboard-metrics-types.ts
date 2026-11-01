/**
 * Типы сводки кабинета. Изоморфный модуль: его импортируют и серверный
 * агрегатор (`lib/dashboard-metrics.ts`), и клиентские панели. Здесь только
 * данные, без `fs` и `next/server`.
 */

export interface WidgetFeedbackSummary {
  up: number;
  down: number;
  total: number;
}

export interface DashboardSeriesPoint {
  /** Локальная дата Тбилиси, YYYY-MM-DD. */
  date: string;
  dialogs: number;
  bookings: number;
  leads: number;
}

export interface DashboardOverview {
  generatedAt: string;
  rangeDays: number;
  dialogs: number;
  leads: number;
  bookings: number;
  upcomingBookings: number;
  /** Сессии, где агент предложил человека. */
  handoffsShown: number;
  /** Из них те, где клиент в итоге записался. */
  handoffsSaved: number;
  feedback: WidgetFeedbackSummary | null;
  series: DashboardSeriesPoint[];
  approvalsPending: number;
  actionsExecuted: number;
  agents: { total: number; running: number };
  /** Какие источники реально прочитаны: null-таблица ≠ «ноль событий». */
  sources: { events: boolean; feedback: boolean };
}
