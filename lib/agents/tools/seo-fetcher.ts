/**
 * «Зрение» SEO-аудитора: живой снимок sitemap и мета-тегов сайта.
 *
 * Зачем отдельный модуль, а не вызовы fetch прямо в executive.ts:
 *   • сеть и таймауты живут в одном месте, промпт остаётся чистым;
 *   • без новых зависимостей — только нативные fetch и regex, как требует
 *     правило проекта «не тащить npm-пакет ради одной задачи»;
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

/** `<title>` и `<meta name="description">` из HTML (порядок атрибутов любой). */
function extractMeta(html: string): { title: string; description: string } {
  const rawTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const description =
    /<meta[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i.exec(html)?.[1] ??
    /<meta[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']description["'][^>]*>/i.exec(html)?.[1] ??
    '';
  return {
    title: decodeEntities(rawTitle.replace(/\s+/g, ' ').trim()),
    description: decodeEntities(description.trim()),
  };
}

/** Минимальный набор HTML-сущностей, которые реально встречаются в title/description. */
function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 160) : 'unknown error';
}

function formatPage(url: string, title: string, description: string): string {
  return [
    `### ${url}`,
    `- Title: ${title || '(missing)'}`,
    `- Description: ${description || '(missing)'}`,
  ].join('\n');
}

/**
 * Забрать sitemap и мета-теги первых пяти страниц.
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
        const { title, description } = extractMeta(html);
        return formatPage(url, title, description);
      } catch (error) {
        return `### ${url}\n- Failed to fetch: ${errorMessage(error)}`;
      }
    }),
  );

  return pages.join('\n\n');
}
