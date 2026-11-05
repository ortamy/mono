/**
 * Превью письма «оплата получена» без отправки.
 *
 * Зачем: правки в шаблоне надо смотреть глазами, а поднимать стенд с Resend
 * для этого незачем. Скрипт рендерит RU и EN в `tmp/` — файлы открываются в
 * браузере, письмо при этом никуда не уходит.
 *
 * Запуск: `npm run email:preview`.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderPaidEmail } from '../lib/email/templates/aeo-paid.ts';

const SAMPLE = {
  sessionId: 'preview-session',
  planTitle: 'Starter',
  amountUsd: 199,
  auditUrl: 'https://www.example.com/about',
  paidAt: '2026-11-06T01:57:00.000Z',
} as const;

const outputDir = join(process.cwd(), 'tmp');
mkdirSync(outputDir, { recursive: true });

for (const lang of ['ru', 'en'] as const) {
  const document = renderPaidEmail({ ...SAMPLE, lang });
  const path = join(outputDir, `email-paid-${lang}.html`);
  writeFileSync(path, document.html, 'utf8');
  console.log(`${path}\n  subject: ${document.subject}`);
}
