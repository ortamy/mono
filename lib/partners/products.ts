import { COMMISSION_RATE } from '../affiliate';
import {
  PARTNER_OFFERS,
  offerCommissionMonths,
  offerRate,
  partnerOfferById,
} from './offers';

/**
 * Продукты партнёрской программы и ставка вознаграждения по каждому.
 *
 * Ставка зависит не от тарифа аккаунта, а от того, что именно партнёр продал.
 * Поэтому продукт хранится в самом начислении (`commissions.product`), а не
 * вычисляется из плана: план аккаунта меняется при продлении, а ставка,
 * применённая к конкретному платежу, меняться не должна.
 *
 * Два поколения продуктов живут одновременно:
 *
 *   • исторические `client_flow | agent_os | custom_architecture` со ставками
 *     20/15/10 — условия, по которым уже есть договорённости. Эти ставки
 *     заморожены: переоценивать прошлые сделки нельзя, даже если лендинг больше
 *     их не продаёт;
 *   • агенты маркетплейса (`PARTNER_OFFERS` в `lib/partners/offers.ts`) — ставка
 *     из `PARTNER_POLICY`: 20% с разовых услуг и внедрений, 25% с подписок.
 *     Новый агент не требует правки этого файла: он появляется в
 *     `PARTNER_OFFERS`, и `commissionRateForProduct` находит его по slug.
 *
 * Модуль изоморфный: его импортируют серверное начисление, админская модалка и
 * тесты. Ни `node:*`, ни `next/server` здесь быть не должно.
 */

/** Исторические id продукта. Порядок — от базы к главному чеку. */
export const PARTNER_PRODUCTS = ['client_flow', 'agent_os', 'custom_architecture'] as const;

/** Исторический продукт программы. */
export type LegacyPartnerProduct = (typeof PARTNER_PRODUCTS)[number];

/**
 * Любой продукт начисления: исторический id или slug агента маркетплейса.
 *
 * Строка, а не закрытый union: каталог пополняется из админки и Supabase, и
 * новый slug не должен требовать релиза типов. Проверка входа — `isPartnerProduct`.
 */
export type PartnerProduct = LegacyPartnerProduct | (string & {});

/** Название для админки и кабинета: совпадает с лендингом /partners. */
export const PARTNER_PRODUCT_LABEL: Record<LegacyPartnerProduct, string> = {
  client_flow: 'Client Flow',
  agent_os: 'Agent OS',
  custom_architecture: 'Custom Architecture',
};

/**
 * Ставка по историческому продукту, проценты.
 *
 * Источник правды для исторических 20/15/10 — здесь: витрина их больше не
 * продаёт (см. `lib/partners/offers.ts`), но закрытые сделки обязаны считаться
 * по прежним ставкам. Тест `tests/partner-commission.test.mts` держит эти числа.
 */
export const PARTNER_PRODUCT_RATE: Record<LegacyPartnerProduct, number> = {
  client_flow: 20,
  agent_os: 15,
  custom_architecture: 10,
};

/** Все допустимые id: исторические и вся полка маркетплейса. */
export const PARTNER_PRODUCT_IDS: readonly string[] = [
  ...PARTNER_PRODUCTS,
  ...PARTNER_OFFERS.map((offer) => offer.id),
];

const LEGACY_PRODUCT_IDS = new Set<string>(PARTNER_PRODUCTS);
const PRODUCT_IDS = new Set<string>(PARTNER_PRODUCT_IDS);

/** Похоже ли значение на id продукта. Не проверяет, существует ли продукт в БД. */
export function isPartnerProduct(value: unknown): value is PartnerProduct {
  return typeof value === 'string' && PRODUCT_IDS.has(value);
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
  if (!product || !PRODUCT_IDS.has(product)) return COMMISSION_RATE;

  if (LEGACY_PRODUCT_IDS.has(product)) {
    return PARTNER_PRODUCT_RATE[product as LegacyPartnerProduct];
  }

  const offer = partnerOfferById(product);
  return offer ? offerRate(offer) : COMMISSION_RATE;
}

/**
 * Окно комиссии для подписки маркетплейса, месяцы; `null` — бессрочно.
 *
 * Исторические продукты возвращают `null` (пожизненные 20/15/10), разовые
 * услуги — тоже `null`: у них окна нет по определению. Окно применяется только
 * к подпискам, и снимок его лежит в `referrals.commission_months`.
 */
export function commissionMonthsForProduct(
  product: PartnerProduct | null | undefined,
): number | null {
  const offer = partnerOfferById(product ?? null);
  return offer ? offerCommissionMonths(offer) : null;
}

/** Человекочитаемое название любого продукта — для Telegram и кабинета. */
export function partnerProductLabel(product: PartnerProduct | null | undefined): string {
  if (!product) return '';
  if (LEGACY_PRODUCT_IDS.has(product)) {
    return PARTNER_PRODUCT_LABEL[product as LegacyPartnerProduct];
  }
  const offer = partnerOfferById(product);
  return offer ? offer.name.ru : product;
}

/** Строка выбора в админке: id, подпись и ставка, которая будет начислена. */
export interface PartnerProductOption {
  id: PartnerProduct;
  label: string;
  rate: number;
}

/**
 * Варианты для админского селекта «Продукт».
 *
 * Исторические продукты идут первыми: если админ активирует старую сделку, он
 * должен видеть прежние 20/15/10, а не ставку маркетплейса.
 */
export const PARTNER_PRODUCT_OPTIONS: readonly PartnerProductOption[] = [
  ...PARTNER_PRODUCTS.map((product) => ({
    id: product as PartnerProduct,
    label: PARTNER_PRODUCT_LABEL[product],
    rate: PARTNER_PRODUCT_RATE[product],
  })),
  ...PARTNER_OFFERS.map((offer) => ({
    id: offer.id,
    label: offer.name.ru,
    rate: offerRate(offer),
  })),
];
