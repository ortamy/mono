/**
 * Единый безопасный GET для ролей, которые читают чужой сайт.
 *
 * Зачем отдельный модуль. До него правила «какие URL можно открывать» жили
 * внутри `tools/aeo-fetcher.ts`: http/https, только порты 80/443, без логина и
 * пароля в URL, без приватных и локальных хостов, ручные редиректы с потолком.
 * Второй фетчер (AX-снимок) скопировал бы этот блок — и первая же правка
 * политики разошлась бы между двумя копиями. Теперь guard один, а `aeo-fetcher`
 * и `ax-site-fetcher` — два потребителя.
 *
 * Чего здесь нет: браузера, cookies, авторизации и POST. Роль читает публичный
 * GET-ответ, поэтому защита от SSRF и таймаут — весь периметр. `no-store` и
 * `redirect: 'manual'` обязательны: иначе fetch пойдёт по редиректу сам, минуя
 * проверку каждого шага, а ответ прокси закэширует чужой сайт.
 *
 * Модуль серверный (`fetch`, `AbortSignal`), но без `node:`-импортов, чтобы его
 * можно было проверить тестом с подменённым `globalThis.fetch`.
 */

import { isPrivateHostname } from '@/lib/integrations/url-policy';

/** Потолок тела ответа: 400 КБ хватает на HTML средней страницы. */
export const EXTERNAL_MAX_BODY_CHARS = 400_000;
/** Таймаут одного запроса. Сайт, который не ответил за 8 секунд, считается мёртвым. */
export const EXTERNAL_TIMEOUT_MS = 8_000;
/** Потолок редиректов: больше — это уже не «переехал», а петля или трекер. */
export const EXTERNAL_MAX_REDIRECTS = 4;

export interface ExternalFetchOptions {
  /** Заголовок Accept; по умолчанию HTML/XML/текст. */
  accept?: string;
  /** User-Agent роли: по нему владелец сайта видит, кто пришёл. */
  userAgent?: string;
  maxChars?: number;
  timeoutMs?: number;
  maxRedirects?: number;
}

export interface ExternalFetchResult {
  ok: boolean;
  status: number;
  text: string;
  /** URL после редиректов: relative-ссылки резолвятся от него, а не от входа. */
  finalUrl: string;
  error?: string;
}

const DEFAULT_ACCEPT = 'text/html,application/xhtml+xml,text/plain,application/xml';
const DEFAULT_USER_AGENT = 'mono-agent/1.0 (+https://getmono.site)';

/**
 * Проверить и нормализовать внешний URL.
 *
 * Бросает `Error` с понятным текстом: вызывающий код ловит и превращает в
 * честное «сайт не прочитан», а не в 500-ю. Строка ошибки не содержит сам URL
 * с логином — он вырезан проверкой.
 */
export function safeExternalUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('разрешены только http/https');
  }
  if (url.username || url.password) throw new Error('URL с логином и паролем запрещён');
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error(`порт ${url.port} запрещён`);
  if (isPrivateHostname(url.hostname)) throw new Error('приватный или локальный хост запрещён');
  return url;
}

/**
 * Прочитать внешний текстовый ресурс. Никогда не бросает: любая ошибка —
 * `{ ok: false, error }`, чтобы роль могла честно сказать «не прочитано».
 */
export async function fetchExternalText(
  startUrl: string,
  options: ExternalFetchOptions = {},
): Promise<ExternalFetchResult> {
  const maxChars = options.maxChars ?? EXTERNAL_MAX_BODY_CHARS;
  const timeoutMs = options.timeoutMs ?? EXTERNAL_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? EXTERNAL_MAX_REDIRECTS;
  let current = startUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    try {
      const url = safeExternalUrl(current);
      const response = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: {
          'user-agent': options.userAgent ?? DEFAULT_USER_AGENT,
          accept: options.accept ?? DEFAULT_ACCEPT,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, status: response.status, text: '', finalUrl: current, error: 'редирект без Location' };
        }
        const next = new URL(location, url).toString();
        if (next === current) {
          return { ok: false, status: response.status, text: '', finalUrl: current, error: 'редирект на себя' };
        }
        current = next;
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: response.status, text: '', finalUrl: current, error: `HTTP ${response.status}` };
      }

      const body = await response.text();
      return { ok: true, status: response.status, text: body.slice(0, maxChars), finalUrl: current };
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка';
      return { ok: false, status: 0, text: '', finalUrl: current, error: message };
    }
  }

  return { ok: false, status: 0, text: '', finalUrl: current, error: 'слишком много редиректов' };
}
