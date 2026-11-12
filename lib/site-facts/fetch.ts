/**
 * Безопасное чтение публичного сайта для AEO-аудита.
 *
 * Почему не `fetchAxSiteFacts`: AX-снимку достаточно «прочитать и рассказать»
 * модели, а аудиту нужны ещё сырые robots.txt/llms.txt (правила `Disallow` и
 * структура файла). Кроме того, это первый анонимный URL-fetch в проекте:
 * каждый шаг редиректа проходит через `assertFetchableUrl`, который резолвит
 * DNS и отбивает приватные адреса (защита от SSRF/DNS-rebinding). Поэтому
 * снимок собирается здесь, а не переиспользуется из агентской роли.
 *
 * Модуль серверный: `assertFetchableUrl` тянет `node:dns`, в клиентский бандл
 * он не попадает.
 */

import { assertFetchableUrl, IntegrationUrlError } from '@/lib/integrations/url';
import type { SiteResource, SiteSnapshot } from './types';

/** По нему владелец сайта видит, кто пришёл, и может написать нам. */
const AUDIT_USER_AGENT = 'mono-aeo-audit/1.0 (+https://getmono.site)';

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8_000;
const HTML_MAX_BYTES = 900_000;
const TEXT_MAX_BYTES = 200_000;
const XML_MAX_BYTES = 400_000;

export type ResourceKind = 'html' | 'text' | 'xml' | 'json';

interface FetchOptions {
  kind: ResourceKind;
  accept: string;
  maxBytes: number;
}

const RESOURCE_OPTIONS: Record<ResourceKind, FetchOptions> = {
  html: {
    kind: 'html',
    accept: 'text/html,application/xhtml+xml',
    maxBytes: HTML_MAX_BYTES,
  },
  text: {
    kind: 'text',
    accept: 'text/plain',
    maxBytes: TEXT_MAX_BYTES,
  },
  xml: {
    kind: 'xml',
    accept: 'application/xml,text/xml,text/plain',
    maxBytes: XML_MAX_BYTES,
  },
  json: {
    kind: 'json',
    accept: 'application/json,application/*+json',
    maxBytes: 256_000,
  },
};

/**
 * Приводит ввод к абсолютному http(s)-URL.
 *
 * «example.com» → «https://example.com/»; явный http оставляем как есть —
 * `assertFetchableUrl` всё равно потребует https (или localhost в dev).
 */
export function normalizeAuditUrl(raw: string): string {
  const value = (raw || '').trim();
  if (!value) throw new IntegrationUrlError('Ссылка не задана.');
  if (value.length > 500) {
    throw new IntegrationUrlError('Ссылка слишком длинная — максимум 500 символов.');
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new IntegrationUrlError('Это не похоже на ссылку. Нужен адрес вида example.com.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new IntegrationUrlError('Нужна ссылка http(s):// — другие протоколы не поддерживаются.');
  }
  if (!url.hostname) {
    throw new IntegrationUrlError('В ссылке нет домена.');
  }
  url.hash = '';
  return url.toString();
}

function emptyResource(error: string): SiteResource {
  return { ok: false, status: 0, text: '', chars: 0, finalUrl: '', error, truncated: false };
}

/** Разрешён ли Content-Type для ресурса. Пустой заголовок не считаем ошибкой. */
function contentTypeAllowed(contentType: string, kind: ResourceKind): boolean {
  const type = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!type) return true;
  if (kind === 'html') return type === 'text/html' || type === 'application/xhtml+xml';
  if (kind === 'xml') {
    return type === 'application/xml' || type === 'text/xml' || type === 'text/plain';
  }
  if (kind === 'json') {
    // Некоторые API отдают JSON как text/plain; принимаем, но парсер всё равно
    // проверит JSON.parse и наличие openapi/swagger.
    return type === 'application/json' || type.endsWith('+json') || type === 'text/plain';
  }
  // robots.txt/llms.txt — текст. HTML сюда не пускаем: 404-страница с кодом 200
  // не должна выглядеть как существующий llms.txt.
  return type.startsWith('text/') && type !== 'text/html';
}

/**
 * Читает тело с потолком, не дожидаясь полной загрузки.
 * `response.text()` скачал бы гигабайт целиком, прежде чем мы его обрежем.
 */
async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!response.body) {
    const text = await response.text();
    return { text: text.slice(0, maxBytes), truncated: text.length > maxBytes };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - total));
      truncated = true;
      await reader.cancel().catch(() => {
        /* поток уже закрыт — не мешает ответу */
      });
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }

  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { text: new TextDecoder('utf-8').decode(bytes), truncated };
}

/**
 * Выбранные заголовки: их читает B2A-слой (content-type, Link, x402). Не
 * отдаём весь headers — только то, что реально используется.
 */
const USED_HEADERS = [
  'content-type',
  'link',
  'www-authenticate',
  'payment-required',
  'x-payment',
  'x-payment-response',
] as const;

function pickHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of USED_HEADERS) {
    const value = headers.get(name);
    if (value) out[name] = value.slice(0, 2_000);
  }
  return out;
}

/**
 * Один GET с ручными редиректами. Каждый хоп проходит `assertFetchableUrl`,
 * поэтому публичный URL не может увести запрос во внутреннюю сеть.
 *
 * `timeoutMs` переопределяет общий 8-секундный лимит: B2A-слой опрашивает
 * несколько кандидатов параллельно и не должен ждать каждого по 8 секунд.
 */
export async function safeFetchText(
  startUrl: string,
  kind: ResourceKind,
  timeoutMs = TIMEOUT_MS,
): Promise<SiteResource> {
  const options = RESOURCE_OPTIONS[kind];
  let current = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    try {
      const safeUrl = await assertFetchableUrl(current);
      const response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: {
          'user-agent': AUDIT_USER_AGENT,
          accept: options.accept,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return { ...emptyResource('редирект без Location'), status: response.status };
        const next = new URL(location, safeUrl).toString();
        if (next === current) {
          return { ...emptyResource('редирект на себя'), status: response.status };
        }
        current = next;
        continue;
      }

      if (!response.ok) {
        // Заголовки нужны и на не-2xx: B2A-сканер читает x402-челлендж,
        // который по стандарту приходит именно с 402.
        return {
          ...emptyResource(`HTTP ${response.status}`),
          status: response.status,
          headers: pickHeaders(response.headers),
        };
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentTypeAllowed(contentType, kind)) {
        return { ...emptyResource('неожиданный Content-Type'), status: response.status };
      }

      const { text, truncated } = await readCapped(response, options.maxBytes);
      return {
        ok: true,
        status: response.status,
        text,
        chars: text.length,
        finalUrl: current,
        error: null,
        truncated,
        headers: pickHeaders(response.headers),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка';
      return emptyResource(message);
    }
  }

  return emptyResource('слишком много редиректов');
}

/**
 * Собирает снимок сайта. Никогда не бросает, кроме ошибки невалидного URL
 * (`IntegrationUrlError`), которую API превращает в 400.
 *
 * Порядок: сначала валидируем и резолвим origin, затем читаем четыре ресурса
 * параллельно. Если не ответил ни один — `ok: false`, а не «сайт без разметки».
 */
export async function fetchSiteSnapshot(rawUrl: string): Promise<SiteSnapshot> {
  const normalized = normalizeAuditUrl(rawUrl);
  const safeOrigin = await assertFetchableUrl(normalized);
  const origin = safeOrigin.origin;
  const requestedUrl = normalized;

  const [home, robots, llms, sitemap] = await Promise.all([
    safeFetchText(`${origin}/`, 'html'),
    safeFetchText(`${origin}/robots.txt`, 'text'),
    safeFetchText(`${origin}/llms.txt`, 'text'),
    safeFetchText(`${origin}/sitemap.xml`, 'xml'),
  ]);

  const ok = home.ok || robots.ok || llms.ok || sitemap.ok;
  return {
    requestedUrl,
    origin: home.ok ? new URL(home.finalUrl).origin : origin,
    fetchedAt: new Date().toISOString(),
    home,
    robots,
    llms,
    sitemap,
    ok,
    error: ok ? null : (home.error ?? 'сайт не ответил'),
  };
}
