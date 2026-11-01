import { accountById, updateAccountPlan } from '@/lib/accounts/server';
import { nextPlanExpiry } from '@/lib/accounts/lifecycle';
import { logSystemEvent } from '@/lib/admin/audit';
import { createPayment, findPaymentByNote } from '@/lib/admin/payments';
import type { PaidPlan } from '@/lib/admin/types';
import { createCommissionForPayment, type CommissionResult } from '@/lib/partners/server';
import type { PartnerProduct } from '@/lib/partners/products';
import { escapeHtml, sendTelegram } from '@/lib/telegram';
import { cryptoPlanById, type CryptoPlanId } from './plans';

/**
 * Активация оплаченного тарифа — единственное место, где платёж превращается в
 * подписку.
 *
 * Модуль провайдер-нейтральный: отличие BlockBee от Confirmo (и от любого
 * следующего шлюза) — только в том, как пришло подтверждение. Что делать после
 * него, решается здесь и одинаково для всех: аккаунт получает тариф, в книгу
 * выручки ложится строка платежа, в audit log — след, админу — сообщение.
 *
 * Идемпотентность держится на `note`, а не на памяти процесса: провайдер может
 * повторить вебхук через сутки и после рестарта, а `payments.note` переживает и
 * то, и другое. Поэтому же в миграции 017 появляется unique-индекс на `note`.
 */

/** Известные шлюзы. Новый провайдер добавляется сюда, а не в условие `if`. */
export type PaymentProviderId = 'blockbee' | 'confirmo';

export const PROVIDER_LABELS: Record<PaymentProviderId, string> = {
  blockbee: 'BlockBee',
  confirmo: 'Confirmo',
};

export interface ActivatePlanInput {
  accountId: string;
  planId: CryptoPlanId;
  provider: PaymentProviderId;
  /** id платежа на стороне провайдера: uuid у BlockBee, id счёта у Confirmo. */
  providerPaymentId: string;
  /** Фактически полученная сумма в USD (до комиссии сети, после комиссии шлюза). */
  amountUsd: number;
  /** ISO-время оплаты. */
  paidAt: string;
  /** Ключ идемпотентности: обязан быть одинаковым при повторе вебхука. */
  note: string;
  /**
   * Сколько реально пришло после комиссии шлюза (например, 48.51 из 49).
   * В выручку идёт цена тарифа, а это значение — для сверки с блокчейном.
   */
  forwardedUsd?: number;
  /** true — сумма/статус вызывают сомнение: тариф включаем, админа предупреждаем. */
  manual?: boolean;
  /** Откуда узнали об оплате: вебхук или cron-сверка. */
  source?: 'webhook' | 'reconcile';
  /**
   * Продукт партнёрской программы, если платёж — контракт, а не виджет-тариф.
   * Крипто-каталог (`plans.ts`) продаёт только виджеты, поэтому обычно пусто:
   * тогда партнёр получает прежние 20% из `referrals.commission_rate`.
   */
  product?: PartnerProduct | null;
}

export interface ActivatePlanResult {
  status: 'activated' | 'duplicate';
  paymentId: string | null;
}

/** Заметка платежа: одновременно человекочитаемый след и ключ идемпотентности. */
export function paymentNote(provider: PaymentProviderId, providerPaymentId: string): string {
  const label = PROVIDER_LABELS[provider] ?? provider;
  return `${label} payment ${providerPaymentId}`.slice(0, 200);
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/** `paid_at` в БД — тип date, поэтому время отбрасываем; мусор заменяем на сегодня. */
function dateOnly(paidAt: string): string {
  const parsed = Date.parse(paidAt);
  const date = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  return date.toISOString().slice(0, 10);
}

/**
 * Включает тариф и пишет платёж.
 *
 * Порядок важен: сначала проверяем дубликат, потому что повторный вебхук не
 * должен ни переписать plan, ни добавить вторую строку в выручку.
 *
 * Ошибка записи платежа НЕ откатывает тариф: клиент уже заплатил, и оставлять
 * его без доступа из-за сбоя вставки хуже, чем разобраться с записью вручную.
 * Поэтому запись платежа идёт после активации, а её ошибка летит в лог и в
 * Telegram, но не в ответ провайдеру (иначе он будет ретраить вечно).
 */
export async function activatePlan(input: ActivatePlanInput): Promise<ActivatePlanResult> {
  const note = input.note.slice(0, 1000);
  const existing = await findPaymentByNote(note);
  if (existing) {
    return { status: 'duplicate', paymentId: existing.id };
  }

  const plan = cryptoPlanById(input.planId);
  if (!plan) {
    throw new Error(`Неизвестный тариф в платеже: ${input.planId}`);
  }

  // Срок подписки считается от текущего: криптооплата продлевает тариф, а не
  // включает его «навсегда». Раньше у платного аккаунта не было даты вообще, и
  // MRR рос монотонно — клиент, ушедший в прошлом месяце, оставался в выручке.
  const account = await accountById(input.accountId);
  const expiresAt = nextPlanExpiry(account?.planExpiresAt ?? null, input.paidAt, 1);

  await updateAccountPlan(input.accountId, plan.id, {
    startedAt: new Date().toISOString(),
    expiresAt,
  });

  let paymentId: string | null = null;
  try {
    const payment = await createPayment({
      accountId: input.accountId,
      plan: plan.id as PaidPlan,
      amount: roundMoney(input.amountUsd),
      currency: 'USD',
      paidAt: dateOnly(input.paidAt),
      method: 'crypto',
      note,
      createdBy: `payments:${input.provider}`,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      valueForwarded: input.forwardedUsd,
    });
    paymentId = payment.id;
  } catch (error) {
    // Порядок «сначала план, потом платёж» оставлен намеренно: если платёж не
    // записался, повтор вебхука найдёт по `note` дубликат и активацию заново не
    // сделает — то есть платёж-first на текущем коде оставил бы деньги без
    // тарифа навсегда. Но молча вернуть «activated» нельзя: BlockBee тогда
    // решит, что доставил, и ретраев не будет, а в книге выручки не останется
    // строки. Поэтому предупреждаем и отдаём ошибку наверх — вебхук ответит
    // не-2xx, придёт повтор, и строка допишется.
    console.error(
      '[payments/activate] payment row not written:',
      error instanceof Error ? error.message : error,
    );
    await sendTelegram(
      [
        '⚠️ <b>Тариф включён, но платёж не записан</b>',
        `Аккаунт: <code>${escapeHtml(input.accountId)}</code>`,
        `Тариф: ${escapeHtml(plan.title)}`,
        `Провайдер: ${escapeHtml(PROVIDER_LABELS[input.provider] ?? input.provider)}`,
        `Ключ: <code>${escapeHtml(note)}</code>`,
        'Проверьте таблицу payments и журнал приложения.',
      ].join('\n'),
    ).catch(() => undefined);

    throw error;
  }

  /**
   * Партнёрское начисление с криптоплатежа.
   *
   * До этой правки комиссию создавала только админская активация тарифа
   * (`app/api/admin/accounts/plan`), а вебхук провайдера — нет: клиент,
   * пришедший от партнёра и оплативший криптой, не приносил партнёру ничего, и
   * это было не видно ни в одном отчёте.
   *
   * Ошибка начисления не отменяет активацию и не роняет вебхук: деньги уже
   * приняты, тариф включён. `paymentId` — ключ идемпотентности, поэтому даже
   * повтор вебхука в обход проверки по `note` не начислит дважды.
   */
  let partnerCommission: CommissionResult | null = null;
  if (paymentId) {
    try {
      partnerCommission = await createCommissionForPayment({
        accountId: input.accountId,
        amount: roundMoney(input.amountUsd),
        currency: 'USD',
        product: input.product ?? null,
        paymentId,
      });
    } catch (commissionError) {
      console.error(
        '[payments/activate] partner commission failed:',
        commissionError instanceof Error ? commissionError.message : commissionError,
      );
    }
  }

  // Имя действия и структура details совпадают с админской активацией
  // (`plan_activated` + `details.to`) намеренно. Раньше здесь стояло
  // `plan.activated` + `details.plan`, а метрика фильтровала по первому имени и
  // читала `details.to` — из-за чего крипто-активации не попадали в
  // исторический снимок MRR, и дельта «к началу месяца» считалась без них.
  await logSystemEvent({
    actor: `system:payments:${input.provider}`,
    action: 'plan_activated',
    entityType: 'account',
    entityId: input.accountId,
    details: {
      from: account?.plan ?? null,
      to: plan.id,
      amountUsd: roundMoney(input.amountUsd),
      currency: 'USD',
      expiresAt,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      note,
      manual: Boolean(input.manual),
      source: input.source ?? 'webhook',
      // След в audit log: админу видно, что начисление было (и не удвоилось).
      partnerCommission: partnerCommission
        ? {
            partnerId: partnerCommission.partnerId,
            amount: partnerCommission.amount,
            rate: partnerCommission.rate,
            product: partnerCommission.product,
            duplicate: partnerCommission.duplicate,
          }
        : null,
    },
  }).catch((error: unknown) => {
    console.warn(
      '[payments/activate] audit log failed:',
      error instanceof Error ? error.message : error,
    );
  });

  await notifyPaymentActivated(input, plan.title).catch((error: unknown) => {
    console.warn(
      '[payments/activate] telegram notify failed:',
      error instanceof Error ? error.message : error,
    );
  });

  return { status: 'activated', paymentId };
}

/**
 * Сообщение админу. Сумма и провайдер — в тексте, id — в `<code>`, потому что по
 * нему потом ищут платёж. Telegram-разметка экранируется на каждой подстановке:
 * иначе «&» в названии тарифа ломает сообщение.
 */
export async function notifyPaymentActivated(
  input: ActivatePlanInput,
  planTitle: string,
): Promise<void> {
  const account = await accountById(input.accountId).catch(() => null);
  const who = account ? `${account.clinicName || 'без названия'} · ${account.email}` : input.accountId;

  const lines = [
    '💳 <b>Тариф оплачен криптой</b>',
    `Тариф: <b>${escapeHtml(planTitle)}</b> — $${escapeHtml(String(roundMoney(input.amountUsd)))}`,
    `Провайдер: ${escapeHtml(PROVIDER_LABELS[input.provider] ?? input.provider)}`,
    `Клиент: ${escapeHtml(who)}`,
    `Платёж: <code>${escapeHtml(input.providerPaymentId)}</code>`,
  ];

  if (input.manual) {
    lines.push('⚠️ Сумма ниже прайса или статус не сошёлся — проверьте вручную.');
  }
  if (input.source === 'reconcile') {
    lines.push('ℹ️ Активировано сверкой: вебхук не дошёл.');
  }

  await sendTelegram(lines.join('\n'));
}

/**
 * Сообщение о проблеме, из-за которой платёж не активирован.
 *
 * Отдельно от активации: админу нужно знать и про «деньги пришли, а тариф не
 * включился», и про «вебхук пришёл с чужой подписью» — это разные инциденты.
 */
export async function notifyPaymentProblem(reason: string, details: Record<string, string> = {}): Promise<void> {
  const lines = ['⚠️ <b>Платёж не активирован</b>', `Причина: ${escapeHtml(reason)}`];
  for (const [key, value] of Object.entries(details)) {
    lines.push(`${escapeHtml(key)}: <code>${escapeHtml(value)}</code>`);
  }

  await sendTelegram(lines.join('\n')).catch(() => undefined);
}
