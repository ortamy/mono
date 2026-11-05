import type { MarketplaceTier } from './types';

/**
 * Промокоды маркетплейса.
 *
 * Источник истины — этот файл, а не браузер. Фронтенд показывает скидку только
 * после ответа сервера: если бы сумму считал клиент, он мог бы прислать любую
 * цену, а вебхук сверил бы платёж с `payment_intents.amount_usd` и закрыл его
 * как недоплату. Поэтому DENTAL50 живёт здесь, а применяется в checkout-е.
 *
 * Таблица `promo_codes` намеренно не заводится: пока кампания одна, код в коде
 * дешевле миграции. Когда появятся лимиты на общее число использований,
 * партнёрская атрибуция и несколько кампаний — переезд в БД отдельной фазой.
 *
 * `label` — внутренняя подпись для админки и аудита, в UI не печатается.
 */
export interface PromoCodeRule {
  code: string;
  percent: number;
  label: string;
  /** Ограничение по тарифам; пусто — на любой. */
  tiers?: readonly MarketplaceTier[];
  /** ISO-дата: с этого момента код не действует. */
  validUntil?: string;
  /** Сколько раз один аккаунт может применить код. */
  maxUsesPerAccount?: number;
}

export const PROMO_CODES: readonly PromoCodeRule[] = [
  {
    code: 'DENTAL50',
    percent: 50,
    label: 'Dental launch — 50%',
  },
];

export type PromoRejection = 'empty' | 'unknown' | 'expired' | 'tier' | 'limit';

export interface PromoApplied {
  ok: true;
  code: string;
  percent: number;
  discountUsd: number;
  amountUsd: number;
  label: string;
}

export interface PromoRejected {
  ok: false;
  reason: PromoRejection;
}

export type PromoResolution = PromoApplied | PromoRejected;

/** Коды нечувствительны к регистру и пробелам: «dental50» = «DENTAL50». */
export function normalizePromoCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export interface ResolvePromoInput {
  code: unknown;
  priceUsd: number;
  tier: MarketplaceTier;
  /** Сколько раз этот аккаунт уже применил код (для maxUsesPerAccount). */
  usedCount?: number;
  now?: number;
}

/**
 * Посчитать скидку. Чистая функция: ни базы, ни сети — поэтому проверяется
 * тестом без Supabase. `allowUnpriced` нет осознанно: скидка на товар без цены
 * бессмысленна, а «по запросу» продаётся заявкой, а не счётом.
 */
export function resolvePromo(input: ResolvePromoInput): PromoResolution {
  const code = normalizePromoCode(input.code);
  if (!code) return { ok: false, reason: 'empty' };

  const rule = PROMO_CODES.find((item) => item.code === code);
  if (!rule) return { ok: false, reason: 'unknown' };

  const now = input.now ?? Date.now();
  if (rule.validUntil) {
    const until = Date.parse(rule.validUntil);
    if (Number.isFinite(until) && until <= now) return { ok: false, reason: 'expired' };
  }

  if (rule.tiers && !rule.tiers.includes(input.tier)) {
    return { ok: false, reason: 'tier' };
  }

  if (rule.maxUsesPerAccount !== undefined && (input.usedCount ?? 0) >= rule.maxUsesPerAccount) {
    return { ok: false, reason: 'limit' };
  }

  if (!Number.isFinite(input.priceUsd) || input.priceUsd <= 0) {
    return { ok: false, reason: 'unknown' };
  }

  const percent = Math.min(100, Math.max(0, Math.round(rule.percent)));
  const discountUsd = roundMoney((input.priceUsd * percent) / 100);
  const amountUsd = roundMoney(Math.max(0, input.priceUsd - discountUsd));

  return {
    ok: true,
    code: rule.code,
    percent,
    discountUsd,
    amountUsd,
    label: rule.label,
  };
}
