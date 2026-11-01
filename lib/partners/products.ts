import { COMMISSION_RATE } from '../affiliate';

/**
 * Продукты партнёрской программы и ставка вознаграждения по каждому.
 *
 * Ставка зависит не от тарифа аккаунта, а от того, что именно партнёр продал:
 * Client Flow — recurring-база, Agent OS — пилот, Custom Architecture — главный
 * чек. Поэтому продукт хранится в самом начислении (`commissions.product`), а не
 * вычисляется из плана: план аккаунта меняется при продлении, а ставка,
 * применённая к конкретному платежу, меняться не должна.
 *
 * Модуль изоморфный: его импортируют серверное начисление, админская модалка и
 * тесты. Ни `node:*`, ни `next/server` здесь быть не должно.
 *
 * Совместимость: платёж без продукта (виджет-тариф, крипто-оплата) считается по
 * прежней ставке `COMMISSION_RATE` = 20% из `referrals.commission_rate`. Так
 * старые договорённости не переоцениваются задним числом.
 */

/** Канонические id продукта. Порядок — от базы к главному чеку. */
export const PARTNER_PRODUCTS = ['client_flow', 'agent_os', 'custom_architecture'] as const;

/** Продукт программы. */
export type PartnerProduct = (typeof PARTNER_PRODUCTS)[number];

/** Название для админки и кабинета: совпадает с лендингом /partners. */
export const PARTNER_PRODUCT_LABEL: Record<PartnerProduct, string> = {
  client_flow: 'Client Flow',
  agent_os: 'Agent OS',
  custom_architecture: 'Custom Architecture',
};

/**
 * Ставка партнёра по продукту, проценты.
 *
 * Источник правды для 20/15/10 — здесь, а не в `lib/partner-tiers.ts`: тот файл
 * описывает витрину (цены, «Лестница», калькулятор), а это — деньги. Значения
 * обязаны совпадать: расхождение означает, что партнёру обещают одну ставку, а
 * платят другую. Тест `tests/partner-commission.test.mts` сверяет обе таблицы.
 */
export const PARTNER_PRODUCT_RATE: Record<PartnerProduct, number> = {
  client_flow: 20,
  agent_os: 15,
  custom_architecture: 10,
};

/** Похоже ли значение на id продукта. Не проверяет, существует ли продукт в БД. */
export function isPartnerProduct(value: unknown): value is PartnerProduct {
  return typeof value === 'string' && (PARTNER_PRODUCTS as readonly string[]).includes(value);
}

/**
 * Продукт из внешнего ввода или null.
 *
 * Ввод приходит из тела админского запроса: мусор должен тихо означать «продукт
 * не указан» (наследие прежнего поведения), а не ломать активацию тарифа.
 */
export function partnerProductOrNull(value: unknown): PartnerProduct | null {
  return isPartnerProduct(value) ? value : null;
}

/**
 * Ставка для начисления. Без продукта — ставка по умолчанию (20%).
 *
 * Значение возвращается в процентах: `commissionAmount()` ждёт проценты, а не
 * доли, и 20 здесь — это 20%, а не 2000%.
 */
export function commissionRateForProduct(product: PartnerProduct | null | undefined): number {
  if (!isPartnerProduct(product)) return COMMISSION_RATE;
  return PARTNER_PRODUCT_RATE[product];
}
