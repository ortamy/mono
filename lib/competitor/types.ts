/**
 * Типы конкурентного AEO-отчёта (upsell «Сравнение за $49»).
 *
 * Контракт изоморфный: `comparison_data` пишет сервер и читает он же, а UI
 * рисует готовую структуру. Никаких текстовых вердиктов здесь нет — только
 * числа и коды, чтобы формулировки остались в словарях локали.
 */

import type {
  AuditBand,
  AuditCategoryId,
  AuditCheckId,
} from '@/lib/aeo-audit/types';

export type CompetitorScanStatus = 'pending' | 'running' | 'completed' | 'failed';

export const COMPETITOR_SCAN_STATUSES: readonly CompetitorScanStatus[] = [
  'pending',
  'running',
  'completed',
  'failed',
];

export interface ComparisonIssue {
  id: AuditCheckId;
  category: AuditCategoryId;
  severity: 'high' | 'medium' | 'low';
  /** Сколько баллов вернёт исправление — сортировка «что важнее». */
  points: number;
}

export interface ComparisonCategory {
  id: AuditCategoryId;
  /** Очки клиента по категории (не взвешенные, из `scoreFacts`). */
  user: number;
  competitor: number;
}

export interface ComparisonData {
  userScore: number | null;
  competitorScore: number | null;
  /**
   * `competitorScore - userScore`. Больше нуля — конкурент обгоняет.
   * null — сравнить нельзя: один из сайтов не прочитан.
   */
  delta: number | null;
  leader: 'user' | 'competitor' | 'tie' | null;
  userBand: AuditBand | null;
  competitorBand: AuditBand | null;
  categories: ComparisonCategory[];
  /** Проблемы, которые есть у обоих. */
  sharedIssues: ComparisonIssue[];
  /** Только у конкурента: это его преимущество. */
  competitorOnlyIssues: ComparisonIssue[];
  /** Только у клиента: здесь он выигрывает. */
  userOnlyIssues: ComparisonIssue[];
  algorithmVersion: string;
  userCheckedAt: string | null;
  competitorCheckedAt: string | null;
  /** Код неполноты, а не текст: UI сам выбирает формулировку. */
  note: 'competitor_unreadable' | 'user_unreadable' | 'own_issues_unavailable' | null;
}

export interface CompetitorReport {
  id: string;
  checkoutId: string;
  auditSessionId: string | null;
  auditUrl: string | null;
  userScore: number | null;
  competitorUrl: string;
  competitorScore: number | null;
  comparisonData: ComparisonData | null;
  scanStatus: CompetitorScanStatus;
  scanAttempts: number;
  scanError: string | null;
  createdAt: string;
  /** Когда началась последняя попытка скана: по нему считается backoff. */
  startedAt: string | null;
  completedAt: string | null;
}
