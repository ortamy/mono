/**
 * Доставка письма «оплата получена» для гостевого AEO-счета.
 *
 * Точка, которую зовут вебхук (`after()`), cron-свип и ручной повтор. Порядок
 * здесь важнее содержания:
 *
 *   1. **Конфиг до проверки БД.** Выключенная почта не должна жечь попытки.
 *   2. **Claim, потом отправка.** Lease гарантирует одно письмо на сессию, даже
 *      если вебхук и свип сработали одновременно.
 *   3. **Ошибка не выходит наружу.** Функция возвращает результат, а не бросает:
 *      вызывающая сторона — вебхук, где любое исключение email-пути не должно
 *      менять ответ BlockBee.
 *   4. **Идемпотентность у провайдера.** `Idempotency-Key` покрывает падение
 *      процесса между отправкой и фиксацией `email_sent_at`.
 *
 * Постоянные ошибки (401/403 — сломанный ключ, 422 — невалидный адрес) не
 * ретраятся: они сразу закрывают попытки и уходят админу в Telegram. Иначе
 * каждые пять минут мы бы били в Resend заведомо мёртвым ключом.
 */

import { notifyPaymentProblem } from '@/lib/payments/activate';
import {
  claimPaidEmail,
  checkoutPlanTitle,
  failPaidEmail,
  markPaidEmailSent,
} from '@/lib/payments/checkout';

import {
  EMAIL_LEASE_MINUTES,
  EMAIL_MAX_ATTEMPTS,
  emailConfigured,
  emailFrom,
  emailReplyTo,
} from './config';
import { paidEmailIdempotencyKey, sendResendEmail } from './resend';
import { renderPaidEmail } from './templates/aeo-paid';

export type PaidEmailStatus = 'sent' | 'skipped' | 'not_configured' | 'failed';

export interface PaidEmailResult {
  status: PaidEmailStatus;
  sessionId: string;
  /** Номер попытки; null, если до claim дело не дошло. */
  attempt: number | null;
  error?: string;
  providerId?: string;
}

/** Логируем отключённую почту один раз за процесс, а не на каждый платёж. */
let configurationWarned = false;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Отправить письмо по одной сессии. Идемпотентно: успешный повтор вернёт
 * `skipped` (письмо уже ушло), а не второе письмо.
 */
export async function deliverPaidEmail(sessionId: string): Promise<PaidEmailResult> {
  const id = (sessionId || '').trim();
  if (!id) return { status: 'skipped', sessionId: id, attempt: null };

  if (!emailConfigured()) {
    if (!configurationWarned) {
      configurationWarned = true;
      console.warn(
        '[email] доставка выключена: нужны EMAIL_ENABLED=1, RESEND_API_KEY и валидный EMAIL_FROM',
      );
    }
    return { status: 'not_configured', sessionId: id, attempt: null };
  }

  const sender = emailFrom();
  if (!sender) {
    // emailConfigured() уже это проверил; ветка нужна только для типов.
    return { status: 'not_configured', sessionId: id, attempt: null };
  }

  let claim;
  try {
    claim = await claimPaidEmail(id, {
      leaseMinutes: EMAIL_LEASE_MINUTES,
      maxAttempts: EMAIL_MAX_ATTEMPTS,
    });
  } catch (error) {
    // Сбой БД: письмо не отправлено, но и не «сожжено». Следующий свип повторит.
    console.warn('[email] claim failed:', messageOf(error));
    return { status: 'failed', sessionId: id, attempt: null, error: messageOf(error) };
  }

  if (!claim) return { status: 'skipped', sessionId: id, attempt: null };

  const { session, attempt } = claim;

  const document = renderPaidEmail({
    sessionId: session.id,
    planTitle: checkoutPlanTitle(session.planId),
    // Клиент платил ту сумму, которую видел; берём фактически подтверждённую.
    amountUsd: session.paidAmountUsd ?? session.amountUsd,
    auditUrl: session.auditUrl,
    lang: session.lang,
    paidAt: session.paidAt,
  });

  const result = await sendResendEmail({
    from: sender.formatted,
    to: session.email,
    replyTo: emailReplyTo(),
    subject: document.subject,
    html: document.html,
    text: document.text,
    idempotencyKey: paidEmailIdempotencyKey(session.id),
  });

  if (result.ok) {
    try {
      await markPaidEmailSent(session.id, result.id);
    } catch (error) {
      // Письмо ушло, а фиксация — нет. Худшее последствие: повтор после истечения
      // 24-часового Idempotency-Key. В логах есть id, админ найдёт письмо.
      console.warn('[email] sent but not marked:', messageOf(error));
    }
    return { status: 'sent', sessionId: session.id, attempt, providerId: result.id };
  }

  const exhausted = !result.retryable || attempt >= EMAIL_MAX_ATTEMPTS;

  try {
    await failPaidEmail({
      id: session.id,
      error: result.error,
      exhausted,
      attemptsCap: EMAIL_MAX_ATTEMPTS,
    });
  } catch (error) {
    console.warn('[email] failure not stored:', messageOf(error));
  }

  if (exhausted) {
    await notifyPaymentProblem('Письмо клиенту не отправлено', {
      сессия: session.id,
      пакет: checkoutPlanTitle(session.planId),
      попытка: `${attempt}/${EMAIL_MAX_ATTEMPTS}`,
      ошибка: result.error,
    }).catch(() => undefined);
  }

  return {
    status: 'failed',
    sessionId: session.id,
    attempt,
    error: result.error,
  };
}
