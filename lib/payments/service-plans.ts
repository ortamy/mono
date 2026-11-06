/**
 * Каталог разовых услуг AEO для гостевого чекаута на `/ai-search`.
 *
 * Почему отдельный модуль, а не `plans.ts`:
 *  - `plans.ts` продаёт подписки виджета ($49/$99/$199) и живёт в
 *    `payment_intents.plan`; AEO — разовая услуга с другими id и другой
 *    операционной моделью (нет `accounts.plan`, нет MRR).
 *  - Совпадение $199 — ловушка: `parseCryptoPlanId('starter')` возвращает
 *    `start` ($49), а `enterprise` стоит $199. Если провести услугу через
 *    подписочный каталог, клиент оплатит не тот продукт. Поэтому id
 *    услуг префиксованы: `aeo_starter`, `aeo_pro`.
 *
 * Цены — единственный источник для сервера. Витрина (`data/lead-gen.ts`)
 * печатает те же $199/$499; расхождение ловит `tests/checkout.test.mts`.
 */

export type AeoServicePlanId = 'aeo_starter' | 'aeo_pro' | 'aeo_competitor';

export interface AeoServicePlan {
  id: AeoServicePlanId;
  /** Название пакета для чека, Telegram и админки. */
  title: string;
  /** Сумма в USD: стейблкоин считаем 1:1 (`usdToStable`). */
  amount: number;
  currency: 'USD';
  /** Одна строка «что входит» для будущего UI; сервер её не использует. */
  summary: string;
}

export const AEO_SERVICE_PLANS: readonly AeoServicePlan[] = [
  {
    id: 'aeo_starter',
    title: 'Starter',
    amount: 199,
    currency: 'USD',
    summary: 'Полный отчёт 24 проверок, llms.txt и JSON-LD, инструкция по внедрению.',
  },
  {
    id: 'aeo_pro',
    title: 'Pro',
    amount: 499,
    currency: 'USD',
    summary: 'Всё из Starter плюс ежемесячный мониторинг упоминаний и отчёт.',
  },
  {
    id: 'aeo_competitor',
    title: 'Competitor',
    amount: 49,
    currency: 'USD',
    summary: 'Аудит конкурента и сравнение с вашим отчётом.',
  },
] as const;

export function isAeoServicePlanId(value: unknown): value is AeoServicePlanId {
  return value === 'aeo_starter' || value === 'aeo_pro' || value === 'aeo_competitor';
}

/** Услуга по id. null — это не AEO-SKU. */
export function aeoServicePlanById(id: unknown): AeoServicePlan | null {
  if (!isAeoServicePlanId(id)) return null;
  return AEO_SERVICE_PLANS.find((plan) => plan.id === id) ?? null;
}
