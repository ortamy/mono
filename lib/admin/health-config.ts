import type { HealthComponentId, HealthGroupId } from './metrics-types';

/**
 * Константы «Пульса продукта» (Health Score v2).
 *
 * Модуль изоморфный: его импортирует и серверный расчёт (`health.ts`), и
 * клиентская карточка здоровья (подписи «$290», «95%»). Поэтому здесь нет ни
 * `fs`, ни Supabase — только числа и веса.
 *
 * v2 отличается от v1 тремя вещами:
 *   1. Появился второй поток — B2A (x402). У него своя цель, свои компоненты и
 *      свои ограничения; MRR к нему не применяется.
 *   2. Цель B2B считается по живому SKU `os-base` ($29), а не по удалённому
 *      тарифу «Рост» ($99). Раньше ориентир $990 был завышен в 3,4 раза.
 *   3. Итог — взвешенное среднее трёх групп (B2B/B2A/Ops), а не пяти
 *      компонентов, и поверх него действуют жёсткие caps.
 *
 * Меняя цели или веса, поднимайте `HEALTH_SCORE_VERSION`: старые скриншоты и
 * сохранённые отчёты должны считаться устаревшими.
 */

/** Версия формулы: участвует в подписи «как считается» и в отчётах. */
export const HEALTH_SCORE_VERSION = 2;

/** Цель по платным клиентам B2B. */
export const PAID_CLIENTS_TARGET = 10;

/**
 * Живой SKU Agent OS — `os-base` за $29/мес (миграция 107). Именно он
 * продаётся; тарифы $49/$99/$199 остались только в ручной активации.
 */
export const OS_BASE_PRICE_USD = 29;

/** Ориентир MRR B2B: цель по клиентам × живой SKU. */
export const MRR_TARGET_USD = PAID_CLIENTS_TARGET * OS_BASE_PRICE_USD;

/** Цель активной конверсии free → paid, %. */
export const CONVERSION_TARGET_PCT = 20;

/** Цель месячной активности: доля аккаунтов с диалогом за 30 дней, %. */
export const ACTIVE_ACCOUNTS_TARGET_PCT = 50;

/** Доля платных, которые не должны истечь/просрочиться, %. */
export const RETENTION_TARGET_PCT = 90;

/* -------------------------------------------------------------------------- */
/* B2A: цели x402                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Цели B2A — провизорные: владелец ещё не назвал план по агентской выручке.
 * Пока они заданы как «минимальный осмысленный поток», а не как обещание.
 * Когда появится решение, менять здесь и поднимать версию формулы.
 */
export const B2A_CALLS_TARGET_30D = 100;
export const B2A_REVENUE_TARGET_USD_30D = 100;
export const B2A_PAYERS_TARGET_30D = 3;
export const B2A_SETTLE_TARGET_PCT = 95;
export const B2A_AVAILABILITY_TARGET_PCT = 99.5;

/** Веса групп в итоговой оценке. Сумма = 100. */
export const HEALTH_GROUP_WEIGHTS: Record<HealthGroupId, number> = {
  b2b: 35,
  b2a: 45,
  ops: 20,
};

/** Веса компонентов B2B. Сумма = 100. */
export const HEALTH_WEIGHTS: Record<HealthComponentId, number> = {
  revenue: 30,
  conversion: 25,
  retention: 15,
  engagement: 15,
  growth: 15,
};
