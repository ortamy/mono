/**
 * Отправка письма через Resend.
 *
 * Без SDK: нужен один POST и явное управление таймаутом/идемпотентностью. SDK
 * добавил бы пакет ради трёх строк, но не добавил бы ни lease, ни маппинга
 * ошибок на «повторить / не повторять» — а именно это здесь главное.
 *
 * Два правила:
 *   1. **Idempotency-Key** — `aeo-paid/<sessionId>`. Resend держит ключи 24 ч,
 *      поэтому повтор после падения процесса не даёт второго письма.
 *   2. **Таймаут 5 с** — зависший запрос не должен держать cron-прогон или
 *      `after()` вебхука.
 *
 * Ошибки делятся на два класса: `retryable` (сеть, 429, 5xx, конкурирующий
 * дубль) и «повторять бессмысленно» (401/403 — сломанный ключ, 400/422 —
 * невалидный адрес или payload). Второй класс сразу уходит админу в Telegram.
 */

import { EMAIL_REQUEST_TIMEOUT_MS } from './config';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export interface ResendEmailInput {
  from: string;
  to: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  /** Стабильный ключ на один и тот же email: `<event>/<entity-id>`. */
  idempotencyKey: string;
}

export type ResendSendResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; retryable: boolean };

/**
 * Маппинг неуспешного ответа Resend. Чистая функция — её проверяют тесты:
 * ошибка класса «ключ отозван» не должна ретраиться пять раз, а «конкурирующий
 * дубль» (409 concurrent_idempotent_requests) — должна.
 */
export function mapResendFailure(
  status: number,
  body: string,
): { error: string; retryable: boolean } {
  const text = body.trim().slice(0, 300);
  const error = text ? `Resend ${status}: ${text}` : `Resend ${status}`;

  if (status === 409) {
    // Ключ уже отправлен с другим payload — ретрай не поможет; параллельный
    // запрос с тем же ключом ещё в процессе — повтор безопасен.
    return { error, retryable: /concurrent_idempotent_requests/i.test(body) };
  }

  if (status === 408 || status === 429) return { error, retryable: true };
  if (status >= 500) return { error, retryable: true };

  return { error, retryable: false };
}

/** `aeo-paid/<sessionId>`: уникален на сессию, а не на адрес — две покупки = два письма. */
export function paidEmailIdempotencyKey(sessionId: string): string {
  return `aeo-paid/${sessionId}`;
}

function readEmailId(body: string): string {
  try {
    const parsed = JSON.parse(body) as { id?: unknown };
    if (typeof parsed.id === 'string' && parsed.id.trim()) return parsed.id.trim();
  } catch {
    // Тело не JSON — оставляем id пустым: письмо всё равно ушло, а id нужен
    // только для поиска в дашборде.
  }
  return '';
}

export async function sendResendEmail(input: ResendEmailInput): Promise<ResendSendResult> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 0, error: 'RESEND_API_KEY не задан', retryable: false };
  }

  const payload: Record<string, unknown> = {
    from: input.from,
    to: [input.to],
    subject: input.subject,
    html: input.html,
    text: input.text,
  };
  if (input.replyTo) payload.reply_to = input.replyTo;

  let response: Response;
  try {
    response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': input.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    // Сеть/таймаут: письмо могло уйти, могло нет — повтор безопасен благодаря
    // Idempotency-Key.
    return {
      ok: false,
      status: 0,
      error: `Resend network: ${error instanceof Error ? error.message : 'unknown error'}`,
      retryable: true,
    };
  }

  const body = await response.text().catch(() => '');
  if (!response.ok) {
    const mapped = mapResendFailure(response.status, body);
    return { ok: false, status: response.status, ...mapped };
  }

  return { ok: true, id: readEmailId(body) || 'unknown' };
}
