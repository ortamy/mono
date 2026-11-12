/**
 * Чтение страниц конкурента сверх главной.
 *
 * Зачем отдельный модуль:
 *   • `fetchSiteSnapshot` читает ровно четыре ресурса (главная, robots, llms,
 *     sitemap). Для «что забрать в продукт» нужны цены, фичи и блог — это
 *     sitemap + до трёх страниц;
 *   • каждый URL проходит `assertFetchableUrl` (https, приватные адреса, DNS),
 *     и это единственная SSRF-граница для дополнительных страниц;
 *   • парсер текста и выбор страниц — чистые функции: их можно проверить
 *     фикстурой без сети.
 *
 * Модуль серверный: тянет `node:dns` через `assertFetchableUrl`.
 */

import { assertFetchableUrl } from '@/lib/integrations/url';

/** Сколько HTML готовы скачать с одной страницы. */
const MAX_HTML_BYTES = 600_000;
const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

/** Потолок текста, который вообще может попасть в промпт (дальше режет run). */
const MAX_EXTRACTED = 20_000;

/** Расширения, которые не являются «страницей продукта». */
const ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|ico|pdf|zip|rar|mp4|mp3|webm|css|js|xml|txt|woff2?|ttf)$/i;

interface PageSignal {
  pattern: RegExp;
  score: number;
}

/**
 * Эвристика «где у конкурента продукт». Это не краулер: три страницы, которые
 * чаще всего отвечают на вопрос «что они продают и как упаковывают».
 */
const PAGE_SIGNALS: readonly PageSignal[] = [
  { pattern: /(^|[/_-])(pricing|prices?|plans?|tariffs?)([/_.-]|$)/i, score: 100 },
  { pattern: /(^|[/_-])(features?|product|platform)([/_.-]|$)/i, score: 95 },
  { pattern: /(^|[/_-])(solutions?|use-cases?|industries)([/_.-]|$)/i, score: 85 },
  { pattern: /(^|[/_-])(services?|uslugi|ceny|tarify|produkty)([/_.-]|$)/i, score: 80 },
  { pattern: /(^|[/_-])(blog|articles?|guides?|resources?)([/_.-]|$)/i, score: 70 },
  { pattern: /(^|[/_-])(customers?|cases?|keysy|portfolio)([/_.-]|$)/i, score: 60 },
  { pattern: /(^|[/_-])(about|company|o-nas)([/_.-]|$)/i, score: 40 },
];

export interface CompetitorPageText {
  /** Финальный URL после редиректов — на него ссылается цитата. */
  url: string;
  status: number;
  chars: number;
  text: string;
  error: string | null;
}

function emptyPage(url: string, error: string, status = 0): CompetitorPageText {
  return { url, status, chars: 0, text: '', error };
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    mdash: '—',
    ndash: '–',
    laquo: '«',
    raquo: '»',
    rsquo: '’',
    lsquo: '‘',
    ldquo: '“',
    rdquo: '”',
    hellip: '…',
    middot: '·',
    copy: '©',
  };

  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name: string) => named[name.toLowerCase()] ?? match);
}

/**
 * HTML → читаемый текст. Намеренно без DOM-парсера: в Node его нет, а тянуть
 * `jsdom` ради четырёх страниц — лишняя зависимость.
 *
 * Что выкидываем: script/style/noscript/svg/iframe/template (там нет контента),
 * теги и entities. Что сохраняем: порядок блоков через переводы строк — модели
 * проще сопоставить цитату с разделом.
 */
export function extractPageText(html: string): string {
  const withoutNoise = html.replace(
    /<(script|style|noscript|svg|iframe|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ' ',
  );

  const withBreaks = withoutNoise
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|header|footer|nav|blockquote|dd|dt)>/gi, '\n');

  const text = decodeEntities(withBreaks.replace(/<[^>]+>/g, ' '))
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');

  return text.replace(/\n{3,}/g, '\n\n').slice(0, MAX_EXTRACTED);
}

/**
 * Хост из origin.
 *
 * Вызывающий код передаёт `facts.origin` — полный `https://host`, а тесты и
 * старые вызовы — bare `host`. Сравнивать `parsed.hostname` со строкой целиком
 * нельзя: `site.ge` никогда не равно `https://site.ge`, и все страницы молча
 * отбрасывались. Приводим оба вида к хосту.
 */
function hostOf(origin: string): string {
  const trimmed = origin.trim().toLowerCase();
  if (!trimmed) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return trimmed.replace(/^www\./, '');
  }
}

/** `loc` из sitemap: только same-origin, без query/hash, до 200 адресов. */
export function parseSitemapUrls(xml: string, origin: string): string[] {
  const cleanOrigin = hostOf(origin);
  if (!cleanOrigin) return [];

  const seen = new Set<string>();
  const urls: string[] = [];
  const locRe = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;

  while ((match = locRe.exec(xml)) !== null && urls.length < 200) {
    let parsed: URL;
    try {
      parsed = new URL(decodeEntities(match[1]).trim());
    } catch {
      continue;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    if (parsed.hostname.toLowerCase().replace(/^www\./, '') !== cleanOrigin) continue;
    if (parsed.pathname === '/' || parsed.pathname === '') continue;
    if (ASSET_RE.test(parsed.pathname)) continue;

    const key = parsed.pathname.replace(/\/+$/, '') || '/';
    if (seen.has(key)) continue;
    seen.add(key);
    // http из sitemap апгрейдим до https: публичный fetch всё равно требует
    // https, а редирект с http съел бы один из трёх хопов.
    urls.push(`https://${parsed.host}${parsed.pathname}`.replace(/\/+$/, ''));
  }

  return urls;
}

/**
 * Выбрать до `max` страниц по эвристике. Возвращает URL без query: цитата
 * должна ссылаться на стабильный адрес.
 */
export function selectPageUrls(
  urls: readonly string[],
  origin: string,
  max = 3,
): string[] {
  const cleanOrigin = hostOf(origin);
  if (!cleanOrigin || max <= 0) return [];

  const scored: Array<{ url: string; score: number }> = [];
  const seen = new Set<string>();

  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      continue;
    }
    if (parsed.hostname.toLowerCase().replace(/^www\./, '') !== cleanOrigin) continue;
    if (parsed.pathname === '/' || parsed.pathname === '') continue;
    if (ASSET_RE.test(parsed.pathname)) continue;

    const path = parsed.pathname.replace(/\/+$/, '');
    if (seen.has(path)) continue;
    seen.add(path);

    let score = 0;
    for (const signal of PAGE_SIGNALS) {
      if (signal.pattern.test(`${parsed.pathname}/`)) {
        score = Math.max(score, signal.score);
      }
    }
    if (score === 0) continue;

    scored.push({ url: `https://${parsed.host}${path}`, score });
  }

  return scored
    .sort((left, right) => right.score - left.score || left.url.localeCompare(right.url))
    .slice(0, max)
    .map((item) => item.url);
}

/** Дочитать тело с потолком, не дожидаясь гигабайта. */
async function readCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - total));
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

  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Скачать и очистить страницу. Никогда не бросает: ошибка одной страницы — это
 * `error` в фактах, а не падение всего прогона.
 */
export async function fetchPageText(rawUrl: string): Promise<CompetitorPageText> {
  let current = rawUrl;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const safeUrl = await assertFetchableUrl(current);
      const response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: {
          'user-agent': 'mono-competitor-intel/1.0 (+https://getmono.site)',
          accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return emptyPage(current, 'редирект без Location', response.status);
        const next = new URL(location, safeUrl).toString();
        if (next === current) return emptyPage(current, 'редирект на себя', response.status);
        current = next;
        continue;
      }

      if (!response.ok) return emptyPage(current, `HTTP ${response.status}`, response.status);

      const contentType = response.headers.get('content-type') ?? '';
      const type = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
      if (type && type !== 'text/html' && type !== 'application/xhtml+xml') {
        return emptyPage(current, 'неожиданный Content-Type', response.status);
      }

      const html = await readCapped(response, MAX_HTML_BYTES);
      const text = extractPageText(html);
      return {
        url: safeUrl.origin + safeUrl.pathname.replace(/\/+$/, ''),
        status: response.status,
        chars: text.length,
        text,
        error: null,
      };
    }

    return emptyPage(current, 'слишком много редиректов');
  } catch (error) {
    return emptyPage(
      current,
      error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка',
    );
  }
}
