/**
 * Упущенная выгода: перевод разрыва в баллах в деньги.
 *
 * Одна чистая функция без сети, без БД и без `Date.now()` — её проверяет тест
 * на фиксированных числах, и она же вызывается из `build.ts`.
 *
 * Правила, которые важнее формулы:
 *   1. Нет цели сравнения (мало прогонов в базе, конкуренты не прочитаны) →
 *      `insufficientData: true`, `monthlyUsd: null`. Ноль в этом случае был бы
 *      утверждением «вы ничего не теряете», а мы этого не знаем.
 *   2. Отдаём диапазон, а не одно число: `low` — консервативная оценка (60% от
 *      расчёта по цели), `high` — расчёт по цели (p75 или лучший конкурент).
 *   3. Цель — не «средний сайт», а верхний квартиль: разговор про упущенное
 *      начинается с отставания от сильных, а не от медианы.
 *   4. Все допущения приходят снаружи и показываются клиенту: визиты из AI,
 *      конверсия, средний чек. Мы не прячем их в константы.
 */

import type { AeoImpactAssumptions } from './types';

/** Доля разрыва, которую считаем нижней границей: 60% от расчёта по цели. */
const LOW_SHARE = 0.6;

/**
 * Допущения по умолчанию — для быстрого прогона, когда админ ничего не ввёл.
 * Это стартовая точка диалога, а не «правда»: UI обязан показать их рядом с
 * деньгами и дать изменить.
 */
export const DEFAULT_AEO_ASSUMPTIONS: AeoImpactAssumptions = {
  aiReferredVisits: 800,
  conversion: 0.03,
  avgDealUsd: 250,
};

export type LostRevenueReason = 'no_score' | 'no_target' | 'invalid_assumptions';

export interface LostRevenueRange {
  low: number;
  high: number;
}

export interface LostRevenueInput {
  /** Балл клиента 0–100; `null` — сайт не прочитан. */
  score: number | null;
  /**
   * Цель, к которой тянемся: `benchmark.p75` или лучший конкурент.
   * `null` — сравнивать не с чем.
   */
  targetScore: number | null;
  assumptions: AeoImpactAssumptions;
}

export interface LostRevenueResult {
  /** Разрыв до цели в баллах, не меньше нуля. */
  gap: number | null;
  /** Сколько лидов в месяц не доходит (диапазон). */
  leadsMonth: LostRevenueRange | null;
  /** Диапазон в $/мес. */
  monthlyUsd: LostRevenueRange | null;
  insufficientData: boolean;
  reason: LostRevenueReason | null;
}

function invalidResult(reason: LostRevenueReason): LostRevenueResult {
  return {
    gap: null,
    leadsMonth: null,
    monthlyUsd: null,
    insufficientData: true,
    reason,
  };
}

function isFiniteNumber(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Допущения валидны, только если ими вообще можно считать: визиты не
 * отрицательные, конверсия в (0, 1], чек положительный. Мусор (NaN после
 * парсинга поля ввода) — не «ноль денег», а «считать нечем».
 */
function validAssumptions(input: AeoImpactAssumptions): boolean {
  return (
    isFiniteNumber(input.aiReferredVisits) &&
    input.aiReferredVisits >= 0 &&
    isFiniteNumber(input.conversion) &&
    input.conversion > 0 &&
    input.conversion <= 1 &&
    isFiniteNumber(input.avgDealUsd) &&
    input.avgDealUsd > 0
  );
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
const roundMoney = (value: number): number => Math.round(value);

/**
 * Оценка упущенной выгоды в месяц.
 *
 * Формула: `(target − score)/100 × visits × conversion × deal`. Смысл: разрыв
 * в баллах трактуем как долю AI-трафика, который не доходит до клиента. Это
 * модель, а не измерение, поэтому результат — диапазон и набор допущений.
 *
 * Не бросает ни при каких входах.
 */
export function estimateLostRevenue(input: LostRevenueInput): LostRevenueResult {
  if (input.score === null || !isFiniteNumber(input.score)) return invalidResult('no_score');
  if (input.targetScore === null || !isFiniteNumber(input.targetScore)) {
    return invalidResult('no_target');
  }
  if (!validAssumptions(input.assumptions)) return invalidResult('invalid_assumptions');

  const score = Math.min(100, Math.max(0, input.score));
  const target = Math.min(100, Math.max(0, input.targetScore));
  const gap = Math.max(0, target - score);

  // Цель уже достигнута: терять нечего, но это не «нет данных».
  if (gap === 0) {
    return {
      gap: 0,
      leadsMonth: { low: 0, high: 0 },
      monthlyUsd: { low: 0, high: 0 },
      insufficientData: false,
      reason: null,
    };
  }

  const { aiReferredVisits, conversion, avgDealUsd } = input.assumptions;
  const share = gap / 100;

  const leadsNominal = aiReferredVisits * conversion * share;
  const usdNominal = leadsNominal * avgDealUsd;

  return {
    gap,
    leadsMonth: {
      low: round1(leadsNominal * LOW_SHARE),
      high: round1(leadsNominal),
    },
    monthlyUsd: {
      low: roundMoney(usdNominal * LOW_SHARE),
      high: roundMoney(usdNominal),
    },
    insufficientData: false,
    reason: null,
  };
}

/** Доля одного пункта в общем разрыве: нужна для раскладки денег по проверкам. */
export function shareOfGap(points: number, totalPoints: number): number {
  if (!isFiniteNumber(points) || !isFiniteNumber(totalPoints) || totalPoints <= 0) return 0;
  return Math.min(1, Math.max(0, points / totalPoints));
}
