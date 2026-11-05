import { addonProduct, isAddonLevel, type AddonLevel, type AddonProduct } from './addons';
import {
  cryptoPlanById,
  parseCryptoPlanId,
  type CryptoPaymentPlan,
  type CryptoPlanId,
} from './plans';
import {
  aeoServicePlanById,
  isAeoServicePlanId,
  type AeoServicePlanId,
} from './service-plans';

/**
 * SKU счёта: тариф подписки или уровень аддона.
 *
 * Один тип на `payment_intents`, токен счёта и книгу выручки. Тарифы и аддон
 * различаются полем `kind`, а не префиксом в строке: так старые счета и токены
 * остаются валидными, а админка печатает один и тот же каталог подписей.
 */
export type PaymentSku = CryptoPlanId | AddonLevel | AeoServicePlanId | 'agent';

/**
 * Сентинел агентского платежа.
 *
 * Цена и срок агента живут в БД каталога, а `resolvePaymentSku` синхронный,
 * поэтому для `agent` он возвращает null: конкретный SKU резолвится асинхронно
 * в `lib/marketplace/payments.ts` (resolveAgentPaymentSku).
 */
export const AGENT_SKU = 'agent' as const;

export function isAgentSku(value: unknown): value is typeof AGENT_SKU {
  return value === AGENT_SKU;
}

export type ResolvedPaymentSku =
  | { kind: 'plan'; id: CryptoPlanId; title: string; amount: number; currency: 'USD' }
  | {
      kind: 'addon';
      id: AddonLevel;
      level: AddonLevel;
      title: string;
      amount: number;
      currency: 'USD';
      termDays: number;
      product: AddonProduct;
    }
  /**
   * Разовая AEO-услуга. Отдельный kind, а не «план»: `accounts.plan` её не
   * знает, `activatePlan` к ней неприменим, а `payments.plan` — подписочная
   * книга. Обрабатывается только гостевой checkout-сессией.
   */
  | { kind: 'service'; id: AeoServicePlanId; title: string; amount: number; currency: 'USD' };

/** Разбор без проверки цены: нужен токенам, пережившим смену env. */
export function parsePaymentSku(value: unknown): PaymentSku | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;

  if (normalized === AGENT_SKU) return AGENT_SKU;

  // AEO-услуги проверяем до подписочных алиасов: `starter` — это $49-подписка,
  // а `aeo_starter` — разовая услуга за $199. Пересечения быть не должно.
  if (isAeoServicePlanId(normalized)) return normalized;

  const plan = parseCryptoPlanId(normalized);
  if (plan) return plan;

  return isAddonLevel(normalized) ? normalized : null;
}

/**
 * SKU, который можно выставить в счёт. `null` — неизвестен или цена аддона не
 * настроена; в обоих случаях создавать счёт нельзя.
 */
export function resolvePaymentSku(
  value: unknown,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedPaymentSku | null {
  const sku = parsePaymentSku(value);
  if (!sku) return null;

  // Агент резолвится асинхронно из каталога: синхронный резолвер его не знает.
  if (isAgentSku(sku)) return null;

  if (isAeoServicePlanId(sku)) {
    const service = aeoServicePlanById(sku);
    if (!service) return null;
    return {
      kind: 'service',
      id: service.id,
      title: service.title,
      amount: service.amount,
      currency: service.currency,
    };
  }

  if (isAddonLevel(sku)) {
    const product = addonProduct(sku, env);
    if (!product) return null;
    return {
      kind: 'addon',
      id: product.id,
      level: product.level,
      title: product.title,
      amount: product.amount,
      currency: product.currency,
      termDays: product.termDays,
      product,
    };
  }

  const plan = cryptoPlanById(sku);
  if (!plan) return null;
  return {
    kind: 'plan',
    id: plan.id,
    title: plan.title,
    amount: plan.amount,
    currency: plan.currency,
  };
}

/** Подпись SKU для админки и уведомлений: без знания env. */
export function paymentSkuLabel(value: unknown): string {
  const sku = parsePaymentSku(value);
  if (!sku) return typeof value === 'string' ? value : '—';
  if (isAgentSku(sku)) return 'Agent';

  const service = aeoServicePlanById(sku);
  if (service) return service.title;

  if (isAddonLevel(sku)) {
    return sku === 'mindful' ? 'Mindful' : 'Super Smart';
  }
  const plan: CryptoPaymentPlan | null = cryptoPlanById(sku);
  return plan?.title ?? sku;
}
