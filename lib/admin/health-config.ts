import { ADMIN_PAID_PLANS } from './types';
import type { HealthComponentId } from './metrics-types';

/**
 * Константы «Пульса продукта».
 *
 * Модуль изоморфный: его импортирует и серверный расчёт (`health.ts`), и
 * клиентская карточка здоровья (подписи «$990», «20%», «50%»). Поэтому здесь
 * нет ни `fs`, ни Supabase — только числа и веса.
 *
 * Цели намеренно собраны в одном месте: если они разъедутся между сервером и
 * UI, пользователь увидит «MRR $392 из $990» рядом со шкалой, нарисованной по
 * другой цели. Меняя цель, меняйте `HEALTH_SCORE_VERSION` — старые скриншоты и
 * будущие сохранённые отчёты должны явно считаться устаревшими.
 */

/** Версия формулы: участвует в подписи «как считается» и в будущих отчётах. */
export const HEALTH_SCORE_VERSION = 1;

/** Цель по платным клиентам. Раньше жила приватно в metrics.ts. */
export const PAID_CLIENTS_TARGET = 10;

/** Средний ориентир MRR: цель по клиентам × цена тарифа «Рост». */
const GROWTH_PLAN_PRICE = ADMIN_PAID_PLANS.find((plan) => plan.id === 'growth')?.amount ?? 99;
export const MRR_TARGET_USD = PAID_CLIENTS_TARGET * GROWTH_PLAN_PRICE;

/** Цель активной конверсии free → paid, %. */
export const CONVERSION_TARGET_PCT = 20;

/** Цель месячной активности: доля аккаунтов с диалогом за 30 дней, %. */
export const ACTIVE_ACCOUNTS_TARGET_PCT = 50;

/**
 * Веса компонентов. Сумма = 100, поэтому итоговая оценка — взвешенное среднее
 * без дополнительной нормировки.
 */
export const HEALTH_WEIGHTS: Record<HealthComponentId, number> = {
  revenue: 30,
  growth: 20,
  conversion: 25,
  engagement: 15,
  operations: 10,
};
