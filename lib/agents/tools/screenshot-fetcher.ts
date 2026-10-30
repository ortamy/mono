/**
 * «Зрение» UI/UX-аудиторов: скриншот страницы через Microlink.
 *
 * Зачем отдельный модуль, а не fetch прямо в executive.ts:
 *   • сеть и таймаут живут в одном месте, промпт остаётся чистым;
 *   • без новых зависимостей — только нативный fetch и JSON.parse, как требует
 *     правило проекта «не тащить npm-пакет ради одной задачи»;
 *   • разбор ответа — чистая функция (`parseScreenshotUrl`), поэтому тест не
 *     зависит от сети.
 *
 * Безопасность: URL страницы берётся из фиксированного адреса в executive.ts, а
 * не из тела запроса, поэтому SSRF через эту функцию невозможен. Ссылка из
 * ответа Microlink попадает в `image_url` vision-модели, поэтому проверяем, что
 * это http(s)-URL: `javascript:`/`file:` в модель отдавать нельзя.
 *
 * В отличие от seo-fetcher, функция бросает Error: без картинки визуальный
 * аудит невозможен, и вызывающая сторона должна честно перейти на текстовый
 * разбор, а не притворяться, что «увидела» сайт.
 */

const MICROLINK_ENDPOINT = 'https://api.microlink.io/';

/** Microlink генерирует картинку на своей стороне: 15 секунд — верхняя граница. */
const SCREENSHOT_TIMEOUT_MS = 15_000;

/** Ссылку отдаём в модель как `image_url`; более длинные URI провайдеры режут. */
const MAX_SCREENSHOT_URL = 2048;

/** Сообщение об ошибке Microlink — внешний текст: схлопываем и обрезаем. */
const MAX_REASON_LENGTH = 200;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, MAX_REASON_LENGTH) : 'unknown error';
}

/** Причина из ответа API: одна строка, без управляющих символов. */
function reasonFrom(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_REASON_LENGTH);
}

/**
 * Достать прямую ссылку на PNG из ответа Microlink.
 *
 * Формат успешного ответа: `{ status: 'success', data: { screenshot: { url } } }`.
 * При ошибке Microlink возвращает `{ status: 'fail', message }` — сообщение
 * пробрасываем в текст ошибки, иначе админ увидит бесполезное «не удалось».
 *
 * Чистая функция: сеть не трогает, поэтому проверяется в тестах без моков.
 */
export function parseScreenshotUrl(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) throw new Error('Microlink вернул не JSON-объект');

  const screenshot = asRecord(asRecord(root.data)?.screenshot);
  const raw = screenshot?.url;
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    const reason = reasonFrom(root.message) || 'в ответе нет data.screenshot.url';
    throw new Error(`Microlink не вернул скриншот: ${reason}`);
  }

  if (raw.length > MAX_SCREENSHOT_URL) {
    throw new Error('Microlink вернул слишком длинную ссылку на скриншот');
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Microlink вернул некорректную ссылку на скриншот');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Microlink вернул ссылку с недопустимой схемой: ${parsed.protocol}`);
  }

  return raw;
}

/**
 * Сгенерировать скриншот страницы и вернуть прямую ссылку на изображение.
 *
 * `meta=false` — не тащить вместе с картинкой Open Graph и прочие метаданные:
 * vision-модели нужен только PNG, а лишние поля раздувают ответ.
 *
 * Бросает Error с понятной причиной (таймаут, HTTP-статус, кривой JSON).
 * executive.ts ловит её и переходит на текстовый анализ по роли.
 */
export async function fetchScreenshot(url: string): Promise<string> {
  const endpoint = new URL(MICROLINK_ENDPOINT);
  endpoint.searchParams.set('url', url);
  endpoint.searchParams.set('screenshot', 'true');
  endpoint.searchParams.set('meta', 'false');

  let response: Response;
  try {
    response = await fetch(endpoint, {
      signal: AbortSignal.timeout(SCREENSHOT_TIMEOUT_MS),
      headers: {
        accept: 'application/json',
        'user-agent': 'mono-visual-auditor/1.0 (+https://getmono.site)',
      },
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error(`Microlink не ответил за ${SCREENSHOT_TIMEOUT_MS / 1000} секунд`);
    }
    throw new Error(`Microlink недоступен: ${errorMessage(error)}`);
  }

  if (!response.ok) throw new Error(`Microlink HTTP ${response.status}`);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Microlink вернул не JSON: ${errorMessage(error)}`);
  }

  return parseScreenshotUrl(payload);
}
