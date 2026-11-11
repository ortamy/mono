/**
 * Бизнес-слой отчёта: что показать владельцу, а не SEO-директору.
 *
 * Здесь нет текстов и вёрстки — только две чистые операции:
 *   • сколько «критических» ошибок считать в резюме;
 *   • какие три проблемы вынести в список.
 *
 * Порог 6 баллов — тот же, что `severity: high` в рубрике
 * (`lib/aeo-audit/rubric.ts`): если назвать критическими все провалы, резюме
 * начнёт врать («Критических ошибок: 18»). Если высоких нет — честно `0`.
 */

import type { AuditCheckResult } from '@/lib/aeo-audit/types';

import type { AeoImpactItem } from './types';

/** Потеря баллов, при которой проверка считается критической (как high). */
export const CRITICAL_LOSS_POINTS = 6;

/** Сколько проблем показываем владельцу: больше трёх не читается. */
export const BUSINESS_ISSUES_LIMIT = 3;

/**
 * Число проверок, которые «горят»: провалены/частичны и потеряли ≥ 6 баллов.
 * У старых отчётов без `checks` возвращает 0, а не выдуманное число.
 */
export function countCriticalIssues(checks: readonly AuditCheckResult[]): number {
  return checks.filter(
    (check) =>
      check.status !== 'pass' && check.weight - check.points >= CRITICAL_LOSS_POINTS,
  ).length;
}

/**
 * Топ проблем для владельца.
 *
 * Основной источник — `impact.items`: это уже топ-3 по потерянным баллам и
 * деньгам, посчитанный в `build.ts`. Fallback — отсортировать `checks` сами:
 * он нужен старым отчётам и тестам без impact. Никаких новых проверок и
 * пересчёта баллов здесь нет.
 */
export function selectBusinessIssues(
  checks: readonly AuditCheckResult[],
  items: readonly AeoImpactItem[],
  limit = BUSINESS_ISSUES_LIMIT,
): AeoImpactItem[] {
  if (items.length > 0) return items.slice(0, limit);

  return checks
    .filter((check) => check.status !== 'pass' && check.weight > check.points)
    .map((check) => ({
      checkId: check.id,
      points: check.weight - check.points,
      usdMonth: null,
    }))
    .sort((left, right) => right.points - left.points)
    .slice(0, limit);
}
