import { IntegrationUrlError, assertFetchableUrl } from './url';

/**
 * Исходящий вебхук компании.
 *
 * Когда бот фиксирует заявку, на URL компании уходит ровно тот контракт, который
 * он ждёт: `{ name, phone, date, time, service }`. Никаких наших внутренних
 * id и служебных полей — иначе принимать вебхук пришлось бы «под mono.».
 *
 * Доставка не должна задерживать ответ посетителю: таймаут 3 секунды, ошибка
 * только логируется. Заявка уже сохранена в landing_leads/Telegram, поэтому
 * упавший вебхук — это не потерянный лид.
 */

const TIMEOUT_MS = 3_000;

export type LeadWebhookPayload = {
  name: string;
  phone: string;
  /** Дата визита `YYYY-MM-DD`; пустая строка у заявки без даты. */
  date: string;
  /** Время `HH:MM`; пустая строка, если его нет. */
  time: string;
  service: string;
};

export type WebhookDelivery = {
  ok: boolean;
  status?: number;
  error?: string;
};

export async function deliverLeadWebhook(
  webhookUrl: string,
  payload: LeadWebhookPayload,
): Promise<WebhookDelivery> {
  const url = webhookUrl.trim();
  if (!url) return { ok: false, error: 'Webhook URL не задан.' };

  try {
    const target = await assertFetchableUrl(url);

    const response = await fetch(target, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, */*',
        'user-agent': 'mono-webhook/1.0 (+https://mono.ge)',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { ok: false, status: response.status, error: `Получатель ответил ${response.status}.` };
    }

    return { ok: true, status: response.status };
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      return { ok: false, error: error.message };
    }
    const aborted = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return {
      ok: false,
      error: aborted ? 'Webhook не ответил за 3 секунды.' : 'Не удалось отправить запрос на Webhook.',
    };
  }
}
