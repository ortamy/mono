/**
 * Технический слой AEO-аудита: 24 проверки → группы по категориям.
 *
 * Данные уже приходят в `result.checks`: ID, категория, вес, баллы, статус и
 * сырая причина (`evidence`). Здесь нет ни DOM, ни сети — модуль только
 * раскладывает проверки и считает сводку, поэтому один и тот же чек-лист
 * показывают вкладка модалки, PDF и PNG, и они не расходятся.
 *
 * Статус в техническом отчёте бинарный: `Pass` или `Fail`. Рубрика умеет
 * `partial` (проверка выполнена частично), и такой результат считается `Fail`:
 * проверка не пройдена, но её вклад виден в баллах `points/weight`. Это честнее
 * зелёной галочки на половине проверки.
 */

import { AUDIT_CATEGORY_ORDER } from '@/data/ai-audit';
import type {
  AuditCategoryId,
  AuditCategoryResult,
  AuditCheckResult,
  AuditStatus,
} from '@/lib/aeo-audit/types';

export type AuditTechStatus = 'pass' | 'fail';

export interface AuditTechGroup {
  category: AuditCategoryId;
  checks: AuditCheckResult[];
  /** Вес категории в общей оценке (из `result.categories`). */
  weight: number;
  /** Сколько баллов категория принесла. */
  points: number;
  pass: number;
  fail: number;
}

export interface AuditTechTotals {
  total: number;
  pass: number;
  fail: number;
  points: number;
  weight: number;
}

/** Бинарный статус для технического отчёта: всё, кроме pass, — fail. */
export function auditTechStatus(status: AuditStatus): AuditTechStatus {
  return status === 'pass' ? 'pass' : 'fail';
}

export function isAuditTechPass(check: Pick<AuditCheckResult, 'status'>): boolean {
  return auditTechStatus(check.status) === 'pass';
}

/**
 * Сводка по всем проверкам.
 *
 * `points` — сумма вкладов, а не итоговый скор: cap (закрытый доступ) применяется
 * в рубрике уже после проверок. Для чек-листа важнее честная сумма баллов, чем
 * повторный cap.
 */
export function auditTechTotals(checks: readonly AuditCheckResult[]): AuditTechTotals {
  let pass = 0;
  let points = 0;
  let weight = 0;

  for (const check of checks) {
    if (isAuditTechPass(check)) pass += 1;
    points += check.points;
    weight += check.weight;
  }

  return { total: checks.length, pass, fail: checks.length - pass, points, weight };
}

/**
 * Группирует проверки в порядке рубрики (`AUDIT_CATEGORY_ORDER`).
 *
 * Веса и баллы категории берём из `result.categories`, если они есть: рубрика
 * считает их один раз, и дублировать арифметику в UI не нужно. Проверки внутри
 * категории сохраняют порядок `result.checks` — он же порядок рубрики.
 */
export function groupAuditChecks(
  checks: readonly AuditCheckResult[],
  categories: readonly AuditCategoryResult[] = [],
): AuditTechGroup[] {
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  return AUDIT_CATEGORY_ORDER.flatMap((category) => {
    const groupChecks = checks.filter((check) => check.category === category);
    if (groupChecks.length === 0) return [];

    const aggregate = categoryById.get(category);
    const pass = groupChecks.filter(isAuditTechPass).length;

    return [
      {
        category,
        checks: groupChecks,
        weight:
          aggregate?.weight ?? groupChecks.reduce((sum, check) => sum + check.weight, 0),
        points:
          aggregate?.points ?? groupChecks.reduce((sum, check) => sum + check.points, 0),
        pass,
        fail: groupChecks.length - pass,
      },
    ];
  });
}

/**
 * Подставляет значения в шаблон словаря (`{total}`, `{pass}`…).
 *
 * Один шаблон на экран, PDF и PNG: переводятся только формулировки, а не
 * арифметика. Неизвестный плейсхолдер остаётся как есть — тест поймает опечатку
 * в словаре, а человек не увидит пустую строку.
 */
export function fillAuditTechCopy(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
