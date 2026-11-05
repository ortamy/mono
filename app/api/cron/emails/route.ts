import { createHash, timingSafeEqual } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';

import {
  EMAIL_MAX_AGE_HOURS,
  EMAIL_MAX_ATTEMPTS,
  EMAIL_MIN_AGE_SECONDS,
  emailConfigured,
} from '@/lib/email/config';
import { deliverPaidEmail } from '@/lib/email/deliver-paid';
import { CheckoutStorageError, listPaidEmailBacklog } from '@/lib/payments/checkout';

/**
 * POST/GET /api/cron/emails — добивка писем «оплата получена».
 *
 * Зачем, если письмо уже уходит из `after()` в вебхуке: `after()` живёт в
 * процессе, который может перезапуститься сразу после ответа BlockBee. Тогда
 * деньги пришли, статус `paid` записан, а письма нет. Здесь мы читаем долг из
 * БД (`paid` + `email_sent_at is null`) и отправляем его.
 *
 * Почему не внутри `payments-reconcile`: тот ходит раз в 15 минут, а
 * благодарность через 15 минут — плохой первый контакт. Расписание — 5 минут.
 *
 * Секрет обязателен (fail-closed), как у сверки: иначе любой мог бы дёргать
 * Resend и жечь квоту.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Сколько писем разбираем за прогон: один cron-вызов не должен идти минутами. */
const BATCH = 20;

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

interface EmailSweepSummary {
  ok: boolean;
  enabled: boolean;
  scanned: number;
  sent: number;
  skipped: number;
  failed: number;
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Свип писем не настроен: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  const summary: EmailSweepSummary = {
    ok: true,
    enabled: emailConfigured(),
    scanned: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  };

  // Выключенная почта — не ошибка: код задеплоен до DNS/ключа, письма
  // дождутся включения (в пределах EMAIL_MAX_AGE_HOURS).
  if (!summary.enabled) {
    return NextResponse.json(summary, { headers: { 'cache-control': 'no-store' } });
  }

  const now = new Date();
  const olderThan = new Date(now.getTime() - EMAIL_MIN_AGE_SECONDS * 1000);
  const maxAge = new Date(now.getTime() - EMAIL_MAX_AGE_HOURS * 60 * 60 * 1000);

  let backlog;
  try {
    backlog = await listPaidEmailBacklog({
      limit: BATCH,
      maxAttempts: EMAIL_MAX_ATTEMPTS,
      olderThan: olderThan > maxAge ? olderThan : maxAge,
      now,
    });
  } catch (error) {
    const detail =
      error instanceof CheckoutStorageError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'неизвестная ошибка';
    console.error('[cron/emails]', detail);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать счета' }, { status: 500 });
  }

  for (const session of backlog) {
    summary.scanned += 1;
    // deliverPaidEmail не бросает: вебхук не должен зависеть от почты. Здесь это
    // тоже удобно — один сломанный счёт не останавливает остальные.
    const result = await deliverPaidEmail(session.id);
    if (result.status === 'sent') summary.sent += 1;
    else if (result.status === 'failed') summary.failed += 1;
    else summary.skipped += 1;
  }

  return NextResponse.json(summary, { headers: { 'cache-control': 'no-store' } });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
