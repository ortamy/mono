/**
 * «Зрение» SEO-аудитора: живой снимок sitemap, мета-тегов, H1, canonical,
 * hreflang и JSON-LD сайта.
 *
 * Зачем отдельный модуль, а не вызовы fetch прямо в executive.ts:
 *   • сеть и таймауты живут в одном месте, промпт остаётся чистым;
 *   • без новых зависимостей — только нативные fetch, regex и JSON.parse,
 *     как требует правило проекта «не тащить npm-пакет ради одной задачи»;
 *   • функция никогда не бросает: даже если сайт лежит, агент получает
 *     понятную строку «Failed to fetch» вместо падения запуска.
 *
 * Безопасность: URL берётся из фиксированного адреса в executive.ts, а не из
 * тела запроса, поэтому SSRF через эту функцию невозможен. HTML страниц —
 * недоверенные данные; вызывающая сторона оборачивает их в wrapUntrusted.
 */

/** Сколько страниц проверяем: пяти достаточно для первого экрана аудита. */
const MAX_PAGES = 5;

/** Один запрос не должен держать отчёт дольше 8 секунд. */
const FETCH_TIMEOUT_MS = 8_000;

/** H1 — недоверенный текст: обрезаем, чтобы страница не раздула промпт. */
const MAX_H1_TEXT = 160;

/** Title/description из чужого HTML тоже не должны занимать весь промпт. */
const MAX_META_TEXT = 300;

/** Больше типов JSON-LD агенту не нужно; защита от гигантской разметки. */
const MAX_JSONLD_TYPES = 12;

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'user-agent': 'mono-seo-auditor/1.0 (+https://getmono.site)' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** Первые N URL из sitemap.xml: `<loc>` — единственный нужный тег. */
function extractLocations(xml: string, limit = MAX_PAGES): string[] {
  const urls: string[] = [];
  const pattern = /<loc>(.*?)<\/loc>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    const url = match[1].trim();
    if (!url || urls.includes(url)) continue;
    urls.push(url);
    if (urls.length >= limit) break;
  }
  return urls;
}

/** Всё, что агент должен «видеть» на одной странице. */
export interface SeoSnapshot {
  title: string;
  description: string;
  /** Тексты всех H1 на странице в порядке появления (теги внутри срезаны). */
  h1s: string[];
  canonical: string | null;
  /** Значения hreflang из `<link rel="alternate">`; язык нужен, а не URL. */
  hreflangs: string[];
  /** @type страницы: верхний уровень и узлы @graph, без вложенных сущностей. */
  jsonLdTypes: string[];
}

/** `<title>` и `<meta name="description">` из HTML (порядок атрибутов любой). */
function extractMeta(html: string): { title: string; description: string } {
  const rawTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const description =
    /<meta[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i.exec(html)?.[1] ??
    /<meta[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']description["'][^>]*>/i.exec(html)?.[1] ??
    '';
  return {
    title: clampText(decodeEntities(rawTitle), MAX_META_TEXT),
    description: clampText(decodeEntities(description), MAX_META_TEXT),
  };
}

/** Минимальный набор HTML-сущностей, которые реально встречаются в разметке. */
function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(x?)([0-9a-f]+);/gi, (whole, hex: string, digits: string) => {
      const code = Number.parseInt(digits, hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    });
}

/**
 * Схлопнуть пробелы и обрезать недоверенный текст: переводы строк из HTML
 * иначе ломают структуру блока, а простыня вытесняет остальные страницы.
 */
function clampText(value: string, limit: number): string {
  const oneLine = value.replace(/\s+/g, ' ').trim();
  return oneLine.length > limit ? `${oneLine.slice(0, limit).trimEnd()}...` : oneLine;
}

/**
 * Атрибуты одного тега в нижнем регистре: React отдаёт `hrefLang` (camelCase),
 * а HTML-парсеры и спецификация ждут `hreflang`, поэтому имя нормализуем.
 */
function readAttributes(tag: string): Record<string, string> {
  // null-прототип: имя атрибута приходит из чужого HTML, `__proto__` не должен
  // трогать прототип объекта.
  const attributes: Record<string, string> = Object.create(null);
  const pattern = /([a-z_:][-a-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(tag)) !== null) {
    const name = match[1].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(attributes, name)) continue;
    attributes[name] = clampText(decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''), 512);
  }
  return attributes;
}

/** `<h1>` без вложенной разметки: `<br />` и `<span>` не должны склеивать слова. */
function extractH1s(html: string): string[] {
  const textHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');

  const h1s: string[] = [];
  const pattern = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(textHtml)) !== null) {
    const text = clampText(decodeEntities(match[1].replace(/<[^>]*>/g, ' ')), MAX_H1_TEXT);
    h1s.push(text);
  }
  return h1s;
}

/** canonical и hreflang из `<link>`: атрибуты могут идти в любом порядке. */
function extractLinks(html: string): { canonical: string | null; hreflangs: string[] } {
  let canonical: string | null = null;
  const hreflangs: string[] = [];

  const pattern = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const attributes = readAttributes(match[0]);
    const href = attributes.href ?? '';
    if (!href) continue;

    const rels = (attributes.rel ?? '').toLowerCase().split(/\s+/);
    if (canonical === null && rels.includes('canonical')) canonical = href;

    const lang = attributes.hreflang ?? '';
    if (lang && rels.includes('alternate')) {
      if (!hreflangs.some((seen) => seen.toLowerCase() === lang.toLowerCase())) hreflangs.push(lang);
    }
  }

  return { canonical, hreflangs };
}

/** Строковое или массивное значение `@type` — в один список без дублей. */
function addTypes(value: unknown, types: string[]): void {
  if (typeof value === 'string') {
    const type = value.replace(/\s+/g, ' ').trim();
    if (type && !types.includes(type)) types.push(type);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) addTypes(item, types);
  }
}

/**
 * Типы страницы, а не всей вложенности: JSON-LD на сайте — `@graph`
 * (Organization + ProfessionalService) и отдельный Service. Вложенные
 * ContactPoint/PostalAddress/AggregateOffer агенту только шумят.
 */
function collectJsonLdTypes(data: unknown, types: string[]): void {
  if (Array.isArray(data)) {
    for (const node of data) collectJsonLdTypes(node, types);
    return;
  }
  if (!data || typeof data !== 'object') return;

  const record = data as Record<string, unknown>;
  addTypes(record['@type'], types);

  if (Array.isArray(record['@graph'])) {
    for (const node of record['@graph']) {
      if (node && typeof node === 'object') {
        addTypes((node as Record<string, unknown>)['@type'], types);
      }
    }
  }
}

/** Запасной путь: JSON-LD не разобрался, но `@type` в тексте всё равно виден. */
function regexJsonLdTypes(raw: string): string[] {
  const types: string[] = [];
  const pattern = /"@type"\s*:\s*(?:"([^"]+)"|\[([^\]]*)\])/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    if (match[1]) {
      addTypes(decodeEntities(match[1]), types);
      continue;
    }
    const array = match[2] ?? '';
    const quotedPattern = /"([^"]+)"/g;
    let quoted: RegExpExecArray | null;
    while ((quoted = quotedPattern.exec(array)) !== null) addTypes(quoted[1], types);
  }
  return types;
}

/** Содержимое `<script type="application/ld+json">` и только его `@type`. */
function extractJsonLdTypes(html: string): string[] {
  const types: string[] = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const attributes = readAttributes(`<script${match[1]}>`);
    // `application/ld+json; charset=utf-8` — тот же тип, но с параметром.
    const type = (attributes.type ?? '').toLowerCase().split(';')[0].trim();
    if (type !== 'application/ld+json') continue;

    const raw = match[2].trim();
    if (!raw) continue;

    try {
      collectJsonLdTypes(JSON.parse(raw), types);
    } catch {
      for (const fallback of regexJsonLdTypes(raw)) addTypes(fallback, types);
    }
    if (types.length >= MAX_JSONLD_TYPES) break;
  }
  return types.slice(0, MAX_JSONLD_TYPES);
}

/** Разобрать HTML страницы в снимок для промпта (чистая функция, без сети). */
export function parseSeoSnapshot(html: string): SeoSnapshot {
  const { title, description } = extractMeta(html);
  const { canonical, hreflangs } = extractLinks(html);
  return {
    title,
    description,
    h1s: extractH1s(html),
    canonical,
    hreflangs,
    jsonLdTypes: extractJsonLdTypes(html),
  };
}

/** Блок для промпта: ровно те поля, по которым аудитор ставит диагноз. */
export function formatSeoPage(url: string, seo: SeoSnapshot): string {
  const h1Text =
    seo.h1s.length === 0
      ? '(Text: none)'
      : `(Text: ${seo.h1s.map((text) => (text ? `"${text}"` : '(empty)')).join(' | ')})`;

  return [
    `### URL: ${url}`,
    `- Title: ${seo.title || '(missing)'}`,
    `- Description: ${seo.description || '(missing)'}`,
    `- H1 Count: ${seo.h1s.length} ${h1Text}`,
    `- Canonical: ${seo.canonical || '(missing)'}`,
    `- Hreflang: ${seo.hreflangs.length > 0 ? seo.hreflangs.join(', ') : '(missing)'}`,
    `- JSON-LD Types: ${seo.jsonLdTypes.length > 0 ? seo.jsonLdTypes.join(', ') : '(missing)'}`,
  ].join('\n');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 160) : 'unknown error';
}

/**
 * Забрать sitemap и SEO-снимок первых пяти страниц.
 *
 * Снимок включает title, description, все H1, canonical, hreflang и типы
 * JSON-LD: без них модель считала, что разметки нет, и выдавала ложные
 * «отсутствует H1 / canonical / hreflang / JSON-LD».
 *
 * Возвращает готовый к вставке в промпт текст. Ошибка сети не бросает
 * исключение: sitemap целиком — строка «Failed to fetch…», отдельная страница —
 * пометка в своём блоке, остальные страницы всё равно попадают в отчёт.
 */
export async function fetchSiteSeoData(baseUrl: string): Promise<string> {
  const root = baseUrl.replace(/\/+$/, '');

  let sitemap: string;
  try {
    sitemap = await fetchText(`${root}/sitemap.xml`);
  } catch (error) {
    return `Failed to fetch ${root}/sitemap.xml: ${errorMessage(error)}`;
  }

  const urls = extractLocations(sitemap);
  if (urls.length === 0) {
    return `Failed to fetch: no <loc> entries in ${root}/sitemap.xml`;
  }

  const pages = await Promise.all(
    urls.map(async (url) => {
      try {
        const html = await fetchText(url);
        return formatSeoPage(url, parseSeoSnapshot(html));
      } catch (error) {
        return `### URL: ${url}\n- Failed to fetch: ${errorMessage(error)}`;
      }
    }),
  );

  return pages.join('\n\n');
}
