import { escapeHtml, sendTelegram } from '@/lib/telegram';

import { TICKER_LABELS, isAcceptedTicker } from './blockbee';
import type { CheckoutSession } from './checkout';
import { aeoServicePlanById } from './service-plans';

/**
 * Telegram-уведомления по гостевым AEO-счетам.
 *
 * Почта на MVP не отправляется (решение заказчика): единственный канал —
 * админский Telegram. Сообщения шлём на двух событиях: счёт выставлен и
 * оплата подтверждена. Недоплата — отдельное предупреждение, потому что
 * деньги уже пришли, а доступ не выдан.
 *
 * Ошибки Telegram не должны ломать платёж: деньги важнее сообщения. Поэтому
 * все вызовы обёрнуты в try/catch, а вызывающая сторона не ждёт результата
 * как условия успеха.
 */

function money(value: number): string {
  return `$${Math.round(value * 100) / 100}`;
}

function timeLabel(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function networkLabel(coin: string): string {
  if (!isAcceptedTicker(coin)) return coin;
  const labels = TICKER_LABELS[coin];
  return `${labels.asset} · ${labels.network}`;
}

function planLine(session: CheckoutSession): string {
  const plan = aeoServicePlanById(session.planId);
  const title = plan?.title ?? session.planId;
  const amount = plan?.amount ?? session.amountUsd;
  return `<b>${escapeHtml(title)}</b> — ${money(amount)}`;
}

function contextLines(session: CheckoutSession): string[] {
  const lines = [`Клиент: <code>${escapeHtml(session.email)}</code>`];
  if (session.auditUrl) {
    const score = session.auditScore === null ? '' : ` (${session.auditScore}/100)`;
    lines.push(`Сайт: ${escapeHtml(session.auditUrl)}${score}`);
  }
  // Конкурентный апселл: оператор должен видеть, за какой URL заплатили — иначе
  // при жалобе «сравнение не пришло» нечем проверить заказ.
  if (session.competitorUrl) {
    lines.push(`Конкурент: ${escapeHtml(session.competitorUrl)}`);
  }
  return lines;
}

async function send(text: string): Promise<void> {
  try {
    await sendTelegram(text);
  } catch (error) {
    console.warn(
      '[payments/checkout] telegram notify failed:',
      error instanceof Error ? error.message : error,
    );
  }
}

/** Счёт выставлен: лид дошёл до оплаты и видит адрес. */
export async function notifyCheckoutStarted(session: CheckoutSession): Promise<void> {
  const lines = [
    '💳 <b>AEO: счёт выставлен</b>',
    `Пакет: ${planLine(session)}`,
    ...contextLines(session),
    `Счёт: <code>${escapeHtml(session.addressIn)}</code> · ${escapeHtml(networkLabel(session.coin))}`,
    `Живёт до: ${timeLabel(session.expiresAt)}`,
    `Язык: ${session.lang === 'en' ? 'EN' : 'RU'}`,
  ];

  await send(lines.join('\n'));
}

/** Оплата подтверждена. `late` — деньги пришли после TTL счёта. */
export async function notifyCheckoutPaid(input: {
  session: CheckoutSession;
  receivedUsd: number;
  late: boolean;
  source: 'webhook' | 'reconcile';
}): Promise<void> {
  const { session, receivedUsd, late, source } = input;
  const lines = [
    '✅ <b>AEO оплачен</b>',
    `Пакет: ${planLine(session)}`,
    `Пришло: ${money(receivedUsd)}`,
    ...contextLines(session),
    `Платёж: <code>${escapeHtml(session.providerPaymentId ?? '—')}</code>`,
    `Источник: ${source === 'reconcile' ? 'сверка (вебхук не дошёл)' : 'вебхук'}`,
  ];

  if (late) {
    lines.push('⚠️ Оплата после истечения счёта — принята автоматически, проверьте детали.');
  }

  await send(lines.join('\n'));
}

/** Деньги пришли, но меньше 95% цены: доступ не выдаём, решает человек. */
export async function notifyCheckoutUnderpaid(input: {
  session: CheckoutSession;
  receivedUsd: number;
  source: 'webhook' | 'reconcile';
}): Promise<void> {
  const { session, receivedUsd, source } = input;
  const lines = [
    '⚠️ <b>AEO: недоплата, доступ не выдан</b>',
    `Пакет: ${planLine(session)}`,
    `Ждали: ${money(session.amountUsd)}`,
    `Пришло: ${money(receivedUsd)}`,
    ...contextLines(session),
    `Адрес: <code>${escapeHtml(session.addressIn)}</code>`,
    `Источник: ${source === 'reconcile' ? 'сверка' : 'вебхук'}`,
    'Разобрать вручную: доплата или возврат.',
  ];

  await send(lines.join('\n'));
}
