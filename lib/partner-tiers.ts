/**
 * Условия партнёрской программы: три уровня high-ticket.
 *
 * Один источник правды для лендингов /partners и /en/partners: калькулятор,
 * таблица ставок, карточка «Лестница» и FAQ читают эти данные. Чтобы добавить
 * или переставить уровень, достаточно поправить `PARTNER_TRACKS` — UI подхватит
 * сам, а тест `tests/partners.test.mts` проверит арифметику.
 *
 * Шкала: Client Flow (recurring-база) → Agent OS (пилот, вход в проект) →
 * Custom Architecture (главный чек). Ретейнера в программе нет, старых
 * SaaS-тарифов за виджеты тоже: партнёр продаёт системы, а не виджеты.
 *
 * ВАЖНО о связи с бэкендом (актуально с 2026-11-01):
 * начисление бывает двух видов. Платёж без продукта — виджет-тариф, криптооплата —
 * считается по `referrals.commission_rate` = 20% (`lib/affiliate.ts`). Контракт
 * программы (Client Flow / Agent OS / Custom Architecture) админ отмечает в
 * активации тарифа полем `product`, и ставка берётся по продукту из
 * `lib/partners/products.ts`: 20/15/10. Эти две таблицы обязаны совпадать —
 * расхождение значит, что партнёру обещают одну ставку, а платят другую;
 * `tests/partner-commission.test.mts` сверяет их напрямую.
 *
 * Сумма начисления всегда приводится к валюте выплаты (USD): платёж в лари
 * делится на курс `MONO_GEL_PER_USD`, а не считается долларом.
 */

/** Продукт программы. Порядок и есть лестница: база → вход → главный чек. */
export type PartnerProductId = 'clientflow' | 'agentos' | 'enterprise';

/** Язык публичных лендингов программы. */
export type PartnerLang = 'ru' | 'en';

/**
 * Как платит клиент и как получает партнёр: разово за контракт/этап или
 * ежемесячно за подписку. Строка вместо готового '/мес' — чтобы один и тот же
 * конфиг рендерился по-русски и по-английски (`periodLabel`).
 */
export type PartnerPeriod = 'one-time' | 'monthly';

export interface PartnerTier {
  id: string;
  /** Название строки контракта: Setup, Subscription, Pilot, Architecture. */
  name: string;
  /** Стоимость контракта в долларах — база для расчёта выплаты. */
  price: number;
  /** 'monthly' у повторяющейся цены (подписка), иначе цена разовая. */
  pricePeriod?: PartnerPeriod;
  /** Ставка партнёра в процентах. */
  rate: number;
  /** Выплата партнёру в долларах. Считается из price и rate, не задаётся руками. */
  payout: number;
  /** 'monthly' у повторяющихся выплат, 'one-time' у разовых. */
  payoutPeriod: PartnerPeriod;
}

export interface PartnerProductTrack {
  id: PartnerProductId;
  /** Название продукта: оно же подпись вкладки в калькуляторе. */
  label: string;
  tiers: PartnerTier[];
}

/** Выплата считается в центах: 1000 × 20% = 200, без накопления float-хвоста. */
function tier(config: Omit<PartnerTier, 'payout'>): PartnerTier {
  return { ...config, payout: Math.round(config.price * config.rate) / 100 };
}

export const PARTNER_TRACKS: readonly PartnerProductTrack[] = [
  {
    id: 'clientflow',
    label: 'Client Flow',
    tiers: [
      tier({
        id: 'setup',
        name: 'Setup',
        price: 1000,
        rate: 20,
        payoutPeriod: 'one-time',
      }),
      tier({
        id: 'subscription',
        name: 'Subscription',
        price: 300,
        pricePeriod: 'monthly',
        rate: 20,
        payoutPeriod: 'monthly',
      }),
    ],
  },
  {
    id: 'agentos',
    label: 'Agent OS',
    tiers: [
      tier({
        id: 'pilot',
        name: 'Pilot',
        price: 5000,
        rate: 15,
        payoutPeriod: 'one-time',
      }),
    ],
  },
  {
    id: 'enterprise',
    label: 'Custom Architecture',
    tiers: [
      tier({
        id: 'architecture',
        name: 'Architecture',
        price: 100000,
        rate: 10,
        payoutPeriod: 'one-time',
      }),
    ],
  },
];

/** Формат денег как в макете: $60, $750, $2,760, $10,000. */
export function formatUsd(amount: number, options: { cents?: boolean } = {}): string {
  const fixed = options.cents ? amount.toFixed(2) : String(Math.round(amount));
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `$${grouped}.${fraction}` : `$${grouped}`;
}

/** Компактная цена контракта: $300, $5k, $100k. */
export function formatTierPrice(value: Pick<PartnerTier, 'price'>): string {
  if (value.price >= 1000) {
    const thousands = value.price / 1000;
    return `$${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `$${value.price}`;
}

/** Подпись периода по языку: '/мес' и 'разово' против '/mo' и 'one-time'. */
export function periodLabel(period: PartnerPeriod, lang: PartnerLang): string {
  if (period === 'monthly') return lang === 'en' ? '/mo' : '/мес';
  return lang === 'en' ? 'one-time' : 'разово';
}

/** Цена строкой с периодом: «$300/мес» или «$5k разово». */
export function formatTierPriceWithPeriod(tier: PartnerTier, lang: PartnerLang): string {
  const price = formatTierPrice(tier);
  return tier.pricePeriod === 'monthly' ? `${price}${periodLabel('monthly', lang)}` : price;
}

/**
 * Сравнение «3 Client Flow vs 1 пилот Agent OS vs 1 Custom Architecture» для
 * секции «Лестница».
 *
 * Считаем по фактическим контрактам: Client Flow приносит setup + подписку,
 * поэтому его годовая выплата складывается из двух строк. Числа не задаются
 * руками — иначе копирайт разъедется с тарифами при первой же правке.
 */
const CLIENT_FLOW_COMPARISON_COUNT = 3;

const clientFlowSetup = PARTNER_TRACKS[0].tiers[0];
const clientFlowSubscription = PARTNER_TRACKS[0].tiers[1];
const agentOsPilot = PARTNER_TRACKS[1].tiers[0];
const enterpriseArchitecture = PARTNER_TRACKS[2].tiers[0];

/** Сколько получает партнёр с одного клиента Client Flow за первый год. */
export const CLIENT_FLOW_PER_CLIENT_YEAR_ONE =
  clientFlowSetup.payout + clientFlowSubscription.payout * 12;

const clientFlowsTotal = CLIENT_FLOW_PER_CLIENT_YEAR_ONE * CLIENT_FLOW_COMPARISON_COUNT;

export const PARTNER_COMPARISON = {
  clientFlows: {
    count: CLIENT_FLOW_COMPARISON_COUNT,
    rate: clientFlowSetup.rate,
    setupPrice: clientFlowSetup.price,
    monthlyPrice: clientFlowSubscription.price,
    perClientYearOne: CLIENT_FLOW_PER_CLIENT_YEAR_ONE,
    setupPerClient: clientFlowSetup.payout,
    monthlyPerClient: clientFlowSubscription.payout,
    setupTotal: clientFlowSetup.payout * CLIENT_FLOW_COMPARISON_COUNT,
    monthlyTotal: clientFlowSubscription.payout * CLIENT_FLOW_COMPARISON_COUNT,
    total: clientFlowsTotal,
  },
  agentOs: {
    name: agentOsPilot.name,
    price: agentOsPilot.price,
    rate: agentOsPilot.rate,
    payout: agentOsPilot.payout,
  },
  enterprise: {
    name: enterpriseArchitecture.name,
    price: enterpriseArchitecture.price,
    rate: enterpriseArchitecture.rate,
    payout: enterpriseArchitecture.payout,
  },
  /** Насколько 3 Client Flow за первый год обгоняют один пилот Agent OS. */
  clientFlowsBeatAgentOs: clientFlowsTotal - agentOsPilot.payout,
  /** Во сколько раз выплата с Enterprise больше пачки из 3 Client Flow. */
  enterpriseVsClientFlows: enterpriseArchitecture.payout / clientFlowsTotal,
  /** Во сколько раз выплата с Enterprise больше одного пилота Agent OS. */
  enterpriseVsAgentOs: enterpriseArchitecture.payout / agentOsPilot.payout,
  /** Сколько клиентов Client Flow нужно на выплату одного Enterprise-контракта. */
  enterpriseVsClientFlowClients: enterpriseArchitecture.payout / CLIENT_FLOW_PER_CLIENT_YEAR_ONE,
  /** Через сколько месяцев один Client Flow догоняет разовую выплату за пилот. */
  agentOsBreakEvenMonths: Math.ceil(
    (agentOsPilot.payout - clientFlowSetup.payout) / clientFlowSubscription.payout,
  ),
} as const;
