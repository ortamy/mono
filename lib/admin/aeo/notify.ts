import { accountById } from '@/lib/accounts/server';
import { emailConfigured, emailFrom, emailReplyTo } from '@/lib/email/config';
import { sendResendEmail } from '@/lib/email/resend';
import { escapeHtml } from '@/lib/escape';
import { pageUrl } from '@/lib/site';

import { markAeoReportNotified } from './reports';
import { profileById } from './profiles';
import type { AeoReport } from './types';

/**
 * Письмо «AEO-отчёт готов» после завершения прогона.
 *
 * Почему здесь, а не в `completeAeoReport`: хранилище не должно знать про
 * Resend. `runAeoAgent` — оркестратор, у него уже есть контекст завершённого
 * отчёта и try/catch, поэтому письмо не может перевести отчёт в failed.
 *
 * Идемпотентность: `notified_at` в строке отчёта + Idempotency-Key Resend.
 * Повторный прогон/рестарт не должен присылать второе письмо. Если отправка
 * не удалась, `notified_at` остаётся NULL — следующий шаг сможет повторить.
 */
export async function sendAeoReportReadyEmail(report: AeoReport): Promise<boolean> {
  if (!report.accountId) return false;
  if (report.notifiedAt) return false;
  if (report.status !== 'completed') return false;

  if (!emailConfigured()) {
    console.warn('[admin/aeo/notify] email is disabled or not configured');
    return false;
  }

  const sender = emailFrom();
  if (!sender) return false;

  const account = await accountById(report.accountId).catch((error: unknown) => {
    console.warn(
      '[admin/aeo/notify] account read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  });

  const email = account?.email?.trim();
  if (!email) {
    console.warn('[admin/aeo/notify] account has no email:', report.accountId);
    return false;
  }

  const link = pageUrl(`/dashboard/aeo/${report.id}`);
  /*
   * Лицо отчёта берём из строки: клиент Web3 Trust не должен получить письмо
   * «Ваш AEO-отчёт готов». Код профиля лежит в clientReport, строка — запасной
   * источник для старых отчётов.
   */
  const profile = profileById(report.clientReport?.profile ?? report.profile);
  const reportName = profile.name.ru;
  const subject = `Ваш ${reportName} готов`;
  const text = `Ваш ${reportName} готов. Скачать и посмотреть можно здесь: ${link}`;
  const html = [
    `<p>Ваш ${reportName} готов.</p>`,
    `<p><a href="${escapeHtml(link)}">Скачать и посмотреть отчёт</a></p>`,
    `<p style="color:#666;font-size:12px">${escapeHtml(link)}</p>`,
  ].join('');

  const result = await sendResendEmail({
    from: sender.formatted,
    to: email,
    replyTo: emailReplyTo(),
    subject,
    html,
    text,
    idempotencyKey: `aeo-ready/${report.id}`,
  });

  if (!result.ok) {
    console.warn('[admin/aeo/notify] resend failed:', result.error);
    return false;
  }

  await markAeoReportNotified(report.id).catch((error: unknown) => {
    console.warn(
      '[admin/aeo/notify] notified_at update failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  });

  return true;
}
