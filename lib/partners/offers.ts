import { commissionAmount } from '@/lib/affiliate';

import { roundMoney } from './money';

/**
 * Витрина партнёрской программы: что продаём и сколько с этого платят.
 *
 * Один источник правды для публичной страницы (`/partners`, `/en/partners`) и
 * для биллинга (`lib/partners/products.ts`): новый агент добавляется одной
 * строкой в `PARTNER_OFFERS`, а лестница, каталог, калькулятор и начисление
 * подхватывают её сами. Ни один компонент не знает имён продуктов.
 *
 * Почему ставка зависит от модели оплаты, а не от продукта: продуктов в
 * маркетплейсе становится больше каждый месяц, а правил оплаты — два. Если
 * привязать процент к агенту, каждая новинка требует правки лендинга, биллинга и
 * договора. Поэтому `PARTNER_POLICY` — два числа на всю экосистему:
 *   • разовая услуга / внедрение — 20% с платежа;
 *   • подписка — 25% с первых 3 месяцев по каждому клиенту.
 *
 * Исключение — связки (`category: 'bundle'`): это тоже подписки, но ставку 20%
 * для них зафиксировал владелец (решение ниже политики 25%). Поэтому процент
 * задаётся явным `rateOverride`, а саму `PARTNER_POLICY` не трогаем. Окно при
 * этом общее: `PARTNER_POLICY.subscription.months` (3 месяца) — связка продаётся
 * как подписка, и партнёр получает 20% с первых трёх платежей клиента.
 *
 * Цены и названия агентов совпадают с карточками каталога
 * (`data/marketplace.ts`). Это не дублирование «на глаз»: тест
 * `tests/partner-commission.test.mts` сверяет каждую позицию с сидом, и
 * расхождение валит тест, а не тихо врёт на странице.
 *
 * Модуль изоморфный: его импортируют серверный биллинг, серверный лендинг и
 * клиентский калькулятор. Ни `node:*`, ни `next/server`, ни React здесь быть не
 * должно.
 */

/** Как клиент платит за продукт. */
export type PartnerMonetization =
  /** Разовая услуга или аудит: деньги приходят один раз. */
  | { kind: 'one-time'; priceUsd: number }
  /** Подписка: платёж повторяется каждый месяц. */
  | { kind: 'subscription'; priceUsd: number; pricePeriod: 'month' }
  /** Внедрение: разовый контракт с ценой «от». */
  | { kind: 'enterprise'; fromPriceUsd: number };

/** Модель комиссии. Внедрение платит как разовая услуга, поэтому его здесь нет. */
export type PartnerCommissionModel = 'one-time' | 'subscription';

/** Категории каталога. Совпадают со слагом `category` в маркетплейсе. */
export type PartnerCategory =
  | 'audit'
  | 'marketing'
  | 'support'
  | 'ops'
  | 'sales'
  | 'hr'
  | 'analytics'
  | 'bundle';

/** Порядок категорий на странице и в `<optgroup>` калькулятора. */
export const PARTNER_CATEGORY_ORDER: readonly PartnerCategory[] = [
  'audit',
  'marketing',
  'support',
  'ops',
  'sales',
  'hr',
  'analytics',
  'bundle',
];

/**
 * Правила программы, проценты.
 *
 * `months` — сколько месяцев партнёр получает комиссию с подписки одного
 * клиента; `null` — бессрочно (как было до 2026-11). У разовой услуги окна нет:
 * комиссия одна.
 *
 * Снимок окна хранится в `referrals.commission_months` (миграция 102): смена
 * политики не должна менять условия уже приведённых клиентов.
 */
export const PARTNER_POLICY = {
  'one-time': { rate: 20, months: 0 },
  subscription: { rate: 25, months: 3 },
} as const satisfies Record<PartnerCommissionModel, { rate: number; months: number | null }>;

/**
 * Окно комиссии для новой связки «партнёр → клиент».
 *
 * В `referrals.commission_months` пишется именно оно. Старые связки остаются с
 * `null` (пожизненные 20% по прежним условиям): задним числом договорённости не
 * переоцениваются.
 */
export const REFERRAL_COMMISSION_MONTHS: number | null = PARTNER_POLICY.subscription.months;

/**
 * Позиция программы.
 *
 * `id` — он же slug товара в маркетплейсе: по нему открывается карточка, и по
 * нему биллинг находит ставку. Поэтому id не переименовывается: на нём уже
 * могут висеть начисления.
 */
export interface PartnerOffer {
  /** = slug карточки маркетплейса (или свой id у позиций без карточки). */
  id: string;
  /** Название агента как в каталоге; два языка, чтобы не дублировать словарь. */
  name: { ru: string; en: string };
  category: PartnerCategory;
  monetization: PartnerMonetization;
  /** Куда ведёт карточка. По умолчанию — поиск по каталогу этим slug. */
  href?: string;
  /**
   * Личная ставка позиции. Не заполнять без финансового решения: по умолчанию
   * работает `PARTNER_POLICY`, и именно она обещана на странице. Единственное
   * исключение — связки: у них 20% вместо 25% по решению владельца.
   */
  rateOverride?: number;
}

/**
 * Полка программы. Порядок внутри категории — порядок массива.
 *
 * Цены — Standard-тариф карточки в `data/marketplace.ts`. Enterprise — не
 * карточка каталога, а отдельный контракт внедрения со своим лендингом. Связок
 * в сиде каталога нет: это отдельные пакеты, поэтому сверка с `data/marketplace.ts`
 * их не касается.
 */
export const PARTNER_OFFERS: readonly PartnerOffer[] = [
  {
    id: 'ax-designer',
    name: { ru: 'AX-дизайнер', en: 'AX Designer' },
    category: 'audit',
    monetization: { kind: 'one-time', priceUsd: 99 },
  },
  {
    id: 'aeo-auditor',
    name: { ru: 'AEO-аудитор', en: 'AEO Auditor' },
    category: 'marketing',
    monetization: { kind: 'one-time', priceUsd: 49 },
  },
  {
    id: 'cro-inspector',
    name: { ru: 'CRO-инспектор', en: 'CRO Inspector' },
    category: 'marketing',
    monetization: { kind: 'subscription', priceUsd: 149, pricePeriod: 'month' },
  },
  {
    id: 'content-agent',
    name: { ru: 'Контент-агент', en: 'Content Agent' },
    category: 'marketing',
    monetization: { kind: 'subscription', priceUsd: 79, pricePeriod: 'month' },
  },
  {
    id: 'support-quality',
    name: { ru: 'Support Quality', en: 'Support Quality' },
    category: 'support',
    monetization: { kind: 'subscription', priceUsd: 99, pricePeriod: 'month' },
  },
  {
    id: 'legal-compliance',
    name: { ru: 'Legal & Compliance', en: 'Legal & Compliance' },
    category: 'ops',
    monetization: { kind: 'one-time', priceUsd: 199 },
  },
  {
    id: 'ai-financial-analyst',
    name: { ru: 'AI Financial Analyst', en: 'AI Financial Analyst' },
    category: 'ops',
    monetization: { kind: 'one-time', priceUsd: 299 },
  },
  {
    id: 'enterprise',
    name: { ru: 'AI-внедрение', en: 'AI implementation' },
    category: 'ops',
    monetization: { kind: 'enterprise', fromPriceUsd: 10_000 },
    href: '/enterprise/',
  },
  {
    id: 'sales-outreach',
    name: { ru: 'Sales Outreach', en: 'Sales Outreach' },
    category: 'sales',
    monetization: { kind: 'subscription', priceUsd: 149, pricePeriod: 'month' },
  },
  {
    id: 'hr-lead-hunter',
    name: { ru: 'HR Lead Hunter', en: 'HR Lead Hunter' },
    category: 'hr',
    monetization: { kind: 'subscription', priceUsd: 99, pricePeriod: 'month' },
  },
  {
    id: 'research-agent',
    name: { ru: 'Research-агент', en: 'Research Agent' },
    category: 'analytics',
    monetization: { kind: 'one-time', priceUsd: 149 },
  },
  {
    // Связка — подписка, но со ставкой 20%: исключение из политики 25%,
    // зафиксированное владельцем. Окно берётся из PARTNER_POLICY (3 месяца).
    id: 'bundle-ai-visibility',
    name: { ru: 'AI-видимость', en: 'AI visibility' },
    category: 'bundle',
    monetization: { kind: 'subscription', priceUsd: 252.45, pricePeriod: 'month' },
    rateOverride: 20,
  },
  {
    id: 'bundle-sales-team',
    name: { ru: 'Отдел продаж под ключ', en: 'Sales team' },
    category: 'bundle',
    monetization: { kind: 'subscription', priceUsd: 337.45, pricePeriod: 'month' },
    rateOverride: 20,
  },
];

/** Быстрый поиск позиции по id. Неизвестный id — `null`, а не исключение. */
const OFFERS_BY_ID = new Map<string, PartnerOffer>(
  PARTNER_OFFERS.map((offer) => [offer.id, offer]),
);

export function partnerOfferById(id: string | null | undefined): PartnerOffer | null {
  if (!id) return null;
  return OFFERS_BY_ID.get(id) ?? null;
}

/** Модель комиссии позиции: внедрение считаем как разовую услугу. */
export function offerModel(offer: PartnerOffer): PartnerCommissionModel {
  return offer.monetization.kind === 'subscription' ? 'subscription' : 'one-time';
}

/** Цена, с которой считается комиссия. У внедрения — нижняя граница «от». */
export function offerPrice(offer: PartnerOffer): number {
  return offer.monetization.kind === 'enterprise'
    ? offer.monetization.fromPriceUsd
    : offer.monetization.priceUsd;
}

/** Ставка позиции: личная, если задана, иначе из политики по модели оплаты. */
export function offerRate(offer: PartnerOffer): number {
  return offer.rateOverride ?? PARTNER_POLICY[offerModel(offer)].rate;
}

/** Окно комиссии подписки; `null` — бессрочно или позиция разовая. */
export function offerCommissionMonths(offer: PartnerOffer): number | null {
  return offerModel(offer) === 'subscription' ? PARTNER_POLICY.subscription.months : null;
}

/** Ссылка на карточку: каталог ищет по slug, поиск витрины уже это умеет. */
export function offerHref(offer: PartnerOffer): string {
  return offer.href ?? `/marketplace/?q=${encodeURIComponent(offer.id)}`;
}

/** Название на языке страницы. Неизвестный язык — русский, а не пустая строка. */
export function offerName(offer: PartnerOffer, lang: 'ru' | 'en'): string {
  return offer.name[lang] || offer.name.ru;
}

/**
 * Деньги в долларах: `$2,000`, с копейками — `$39.80`.
 *
 * Округление до цента то же, что в `commissionAmount()`: копейки появляются
 * только там, где их реально начисляют (20% от $199 = $39.80), а целые суммы не
 * печатаются как «$2,000.00».
 */
export function formatUsd(amount: number, options: { cents?: boolean } = {}): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const fixed = options.cents ? safe.toFixed(2) : String(Math.round(safe));
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `$${grouped}.${fraction}` : `$${grouped}`;
}

/** Сколько платит один клиент: разово, за месяц подписки и за первый год. */
export interface PartnerEarning {
  /** Комиссия с разового платежа; 0 у подписки. */
  oneTimeUsd: number;
  /** Комиссия с подписки за месяц; 0 у разовой услуги. */
  monthlyUsd: number;
  /** Окно повторов в месяцах; 0 — разовая, `null` — бессрочно. */
  months: number | null;
  /**
   * Сколько приносит один клиент за первый год.
   *
   * Для подписки с окном 3 месяца это `monthly × 3`, а не «12 месяцев
   * подписки»: после окна комиссия не начисляется. Для бессрочной — 12 месяцев,
   * потому что горизонт страницы всё равно год.
   */
  perClientUsd: number;
}

export function partnerEarning(offer: PartnerOffer): PartnerEarning {
  const price = offerPrice(offer);
  const rate = offerRate(offer);

  if (offerModel(offer) === 'subscription') {
    // Округление — та же функция, что в начислении комиссии: страница и
    // биллинг не могут разойтись на копейку.
    const monthly = commissionAmount(price, rate);
    const months = offerCommissionMonths(offer);
    return {
      oneTimeUsd: 0,
      monthlyUsd: monthly,
      months,
      perClientUsd: roundMoney(monthly * (months ?? 12)),
    };
  }

  const oneTime = commissionAmount(price, rate);
  return { oneTimeUsd: oneTime, monthlyUsd: 0, months: 0, perClientUsd: oneTime };
}

/** Доход по месяцам при постоянном потоке клиентов. */
export interface RevenuePlan {
  /** Доход по месяцам, индекс 0 — первый месяц. */
  months: number[];
  /** Быстрые деньги: что приходит в первом месяце. */
  firstMonthUsd: number;
  /** Устойчивый месяц после разгона подписок. */
  steadyMonthlyUsd: number;
  /** Сколько партнёр получает за весь горизонт (по умолчанию год). */
  totalUsd: number;
}

/**
 * Доход при постоянном потоке: `clientsPerMonth` новых клиентов каждый месяц.
 *
 * В месяц `m` приходит `clientsPerMonth` разовых платежей и по одному платежу с
 * каждой подписки, открытой за последние `months` месяцев. Отсюда разгон
 * 1 → 2 → 3 и плато: это не «средний MRR», а честный денежный поток.
 *
 * `months: null` — подписка платит, пока платит клиент, поэтому поток растёт
 * линейно весь горизонт.
 */
export function revenuePlan(
  earning: PartnerEarning,
  clientsPerMonth: number,
  horizon = 12,
): RevenuePlan {
  const clients = Number.isFinite(clientsPerMonth) ? Math.max(0, Math.floor(clientsPerMonth)) : 0;
  const length = Number.isFinite(horizon) ? Math.max(1, Math.floor(horizon)) : 12;
  const months: number[] = [];

  for (let index = 1; index <= length; index += 1) {
    const active = earning.months === null ? index : Math.min(index, earning.months);
    months.push(roundMoney(clients * (earning.oneTimeUsd + earning.monthlyUsd * active)));
  }

  // Плато: у разовой услуги — с первого месяца, у подписки — после окна,
  // у бессрочной — последний месяц горизонта (раньше дохода просто меньше).
  const plateau =
    earning.months === null ? length - 1 : Math.max(0, Math.min(length, earning.months) - 1);

  return {
    months,
    firstMonthUsd: months[0] ?? 0,
    steadyMonthlyUsd: months[plateau] ?? 0,
    totalUsd: roundMoney(months.reduce((sum, value) => sum + value, 0)),
  };
}

/** Позиции по категориям в порядке `PARTNER_CATEGORY_ORDER`; пустые пропускаются. */
export function partnerOffersByCategory(): { category: PartnerCategory; offers: PartnerOffer[] }[] {
  const groups: { category: PartnerCategory; offers: PartnerOffer[] }[] = [];

  for (let index = 0; index < PARTNER_CATEGORY_ORDER.length; index += 1) {
    const category = PARTNER_CATEGORY_ORDER[index];
    const offers = PARTNER_OFFERS.filter((offer) => offer.category === category);
    if (offers.length > 0) groups.push({ category, offers });
  }

  return groups;
}

/** Диапазон выплат по модели оплаты: «от $9.80 до $59.80 за сделку». */
export interface PartnerModelRange {
  model: PartnerCommissionModel;
  count: number;
  minUsd: number;
  maxUsd: number;
}

/**
 * Сводка «три способа заработать» для лестницы.
 *
 * Считается из тех же позиций, поэтому новая цена или новый агент меняют
 * диапазон без правки компонентов. Пустая модель в результат не попадает.
 */
export function partnerModelRanges(): PartnerModelRange[] {
  const models: PartnerCommissionModel[] = ['one-time', 'subscription'];
  const ranges: PartnerModelRange[] = [];

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    const payouts = PARTNER_OFFERS.filter((offer) => offerModel(offer) === model).map((offer) => {
      const earning = partnerEarning(offer);
      return model === 'subscription' ? earning.monthlyUsd : earning.oneTimeUsd;
    });

    if (payouts.length === 0) continue;

    ranges.push({
      model,
      count: payouts.length,
      minUsd: Math.min(...payouts),
      maxUsd: Math.max(...payouts),
    });
  }

  return ranges;
}
