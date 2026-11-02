import { intelligenceRank } from '@/lib/agents/intelligence';
import { accountById, setIntelligenceLevel } from '@/lib/accounts/server';
import type { Account, IntelligenceLevel } from '@/lib/accounts/types';
import { intelligenceExpired } from '@/lib/accounts/types';
import { logSystemEvent } from '@/lib/admin/audit';
import { createPayment, findPaymentByNote } from '@/lib/admin/payments';
import type { PaidPlan } from '@/lib/admin/types';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

import type { AddonProduct } from './addons';
import {
  attachPurchasePayment,
  claimPurchaseExpiry,
  createPendingPurchase,
  markPurchaseGranted,
  type IntelligencePurchase,
} from './intelligence-purchases';

/**
 * Выдача оплаченного аддона интеллекта.
 *
 * Отличие от `activatePlan`: тариф меняет `accounts.plan`, а аддон — только
 * `intelligence_level` + `intelligence_expires_at`. Сегмент и подписка остаются
 * нетронутыми: клиент может купить Mindful на SMB и не получить Mid-Market
 * кабинет.
 *
 * Идемпотентность: `intelligence_purchases.note` (адрес счёта) уникален.
 * Повторный вебхук не продлевает срок второй раз; он только дозаписывает
 * платёж, если первая попытка упала между выдачей и книгой выручки.
 */

export interface ActivateAddonInput {
  accountId: string;
  product: AddonProduct;
  provider: string;
  providerPaymentId: string;
  amountUsd: number;
  paidAt: string;
  note: string;
  source?: 'webhook' | 'reconcile';
  /** Для тестов: фиксированное «сейчас», чтобы срок не зависел от часов. */
  now?: number;
}

export interface ActivateAddonResult {
  status: 'activated' | 'duplicate';
  expiresAt: string;
  /** true — оплата ниже уже активного уровня: деньги приняты, уровень не понижен. */
  downgradeIgnored: boolean;
  paymentId: string | null;
}

/** Проверка до выставления счёта: нельзя купить то, что уже входит в тариф. */
export interface AddonPurchaseCheck {
  allowed: boolean;
  reason?: 'lower-active' | 'included-in-tier' | 'already-active' | 'not-configured';
  renewal?: boolean;
  currentLevel: IntelligenceLevel;
}

export function canBuyAddon(account: Account, level: AddonProduct['level'], now = Date.now()): AddonPurchaseCheck {
  const currentLevel = account.intelligenceLevel ?? 'standard';
  const targetRank = intelligenceRank(level);
  const currentRank = intelligenceRank(currentLevel);
  const purchased = account.intelligenceLevelPurchased ?? null;
  const hasExpiry =
    typeof account.intelligenceExpiresAt === 'string' && account.intelligenceExpiresAt.trim().length > 0;
  const activePurchased =
    purchased !== null &&
    purchased === level &&
    !intelligenceExpired(account.intelligenceExpiresAt, now);

  if (targetRank < currentRank) {
    return { allowed: false, reason: 'lower-active', currentLevel };
  }

  // Явно выданный бессрочный уровень не продаём повторно: продление затёрло бы
  // бессрочность конечной датой.
  if (purchased === level && !hasExpiry) {
    return { allowed: false, reason: 'already-active', currentLevel };
  }

  if (targetRank === currentRank && !activePurchased) {
    // Уровень уже действует, но не из купленного аддона — значит его дал сегмент.
    // Платить за то же самое не предлагаем.
    return { allowed: false, reason: 'included-in-tier', currentLevel };
  }

  return { allowed: true, renewal: activePurchased, currentLevel };
}

/**
 * Новый срок аддона.
 *
 * Продление того же уровня добавляет период к текущему сроку (клиент не теряет
 * оплаченные дни). Апгрейд начинает новый период с момента оплаты: остаток
 * младшего уровня не переносится, иначе апгрейд давал бы бесплатные дни.
 */
function nextAddonExpiry(options: {
  account: Account;
  product: AddonProduct;
  now: number;
}): { level: IntelligenceLevel; expiresAt: string; downgradeIgnored: boolean } {
  const { account, product, now } = options;
  const currentLevel = account.intelligenceLevel ?? 'standard';
  const currentRank = intelligenceRank(currentLevel);
  const targetRank = intelligenceRank(product.level);
  const purchased = account.intelligenceLevelPurchased ?? null;
  const currentExpiryMs =
    account.intelligenceExpiresAt && !intelligenceExpired(account.intelligenceExpiresAt, now)
      ? Date.parse(account.intelligenceExpiresAt)
      : Number.NaN;

  if (targetRank < currentRank) {
    // Старый счёт на младший уровень: деньги уже пришли, но понижать активный
    // уровень нельзя. Оставляем как есть и предупреждаем админа.
    return {
      level: currentLevel,
      expiresAt: account.intelligenceExpiresAt ?? new Date(now).toISOString(),
      downgradeIgnored: true,
    };
  }

  const isRenewal =
    purchased === product.level &&
    Number.isFinite(currentExpiryMs) &&
    account.intelligenceExpiresAt !== null &&
    account.intelligenceExpiresAt !== undefined;
  const base = isRenewal && Number.isFinite(currentExpiryMs) ? Math.max(now, currentExpiryMs) : now;

  return {
    level: product.level,
    expiresAt: new Date(base + product.termDays * 24 * 60 * 60 * 1000).toISOString(),
    downgradeIgnored: false,
  };
}

function dateOnly(iso: string): string {
  const parsed = Date.parse(iso);
  return (Number.isFinite(parsed) ? new Date(parsed) : new Date()).toISOString().slice(0, 10);
}

/** Дозаписывает строку выручки, если её ещё нет. Возвращает id платежа или null. */
async function ensurePaymentRow(input: {
  purchase: IntelligencePurchase;
  product: AddonProduct;
  paidAt: string;
}): Promise<string | null> {
  if (input.purchase.paymentId) return input.purchase.paymentId;

  try {
    const existing = await findPaymentByNote(input.purchase.note);
    if (existing) {
      await attachPurchasePayment(input.purchase.id, existing.id).catch(() => undefined);
      return existing.id;
    }

    const payment = await createPayment({
      accountId: input.purchase.accountId,
      plan: input.product.level as PaidPlan,
      amount: Math.round(input.purchase.amountUsd * 100) / 100,
      currency: 'USD',
      paidAt: dateOnly(input.paidAt),
      method: 'crypto',
      note: input.purchase.note,
      createdBy: 'payments:blockbee',
      provider: input.purchase.provider,
      providerPaymentId: input.purchase.providerPaymentId,
    });
    await attachPurchasePayment(input.purchase.id, payment.id).catch(() => undefined);
    return payment.id;
  } catch (error) {
    // Деньги и уровень уже выданы; отсутствие строки в книге — инцидент, который
    // нужно увидеть, но не повод откатывать доступ. Повтор вебхука дозапишет.
    console.error(
      '[payments/intelligence] payment row not written:',
      error instanceof Error ? error.message : error,
    );
    await sendTelegram(
      [
        '⚠️ <b>Аддон выдан, но платёж не записан</b>',
        `Аккаунт: <code>${escapeHtml(input.purchase.accountId)}</code>`,
        `Уровень: ${escapeHtml(input.product.title)}`,
        `Ключ: <code>${escapeHtml(input.purchase.note)}</code>`,
      ].join('\n'),
    ).catch(() => undefined);
    return null;
  }
}

async function notifyAddonActivated(input: {
  purchase: IntelligencePurchase;
  product: AddonProduct;
  expiresAt: string;
  downgradeIgnored: boolean;
  source: 'webhook' | 'reconcile';
}): Promise<void> {
  const account = await accountById(input.purchase.accountId).catch(() => null);
  const who = account ? `${account.clinicName || 'без названия'} · ${account.email}` : input.purchase.accountId;

  const lines = [
    '🧠 <b>Аддон интеллекта оплачен</b>',
    `Уровень: <b>${escapeHtml(input.product.title)}</b> — $${escapeHtml(String(input.purchase.amountUsd))}`,
    `Срок: до ${escapeHtml(input.expiresAt.slice(0, 10))}`,
    `Клиент: ${escapeHtml(who)}`,
    `Платёж: <code>${escapeHtml(input.purchase.providerPaymentId ?? input.purchase.note)}</code>`,
  ];

  if (input.downgradeIgnored) {
    lines.push('⚠️ Оплачен уровень ниже активного — уровень не понижен, проверьте вручную.');
  }
  if (input.source === 'reconcile') {
    lines.push('ℹ️ Активировано сверкой: вебхук не дошёл.');
  }

  await sendTelegram(lines.join('\n'));
}

export async function activateIntelligenceAddon(
  input: ActivateAddonInput,
): Promise<ActivateAddonResult> {
  const note = input.note.slice(0, 1000);
  const now = input.now ?? Date.now();

  const { purchase } = await createPendingPurchase({
    accountId: input.accountId,
    level: input.product.level,
    amountUsd: input.amountUsd,
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    note,
  });

  if (purchase.status === 'granted') {
    const paymentId = await ensurePaymentRow({ purchase, product: input.product, paidAt: input.paidAt });
    return {
      status: 'duplicate',
      expiresAt: purchase.expiresAt ?? new Date(now).toISOString(),
      downgradeIgnored: false,
      paymentId,
    };
  }

  const account = await accountById(input.accountId);
  if (!account) throw new Error(`Аккаунт не найден: ${input.accountId}`);

  const next = nextAddonExpiry({ account, product: input.product, now });

  // Срок фиксируем в журнале ДО выдачи. Если процесс упадёт после
  // `setIntelligenceLevel`, повторный вебхук возьмёт ту же дату, а не прибавит
  // ещё один период. Параллельные ретраи тоже сходятся на одной дате.
  const intendedExpiry = await claimPurchaseExpiry(purchase.id, next.expiresAt);
  next.expiresAt = intendedExpiry;

  if (!next.downgradeIgnored) {
    await setIntelligenceLevel(account.id, next.level, intendedExpiry);
  }

  // Сначала фиксируем выдачу, потом книгу выручки: повторный вебхук увидит
  // `granted` и не продлит срок ещё раз, но дозапишет платёж.
  await markPurchaseGranted(purchase.id, next.expiresAt, input.providerPaymentId);
  const grantedPurchase: IntelligencePurchase = {
    ...purchase,
    status: 'granted',
    expiresAt: next.expiresAt,
    providerPaymentId: input.providerPaymentId,
  };
  const paymentId = await ensurePaymentRow({
    purchase: grantedPurchase,
    product: input.product,
    paidAt: input.paidAt,
  });

  await logSystemEvent({
    actor: `system:payments:${input.provider}`,
    action: 'intelligence_purchased',
    entityType: 'account',
    entityId: account.id,
    details: {
      level: next.level,
      purchasedLevel: input.product.level,
      termDays: input.product.termDays,
      amountUsd: Math.round(input.amountUsd * 100) / 100,
      currency: 'USD',
      expiresAt: next.expiresAt,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      note,
      downgradeIgnored: next.downgradeIgnored,
      source: input.source ?? 'webhook',
      paymentId,
    },
  }).catch((error: unknown) => {
    console.warn(
      '[payments/intelligence] audit log failed:',
      error instanceof Error ? error.message : error,
    );
  });

  await notifyAddonActivated({
    purchase: grantedPurchase,
    product: input.product,
    expiresAt: next.expiresAt,
    downgradeIgnored: next.downgradeIgnored,
    source: input.source ?? 'webhook',
  }).catch((error: unknown) => {
    console.warn(
      '[payments/intelligence] telegram notify failed:',
      error instanceof Error ? error.message : error,
    );
  });

  return {
    status: 'activated',
    expiresAt: next.expiresAt,
    downgradeIgnored: next.downgradeIgnored,
    paymentId,
  };
}
