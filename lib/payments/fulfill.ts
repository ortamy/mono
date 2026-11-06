import type { ParsedPaymentToken } from './blockbee';
import { activatePlan } from './activate';
import { activateIntelligenceAddon } from './intelligence-activate';
import { resolveAgentPaymentSku, type AgentResolvedSku } from '@/lib/marketplace/payments';
import {
  activateAgentPayment,
  activateBundlePayment,
} from '@/lib/marketplace/activate';
import type { PaymentIntent } from './intents';
import { resolvePaymentSku, type ResolvedPaymentSku } from './sku';

/**
 * Единая точка «что оплачено → что выдать».
 *
 * До маркетплейса диспетчер был продублирован в вебхуке и в сверке. Второй тип
 * товара делает такую копию опасной: потерянный вебхук активировал бы не тот
 * товар, а исправление пришлось бы вносить дважды. Здесь одна функция, а
 * callback/reconcile только передают ей данные.
 */

export type PaidSku = ResolvedPaymentSku | AgentResolvedSku;

export interface FulfillPaidSkuInput {
  sku: PaidSku;
  accountId: string;
  orderId?: string | null;
  note: string;
  provider: 'blockbee';
  providerPaymentId: string;
  amountUsd: number;
  paidAt: string;
  source: 'webhook' | 'reconcile';
  forwardedUsd?: number;
  paymentIntentId?: string | null;
}

export interface FulfillPaidSkuResult {
  status: 'activated' | 'duplicate';
}

/**
 * Разрешить SKU из токена + интента.
 *
 * Для агента productId/tier берём сначала из токена (он подписан), затем из
 * интента (создан сервером). Для тарифа/аддона — прежний синхронный каталог.
 */
export async function resolveSkuForClaims(
  claims: ParsedPaymentToken,
  intent: PaymentIntent | null,
): Promise<PaidSku | null> {
  if (claims.planId === 'agent') {
    const productId = claims.productId ?? intent?.productId ?? null;
    const tier = claims.tier ?? intent?.tier ?? null;
    if (!productId || !tier) return null;
    // allowUnavailable: счёт уже выставлен; если товар успели архивировать,
    // оплату всё равно надо превратить в доступ (политика «деньги → доступ»).
    return resolveAgentPaymentSku(productId, tier, { allowUnavailable: true });
  }

  return resolvePaymentSku(claims.planId);
}

/**
 * Ожидаемая сумма.
 *
 * У аддона и агента цена могла измениться после выставления счёта: клиент платил
 * по той цифре, которую видел, поэтому берём сумму интента. У тарифа цена
 * каталога стабильна — fallback на неё безопасен.
 */
export function expectedUsdForSku(
  sku: PaidSku,
  intent: PaymentIntent | null,
  claimsAmount?: number | null,
): number {
  if (sku.kind === 'addon' || sku.kind === 'agent') {
    if (intent && intent.amountUsd > 0) return intent.amountUsd;
    // Страховка: интент мог не записаться, но сумма подписана в токене.
    if (typeof claimsAmount === 'number' && Number.isFinite(claimsAmount) && claimsAmount > 0) {
      return claimsAmount;
    }
  }
  return sku.amount;
}

export async function fulfillPaidSku(input: FulfillPaidSkuInput): Promise<FulfillPaidSkuResult> {
  const { sku } = input;

  if (sku.kind === 'agent') {
    /*
     * Связка — тот же платёжный конверт (planId 'agent', один счёт), но выдача
     * другая: раскрываем состав заказа в N установок. Ветка выбрана по
     * productKind, а не по наличию components: у одиночного агента их нет.
     */
    if (sku.productKind === 'bundle') {
      const result = await activateBundlePayment({
        accountId: input.accountId,
        productId: sku.productId,
        tier: sku.tier,
        amountUsd: input.amountUsd,
        note: input.note,
        orderId: input.orderId ?? null,
        provider: 'blockbee',
        providerPaymentId: input.providerPaymentId,
        paidAt: input.paidAt,
        source: input.source,
        paymentIntentId: input.paymentIntentId ?? null,
        termDays: sku.termDays,
      });
      return { status: result.status === 'duplicate' ? 'duplicate' : 'activated' };
    }

    const result = await activateAgentPayment({
      accountId: input.accountId,
      productId: sku.productId,
      tier: sku.tier,
      amountUsd: input.amountUsd,
      note: input.note,
      orderId: input.orderId ?? null,
      provider: 'blockbee',
      providerPaymentId: input.providerPaymentId,
      paidAt: input.paidAt,
      source: input.source,
      paymentIntentId: input.paymentIntentId ?? null,
      termDays: sku.termDays,
    });
    return { status: result.status };
  }

  /*
   * AEO-услуга не проходит через `activatePlan`: у неё нет `accounts.plan`, а
   * разовый платёж нельзя класть в подписочную книгу `payments`. Её
   * обрабатывает гостевая checkout-сессия (`lib/payments/checkout.ts`).
   * Бросаем, чтобы случайная подстановка service-SKU в старый путь не
   * активировала «Премиум» за $199.
   */
  if (sku.kind === 'service') {
    throw new Error('AEO-услуга активируется через гостевую checkout-сессию, а не activatePlan');
  }

  if (sku.kind === 'addon') {
    const result = await activateIntelligenceAddon({
      accountId: input.accountId,
      product: sku.product,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      amountUsd: input.amountUsd,
      paidAt: input.paidAt,
      note: input.note,
      source: input.source,
    });
    return { status: result.status === 'duplicate' ? 'duplicate' : 'activated' };
  }

  const result = await activatePlan({
    accountId: input.accountId,
    planId: sku.id,
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    amountUsd: sku.amount,
    paidAt: input.paidAt,
    note: input.note,
    source: input.source,
    forwardedUsd: input.forwardedUsd,
  });
  return { status: result.status === 'duplicate' ? 'duplicate' : 'activated' };
}
