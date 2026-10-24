/**
 * Серверная часть парсера чат-виджетов.
 *
 * Логика та же, что в scripts/find-chat-widgets.mjs: скачать HTML, поискать
 * сигнатуры, идти по списку последовательно с паузой. Отличия, которые нужны
 * именно API:
 *   - защита от SSRF: не ходим на localhost, приватные IP и адреса, куда
 *     редиректит проверяемый сайт (иначе /api/parser стал бы прокси внутрь сети);
 *   - ограничение размера ответа, чтобы один сайт не съел память процесса;
 *   - найденные виджеты дописываются в data/found-chats.json.
 *
 * Модуль импортируется только серверным роутом: node:dns и node:fs в клиентский
 * бандл попасть не должны.
 */

import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';

import {
  isWidgetId,
  normalizeWidgetUrl,
  type ParserRow,
  type WidgetId,
} from '@/lib/chat-widgets';

const REQUEST_TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 1_000;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7,ka;q=0.6',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

/**
 * Сигнатуры те же, что в CLI-скрипте. `\bb24\b` для Bitrix24 нужен, чтобы не
 * ловить «b24» внутри base64/хешей; при этом b24.js, b24-widget и b24.ru
 * остаются совпадениями.
 */
const WIDGET_SIGNATURES: ReadonlyArray<{ widget: WidgetId; pattern: RegExp }> = [
  { widget: 'jivosite', pattern: /jivosite|jivo_/i },
  { widget: 'intercom', pattern: /intercom/i },
  { widget: 'crisp', pattern: /crisp\.chat/i },
  { widget: 'chatra', pattern: /chatra/i },
  { widget: 'bitrix24', pattern: /bitrix24|\bb24\b/i },
  { widget: 'tawk.to', pattern: /tawk\.to/i },
  { widget: 'livechat', pattern: /livechatinc/i },
  { widget: 'zendesk', pattern: /zendesk/i },
];

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);
const OUTPUT_PATH = path.join(process.cwd(), 'data', 'found-chats.json');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------------------------------------------------------------- */
/* SSRF                                                                       */
/* -------------------------------------------------------------------------- */

/** Приватные, loopback и служебные адреса, на которые серверу ходить нельзя. */
function isPrivateAddress(address: string): boolean {
  const version = isIP(address);

  if (version === 4) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local, включая cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224 // multicast и зарезервированное
    );
  }

  if (version === 6) {
    const value = address.toLowerCase();
    if (value === '::' || value === '::1') return true;
    if (value.startsWith('::ffff:')) return isPrivateAddress(value.slice('::ffff:'.length));
    return (
      value.startsWith('fc') || // unique local fc00::/7
      value.startsWith('fd') ||
      value.startsWith('fe8') || // link-local fe80::/10
      value.startsWith('fe9') ||
      value.startsWith('fea') ||
      value.startsWith('feb')
    );
  }

  return false;
}

/**
 * Проверяет URL и его DNS-ответ. Одного разбора строки мало: домен может
 * резолвиться в 127.0.0.1, поэтому lookup обязателен. Остаточный риск (DNS
 * rebinding между lookup и fetch) для внутреннего инструмента приемлем.
 */
async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('поддерживаются только http и https');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) throw new Error('в URL нет домена');

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('локальные адреса проверять нельзя');
  }

  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('локальные адреса проверять нельзя');
    return;
  }

  let addresses: LookupAddress[];
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('домен не найден');
  }

  if (!addresses.length) throw new Error('домен не найден');
  if (addresses.some((record) => isPrivateAddress(record.address))) {
    throw new Error('домен ведёт на локальный адрес');
  }
}

/* -------------------------------------------------------------------------- */
/* Загрузка и разбор страницы                                                 */
/* -------------------------------------------------------------------------- */

function isHtmlContentType(contentType: string): boolean {
  if (!contentType) return true; // некоторые сайты не отдают заголовок вовсе
  return contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
}

/** Читает тело с потолком по размеру: один тяжёлый сайт не должен съесть память. */
async function readHtml(response: Response): Promise<string> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!isHtmlContentType(contentType)) {
    throw new Error(`ответ не HTML (${contentType.split(';')[0] || 'без content-type'})`);
  }

  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_HTML_BYTES) throw new Error('страница слишком большая');

  if (!response.body) return '';

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let size = 0;
  let text = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.byteLength;
      if (size > MAX_HTML_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // Соединение всё равно закрывается при выходе из функции.
        }
        throw new Error('страница слишком большая');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return text;
}

async function fetchHtml(url: URL, signal: AbortSignal): Promise<{ html: string; httpStatus: number }> {
  let current = url;

  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    await assertPublicUrl(current);

    // redirect: 'manual' — иначе fetch сам уйдёт на приватный адрес и обойдёт
    // проверку выше. Location разбираем и проверяем вручную.
    const response = await fetch(current, {
      redirect: 'manual',
      headers: BROWSER_HEADERS,
      signal,
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`HTTP ${response.status} без заголовка Location`);

      const next = new URL(location, current);
      try {
        await response.body?.cancel();
      } catch {
        // Тело редиректа не нужно; ошибка cancel не влияет на результат.
      }
      current = next;
      continue;
    }

    if (!response.ok) {
      const suffix = response.statusText ? ` ${response.statusText}` : '';
      throw new Error(`HTTP ${response.status}${suffix}`);
    }

    return { html: await readHtml(response), httpStatus: response.status };
  }

  throw new Error('слишком много перенаправлений');
}

function detectWidgets(html: string): WidgetId[] {
  return WIDGET_SIGNATURES.filter((signature) => signature.pattern.test(html)).map(
    (signature) => signature.widget,
  );
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'неизвестная ошибка';

  if (error.name === 'AbortError' || error.name === 'TimeoutError') {
    return `сайт не ответил за ${REQUEST_TIMEOUT_MS / 1000} секунд`;
  }

  const code = (error.cause as { code?: string } | undefined)?.code;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'домен не найден';
  if (code === 'ECONNREFUSED') return 'соединение отклонено';
  if (code === 'ECONNRESET') return 'соединение сброшено';
  if (code === 'UND_ERR_CONNECT_TIMEOUT') return 'сайт не ответил вовремя';
  if (typeof code === 'string' && code.startsWith('CERT_')) return 'ошибка TLS-сертификата';

  return error.message;
}

/* -------------------------------------------------------------------------- */
/* Публичный API                                                              */
/* -------------------------------------------------------------------------- */

/** Проверяет один сайт. Всегда возвращает строку — даже при ошибке. */
export async function scanUrl(rawUrl: string): Promise<ParserRow> {
  const startedAt = Date.now();
  const url = normalizeWidgetUrl(rawUrl);

  if (!url) {
    return {
      url: rawUrl,
      status: 'error',
      widgets: [],
      error: 'некорректный URL',
      durationMs: 0,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const { html, httpStatus } = await fetchHtml(new URL(url), controller.signal);
    const widgets = detectWidgets(html);

    return {
      url,
      status: widgets.length > 0 ? 'success' : 'empty',
      widgets,
      httpStatus,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      url,
      status: 'error',
      widgets: [],
      error: describeError(error),
      durationMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Проверяет список последовательно: пауза между запросами, без параллелизма. */
export async function scanUrls(urls: string[]): Promise<ParserRow[]> {
  const rows: ParserRow[] = [];

  // Классический for: при target es5 обход urls.entries() требует
  // downlevelIteration, а проект собирается без него (см. app/api/lead/route.ts).
  for (let index = 0; index < urls.length; index += 1) {
    rows.push(await scanUrl(urls[index]));
    if (index < urls.length - 1) await sleep(REQUEST_DELAY_MS);
  }

  return rows;
}

/* -------------------------------------------------------------------------- */
/* Сохранение результатов                                                     */
/* -------------------------------------------------------------------------- */

interface SavedEntry {
  url: string;
  widget: WidgetId;
}

/** Сериализует записи, чтобы два одновременных запроса не перетёрли файл. */
let saveQueue: Promise<void> = Promise.resolve();

function parseSavedEntries(raw: string): SavedEntry[] {
  const parsed: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!Array.isArray(parsed)) throw new Error('ожидался JSON-массив');

  return parsed.filter(
    (item): item is SavedEntry =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as SavedEntry).url === 'string' &&
      isWidgetId((item as SavedEntry).widget),
  );
}

async function persistFoundChats(additions: SavedEntry[]): Promise<number> {
  let existing: SavedEntry[] = [];

  try {
    existing = parseSavedEntries(await readFile(OUTPUT_PATH, 'utf8'));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw new Error(
        `не удалось прочитать data/found-chats.json: ${
          error instanceof Error ? error.message : 'неизвестная ошибка'
        }`,
      );
    }
  }

  const merged = new Map<string, SavedEntry>();
  for (const entry of existing) {
    merged.set(`${entry.url}\u0000${entry.widget}`, entry);
  }

  // Считаем только реально новые пары: повторная проверка того же сайта не
  // должна писать в отчёт «+1», если файл не изменился.
  let added = 0;
  for (const entry of additions) {
    const key = `${entry.url}\u0000${entry.widget}`;
    if (!merged.has(key)) {
      merged.set(key, entry);
      added += 1;
    }
  }

  // Map.forEach, а не spread: при target es5 итератор Map не разворачивается
  // без downlevelIteration.
  const next: SavedEntry[] = [];
  merged.forEach((entry) => next.push(entry));

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');

  return added;
}

/**
 * Дописывает найденные виджеты в data/found-chats.json (формат CLI-скрипта:
 * [{ url, widget }]). Существующие записи сохраняются, дубликаты схлопываются.
 */
export function saveFoundChats(rows: ParserRow[]): Promise<number> {
  const additions: SavedEntry[] = rows.flatMap((row) =>
    row.widgets.map((widget) => ({ url: row.url, widget })),
  );

  const task = saveQueue.then(() => persistFoundChats(additions));
  // Ошибка одного сохранения не должна блокировать следующие запросы.
  saveQueue = task.then(
    () => undefined,
    () => undefined,
  );

  return task;
}
