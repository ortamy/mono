/**
 * Каталог платного аддона интеллекта (C1).
 *
 * Цены не зашиты числом: упаковка Mindful / Super Smart ещё не зафиксирована в
 * прайсе, а выдуманная цифра в checkout хуже честного «пока недоступно».
 * Поэтому цена приходит из env, а кабинет показывает кнопку покупки только когда
 * цена задана. Один и тот же каталог читают создание счёта, вебхук и витрина
 * кабинета — расхождение цены между экраном и списанием исключено.
 */

export type AddonLevel = 'mindful' | 'super-smart';

export const ADDON_LEVELS: AddonLevel[] = ['mindful', 'super-smart'];

export const ADDON_TITLES: Record<AddonLevel, string> = {
  mindful: 'Mindful',
  'super-smart': 'Super Smart',
};

export const ADDON_RANK: Record<AddonLevel, number> = {
  mindful: 1,
  'super-smart': 2,
};

/** Срок одного оплаченного периода. Продление добавляет его к текущему сроку. */
export const DEFAULT_ADDON_TERM_DAYS = 30;

export interface AddonProduct {
  /** Уровень одновременно служит SKU: в `payments.plan` и `payment_intents.plan`. */
  id: AddonLevel;
  level: AddonLevel;
  title: string;
  /** Сумма в USD за один период. */
  amount: number;
  currency: 'USD';
  termDays: number;
}

export function isAddonLevel(value: unknown): value is AddonLevel {
  return value === 'mindful' || value === 'super-smart';
}

/**
 * Цена из env. Ноль/мусор/отрицательное значение означают «не настроено», а не
 * «бесплатно»: бесплатный аддон — это тихая раздача уровня.
 */
function priceFromEnv(raw: string | undefined): number {
  if (!raw) return 0;
  const amount = Number(raw.trim().replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) return 0;
  return Math.round(amount * 100) / 100;
}

export function addonTermDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.INTELLIGENCE_ADDON_DAYS?.trim();
  if (!raw) return DEFAULT_ADDON_TERM_DAYS;
  const days = Number(raw);
  if (!Number.isFinite(days)) return DEFAULT_ADDON_TERM_DAYS;
  return Math.min(365, Math.max(1, Math.round(days)));
}

/**
 * Настроенные уровни. Если цена не задана, уровня нет в каталоге: создать счёт
 * на него нельзя, и витрина не обещает покупку.
 */
export function addonProducts(env: NodeJS.ProcessEnv = process.env): AddonProduct[] {
  const termDays = addonTermDays(env);
  const prices: Record<AddonLevel, number> = {
    mindful: priceFromEnv(env.INTELLIGENCE_MINDFUL_PRICE_USD),
    'super-smart': priceFromEnv(env.INTELLIGENCE_SUPER_SMART_PRICE_USD),
  };

  return ADDON_LEVELS.map((level) => {
    const amount = prices[level];
    if (amount <= 0) return null;
    return {
      id: level,
      level,
      title: ADDON_TITLES[level],
      amount,
      currency: 'USD' as const,
      termDays,
    };
  }).filter((product): product is AddonProduct => product !== null);
}

export function addonProduct(
  level: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): AddonProduct | null {
  if (!isAddonLevel(level)) return null;
  return addonProducts(env).find((product) => product.id === level) ?? null;
}

/** Дней до новой даты: срок считается от момента оплаты, а не от полуночи. */
export function addonExpiryFrom(now: number, product: AddonProduct): string {
  return new Date(now + product.termDays * 24 * 60 * 60 * 1000).toISOString();
}
