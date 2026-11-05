/**
 * Контракт `GET /api/admin/finops` — то, что видит админская панель.
 *
 * Отдельный файл, а не типы прямо в маршруте: ответ читает клиентский
 * `components/admin/finops-panel.tsx`, а `lib/finops/derive.ts` — изоморфный
 * модуль без `node:*` и Supabase. Поэтому импорт типов отсюда безопасен и для
 * сервера, и для бандла.
 *
 * Ключевое отличие от дайджеста агента: здесь только то, что рисует панель,
 * плюс `report` — последний черновик `publish_finops_report` из `action_queue`.
 * Полный дайджест в ответ не кладём: панели не нужны `FinopsRun`-строки, а
 * именно они самые тяжёлые.
 */

import type {
  AgentCostRow,
  BloatRow,
  DailyCostRow,
  FinopsCoverage,
  FinopsSuggestion,
  FinopsTotals,
  ModelCostRow,
} from './derive';

/** Статус черновика отчёта: панель показывает «ждёт одобрения» или «одобрен». */
export type FinopsReportStatus = 'pending' | 'approved';

/**
 * Аномалии контекста в проекции панели.
 *
 * `threshold` — тот порог, по которому строки попали в отчёт: относительный
 * (p95 × k), если выборки хватило, иначе абсолютный. Так подпись в UI не
 * расходится с правилом, которое реально сработало.
 */
export interface FinopsAnomalies {
  count: number;
  n: number;
  median: number;
  p95: number;
  threshold: number;
  insufficient: boolean;
  rows: BloatRow[];
}

/** Агент-владелец отчёта: id нужен для запуска через `/api/admin/agents/run`. */
export interface FinopsApiAgent {
  id: string;
  name: string;
  slug: string;
}

/** Черновик отчёта в `action_queue` — без payload модели и служебных полей. */
export interface FinopsReportView {
  draftId: string;
  status: FinopsReportStatus;
  createdAt: string;
  windowDays: number;
  totalUsd: number;
  anomalyCount: number;
  suggestionCount: number;
  /** Markdown отчёта: `payload.report`, а не `payload.text`. */
  text: string;
}

/** Всё содержимое ответа, кроме `ok`. */
export interface AdminFinopsData {
  windowDays: number;
  generatedAt: string;
  agent: FinopsApiAgent | null;
  totals: FinopsTotals;
  coverage: FinopsCoverage;
  topAgents: AgentCostRow[];
  models: ModelCostRow[];
  daily: DailyCostRow[];
  anomalies: FinopsAnomalies;
  suggestions: FinopsSuggestion[];
  notes: string[];
  insufficientData: boolean;
  report: FinopsReportView | null;
}

export type AdminFinopsResponse = AdminFinopsData & { ok: true };

/** Результат `fetchAdminFinops`: сеть/статика — не исключение, а `unavailable`. */
export type AdminFinopsResult =
  | { ok: true; data: AdminFinopsData }
  | { ok: false; error: string; status?: number; unavailable?: boolean };
