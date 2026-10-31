/**
 * Тарифы партнёрской программы: SaaS-виджеты и Agent OS Enterprise.
 *
 * Один источник правды для лендинга /partners: калькулятор, таблица ставок в
 * «Условиях» и сравнительный график читают эти данные. Чтобы добавить уровень,
 * достаточно дописать объект в `PARTNER_TRACKS` — UI подхватит его сам.
 *
 * Важно: это презентационный слой. Начисления в кабинете по-прежнему считаются
 * по `referrals.commission_rate` (20%), пока биллинг не перейдёт на сетку:
 * конфиг ниже описывает то, что обещает лендинг, а не финансовую логику.
 */

export type PartnerProductId = 'widgets' | 'agentos';

export interface PartnerTier {
  id: string;
  /** Название уровня для партнёра: Starter, Implementation, Retainer. */
  name: string;
  /** Стоимость контракта в долларах — база для расчёта выплаты. */
  price: number;
  /** '/мес' у подписки и ретейнера; у разовых сделок суффикса нет. */
  priceSuffix?: string;
  /** Ставка партнёра в процентах. */
  rate: number;
  /** Выплата партнёру в долларах. Считается из price и rate, не задаётся руками. */
  payout: number;
  /** '/мес' у повторяющихся выплат, 'разово' у внедрения. */
  payoutSuffix: string;
}

export interface PartnerProductTrack {
  id: PartnerProductId;
  label: string;
  /** Подпись под таблицей уровней внутри вкладки. */
  note: string;
  tiers: PartnerTier[];
}

/** Выплата считается в центах: 99 × 25% = 24.75, без накопления float-хвоста. */
function tier(config: Omit<PartnerTier, 'payout'>): PartnerTier {
  return { ...config, payout: Math.round(config.price * config.rate) / 100 };
}

export const PARTNER_TRACKS: readonly PartnerProductTrack[] = [
  {
    id: 'widgets',
    label: 'SaaS Виджеты',
    note: 'Чем выше тариф, тем выше процент.',
    tiers: [
      tier({
        id: 'starter',
        name: 'Starter',
        price: 49,
        priceSuffix: '/мес',
        rate: 20,
        payoutSuffix: '/мес',
      }),
      tier({
        id: 'growth',
        name: 'Growth',
        price: 99,
        priceSuffix: '/мес',
        rate: 25,
        payoutSuffix: '/мес',
      }),
      tier({
        id: 'premium',
        name: 'Premium',
        price: 199,
        priceSuffix: '/мес',
        rate: 30,
        payoutSuffix: '/мес',
      }),
    ],
  },
  {
    id: 'agentos',
    label: 'Agent OS Enterprise',
    note: 'Выплата за внедрение + пожизненный процент с ретейнера.',
    tiers: [
      tier({
        id: 'discovery',
        name: 'Discovery',
        price: 10000,
        rate: 15,
        payoutSuffix: 'разово',
      }),
      tier({
        id: 'implementation',
        name: 'Implementation',
        price: 100000,
        rate: 15,
        payoutSuffix: 'разово',
      }),
      tier({
        id: 'retainer',
        name: 'Retainer',
        price: 10000,
        priceSuffix: '/мес',
        rate: 10,
        payoutSuffix: '/мес',
      }),
    ],
  },
];

/** Формат денег как в макете: $9.80, $1,500, $15,000. */
export function formatUsd(amount: number, options: { cents?: boolean } = {}): string {
  const fixed = options.cents ? amount.toFixed(2) : String(Math.round(amount));
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `$${grouped}.${fraction}` : `$${grouped}`;
}

/** Компактная цена контракта: $49, $10k, $100k. */
export function formatTierPrice(value: Pick<PartnerTier, 'price'>): string {
  if (value.price >= 1000) {
    const thousands = value.price / 1000;
    return `$${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `$${value.price}`;
}

/**
 * Сравнение «100 виджетов за год vs одна сделка Agent OS» для секции
 * Enterprise Goldmine. Считаем по Starter — самому дешёвому уровню, чтобы
 * обещание на странице было консервативным и проверяемым.
 */
const WIDGET_COMPARISON_COUNT = 100;

const widgetTier = PARTNER_TRACKS[0].tiers[0];
const agentOsTrack = PARTNER_TRACKS[1];
const agentOsImplementation =
  agentOsTrack.tiers.find((item) => item.id === 'implementation') ?? agentOsTrack.tiers[0];

const widgetsMonthly = widgetTier.payout * WIDGET_COMPARISON_COUNT;
const widgetsAnnual = widgetsMonthly * 12;

export const PARTNER_COMPARISON = {
  widgets: {
    count: WIDGET_COMPARISON_COUNT,
    tierName: widgetTier.name,
    rate: widgetTier.rate,
    payoutPerWidget: widgetTier.payout,
    monthly: widgetsMonthly,
    annual: widgetsAnnual,
  },
  agentOs: {
    tierName: agentOsImplementation.name,
    rate: agentOsImplementation.rate,
    payout: agentOsImplementation.payout,
  },
  delta: agentOsImplementation.payout - widgetsAnnual,
};
