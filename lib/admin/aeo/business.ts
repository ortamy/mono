/**
 * Бизнес-слой отчёта: что показать владельцу, а не SEO-директору.
 *
 * Здесь нет текстов и вёрстки — только чистые операции:
 *   • сколько ошибок считать в резюме;
 *   • какие три проблемы вынести в список.
 *
 * Порог 4 балла, а не 6: рубрика даёт много проверок весом 4–5, и их полный
 * провал — это уже потеря для клиента. Порог 6 видел только «тяжёлые» проверки
 * и на nextjs.org/stripe.com давал 0 при девяти реальных FAIL'ах.
 */

import type { AuditCheckResult } from '@/lib/aeo-audit/types';

import type { AeoImpactItem } from './types';

/** Потеря баллов, при которой проверка считается критической. */
export const CRITICAL_LOSS_POINTS = 4;

/** Сколько проблем показываем владельцу: больше трёх не читается. */
export const BUSINESS_ISSUES_LIMIT = 3;

/**
 * Проверка — проблема для бизнес-резюме.
 *
 * `unavailable` не считаем: это «мы не смогли посмотреть», а не «сайт плохой».
 * `partial` считаем: баллы потеряны, значит для клиента это ошибка.
 */
function isIssue(check: AuditCheckResult): boolean {
  return (
    check.status !== 'pass' &&
    check.status !== 'unavailable' &&
    check.weight > check.points
  );
}

/** Сколько всего проблем: нужно, чтобы не писать «ошибок нет» при живом FAIL. */
export function countIssues(checks: readonly AuditCheckResult[]): number {
  return checks.filter(isIssue).length;
}

/** Число проверок с потерей ≥ 4 баллов. */
export function countCriticalIssues(checks: readonly AuditCheckResult[]): number {
  return checks.filter(
    (check) => isIssue(check) && check.weight - check.points >= CRITICAL_LOSS_POINTS,
  ).length;
}

/**
 * Число, которое подставляется в «Критических ошибок: X».
 *
 * 1–3 мелких FAIL'а без потерь ≥ 4 всё равно нельзя называть «не нашли»:
 * возвращаем их количество. Если проблем больше трёх — показываем все, даже
 * если каждая по отдельности лёгкая. Рубрика и severity не меняются, это только
 * резюме.
 */
export function countSummaryIssues(checks: readonly AuditCheckResult[]): number {
  const issues = countIssues(checks);
  if (issues === 0) return 0;

  const critical = countCriticalIssues(checks);
  return issues > BUSINESS_ISSUES_LIMIT ? issues : critical > 0 ? critical : issues;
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
    .filter(isIssue)
    .map((check) => ({
      checkId: check.id,
      points: check.weight - check.points,
      usdMonth: null,
    }))
    .sort((left, right) => right.points - left.points)
    .slice(0, limit);
}
