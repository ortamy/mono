/**
 * Письмо «оплата получена» для гостевого AEO-аудита.
 *
 * Сознательно без `@react-email/components`: письмо одно, дизайна в нём нет, а
 * email-клиенты всё равно требуют таблицы и инлайн-стили. Библиотека оправдана
 * с 3+ шаблонами и правками дизайнера — тогда этот файл станет её первым
 * потребителем.
 *
 * Контент письма — только обещание лендинга: «спасибо, отчёт в течение 48
 * часов». Никаких вложений: отчёт готовит человек, в MVP он не хранится как
 * артефакт. Всё, что приходит от клиента (`auditUrl`), попадает в разметку
 * только экранированным и только как host — ссылкой чужой сайт в письме не
 * выводим, чтобы письмо нельзя было использовать как фишинг-релей.
 *
 * `text`-версия обязательна: её читают фильтры и почтовые клиенты без HTML.
 */

import { escapeHtml } from '@/lib/escape';
import { CANONICAL_HOST } from '@/lib/site';

import { SUPPORT_TELEGRAM_URL } from '../config';

export type EmailLang = 'ru' | 'en';

export interface PaidEmailInput {
  sessionId: string;
  /** Название пакета: Starter / Pro (одинаково в обоих языках). */
  planTitle: string;
  /** Фактически оплаченная сумма, а не цена каталога. */
  amountUsd: number;
  /** Домен, который клиент проверял; null — письмо без него. */
  auditUrl: string | null;
  lang: EmailLang;
  paidAt: string | null;
}

export interface EmailDocument {
  subject: string;
  html: string;
  text: string;
  /** Домен для приветствия: null, если `auditUrl` пустой или мусорный. */
  site: string | null;
}

/**
 * Домен из URL клиента. Возвращает null на мусор (`javascript:`, пусто, без
 * точки): подставлять в письмо произвольную строку нельзя, а `new URL` без
 * схемы падает — поэтому схему добавляем сами.
 */
export function emailSiteLabel(auditUrl: string | null | undefined): string | null {
  const raw = (auditUrl ?? '').trim();
  if (!raw || raw.length > 500) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || host.length > 80 || !host.includes('.')) return null;
    return host;
  } catch {
    return null;
  }
}

/** `$199` вместо `$199.00`, но с копейками, если они реально есть. */
export function formatEmailMoney(amountUsd: number): string {
  const safe = Number.isFinite(amountUsd) && amountUsd > 0 ? amountUsd : 0;
  const rounded = Math.round(safe * 100) / 100;
  return `$${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`;
}

/** Время платежа в UTC — одинаково читается в любом часовом поясе. */
export function formatEmailPaidAt(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

interface Copy {
  subject: (site: string | null) => string;
  heading: string;
  intro: (site: string | null) => string;
  labels: { plan: string; amount: string; site: string; paid: string };
  note: string;
  footer: string;
  footerLinkLabel: string;
  cta: string;
  textFooter: string;
}

function copyFor(lang: EmailLang): Copy {
  if (lang === 'en') {
    return {
      subject: (site) =>
        site ? `Payment received — AEO audit for ${site}` : 'Payment received — AEO audit',
      heading: 'Thanks for your payment!',
      intro: (site) =>
        site
          ? `Payment for the audit of ${site} is confirmed. Your report will be ready within 48 hours.`
          : 'Your payment for the audit is confirmed. The report will be ready within 48 hours.',
      labels: { plan: 'Package', amount: 'Amount', site: 'Website', paid: 'Paid' },
      note: 'We will email you as soon as the report is ready. If anything needs clarifying, message us on Telegram — we reply quickly.',
      footer: 'This is an automated email. For any questions, message us on Telegram:',
      footerLinkLabel: 'Telegram',
      cta: 'Telegram',
      textFooter: 'This is an automated email. For any questions, message us on Telegram:',
    };
  }

  return {
    subject: (site) =>
      site ? `Оплата получена — AEO-аудит для ${site}` : 'Оплата получена — AEO-аудит',
    heading: 'Спасибо за оплату!',
    intro: (site) =>
      site
        ? `Оплата аудита для ${site} получена. Отчёт будет готов в течение 48 часов.`
        : 'Оплата аудита получена. Отчёт будет готов в течение 48 часов.',
    labels: { plan: 'Пакет', amount: 'Сумма', site: 'Сайт', paid: 'Оплачено' },
    note: 'Напишем на этот адрес, когда отчёт будет готов. Если что-то нужно уточнить — напишите в Telegram, отвечаем быстро.',
    footer: 'Это письмо автоматическое. По всем вопросам пишите в Telegram:',
    footerLinkLabel: 'Telegram',
    cta: 'Telegram',
    textFooter: 'Это письмо автоматическое. По всем вопросам пишите в Telegram:',
  };
}

/** Строка «лейбл — значение» в чеке. Значения уже экранированы вызывающим. */
function receiptRow(label: string, value: string): string {
  return `<tr>
  <td style="padding:12px 0;border-top:1px solid #e7e5e4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.4;color:#78716c;">${escapeHtml(label)}</td>
  <td align="right" style="padding:12px 0;border-top:1px solid #e7e5e4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.4;color:#111111;font-weight:600;">${value}</td>
</tr>`;
}

function htmlDocument(input: {
  lang: EmailLang;
  subject: string;
  heading: string;
  introHtml: string;
  receiptHtml: string;
  note: string;
  footer: string;
  footerLinkLabel: string;
  cta: string;
}): string {
  const siteHost = CANONICAL_HOST.replace(/^https?:\/\//, '');
  return `<!doctype html>
<html lang="${input.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(input.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f4;">
<tr>
<td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:12px;">
<tr>
<td style="padding:36px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;">
<div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#78716c;">mono.</div>
<h1 style="margin:20px 0 0 0;font-size:26px;line-height:1.25;font-weight:700;color:#111111;">${escapeHtml(input.heading)}</h1>
<p style="margin:16px 0 0 0;font-size:16px;line-height:1.6;color:#44403c;">${input.introHtml}</p>
</td>
</tr>
<tr>
<td style="padding:20px 32px 0 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${input.receiptHtml}
</table>
</td>
</tr>
<tr>
<td style="padding:28px 32px 0 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>
<td style="border-radius:8px;background-color:#111111;">
<a href="${SUPPORT_TELEGRAM_URL}" style="display:inline-block;padding:12px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.2;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(input.cta)}</a>
</td>
</tr>
</table>
</td>
</tr>
<tr>
<td style="padding:24px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#44403c;">${escapeHtml(input.note)}</td>
</tr>
<tr>
<td style="padding:28px 32px 32px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#78716c;">
<p style="margin:0;">${escapeHtml(input.footer)} <a href="${SUPPORT_TELEGRAM_URL}" style="color:#111111;text-decoration:underline;">${escapeHtml(input.footerLinkLabel)}</a></p>
<p style="margin:8px 0 0 0;">mono. · <a href="${CANONICAL_HOST}" style="color:#78716c;text-decoration:none;">${escapeHtml(siteHost)}</a></p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`;
}

export function renderPaidEmail(input: PaidEmailInput): EmailDocument {
  const lang: EmailLang = input.lang === 'en' ? 'en' : 'ru';
  const copy = copyFor(lang);
  const site = emailSiteLabel(input.auditUrl);
  const amount = formatEmailMoney(input.amountUsd);
  const paidAt = formatEmailPaidAt(input.paidAt);

  // В теме домен ограничиваем: длинный host раздувает subject и режется
  // превью-панелями почтовых клиентов.
  const subjectSite = site ? site.slice(0, 40) : null;
  const subject = copy.subject(subjectSite);

  const introHtml =
    lang === 'en' && site
      ? `Payment for the audit of <strong style="color:#111111;">${escapeHtml(site)}</strong> is confirmed. Your report will be ready within 48 hours.`
      : lang === 'ru' && site
        ? `Оплата аудита для <strong style="color:#111111;">${escapeHtml(site)}</strong> получена. Отчёт будет готов в течение 48 часов.`
        : escapeHtml(copy.intro(site));

  const receiptRows: string[] = [
    receiptRow(copy.labels.plan, escapeHtml(input.planTitle)),
    receiptRow(copy.labels.amount, escapeHtml(amount)),
  ];
  if (site) receiptRows.push(receiptRow(copy.labels.site, escapeHtml(site)));
  if (paidAt) receiptRows.push(receiptRow(copy.labels.paid, escapeHtml(paidAt)));

  const html = htmlDocument({
    lang,
    subject,
    heading: copy.heading,
    introHtml,
    receiptHtml: receiptRows.join('\n'),
    note: copy.note,
    footer: copy.footer,
    footerLinkLabel: copy.footerLinkLabel,
    cta: copy.cta,
  });

  const textLines = [
    copy.heading,
    '',
    site
      ? lang === 'en'
        ? `Payment for the audit of ${site} is confirmed. Your report will be ready within 48 hours.`
        : `Оплата аудита для ${site} получена. Отчёт будет готов в течение 48 часов.`
      : copy.intro(null),
    '',
    `${copy.labels.plan}: ${input.planTitle}`,
    `${copy.labels.amount}: ${amount}`,
  ];
  if (site) textLines.push(`${copy.labels.site}: ${site}`);
  if (paidAt) textLines.push(`${copy.labels.paid}: ${paidAt}`);
  textLines.push(
    '',
    copy.note,
    '',
    `${copy.textFooter} ${SUPPORT_TELEGRAM_URL}`,
    '',
    `mono. · ${CANONICAL_HOST}`,
  );

  return { subject, html, text: textLines.join('\n'), site };
}
