/**
 * Публичный корень сайта и хелперы абсолютных URL для метаданных.
 *
 * - siteUrl — публичный корень, ГДЕ ЛЕЖИТ ЭТА СБОРКА, вместе с подкаталогом
 *   деплоя (если он есть). Значение приходит из NEXT_PUBLIC_SITE_URL на сборке,
 *   по умолчанию — канон https://getmono.site.
 *
 * - CANONICAL_HOST — единственный индексный хост. По умолчанию getmono.site;
 *   другой домен задаётся через NEXT_PUBLIC_CANONICAL_URL на сборке.
 *   Canonical и sitemap всегда указывают на него.
 *
 * ⚠️ Подкаталог должен быть уже внутри siteUrl. Раньше assetUrl() добавлял к
 * siteUrl ещё и NEXT_PUBLIC_BASE_PATH — при деплое в подкаталог получалось
 * /mono/mono/api/og, то есть битые OG-картинка и favicon. NEXT_PUBLIC_BASE_PATH
 * по-прежнему нужен Next для маршрутизации (см. next.config.mjs), но в
 * метаданные его подмешивать нельзя: Next не переписывает произвольные строки
 * в metadata.
 */

/** Канонический хост по умолчанию — боевой домен на Fly.io. */
const DEFAULT_CANONICAL_HOST = 'https://getmono.site';

/**
 * Переменная публичная (NEXT_PUBLIC_*), потому что CANONICAL_HOST использует
 * и клиентский сниппет виджета в кабинете. Пустое значение — канон getmono.site.
 */
export const CANONICAL_HOST =
  (process.env.NEXT_PUBLIC_CANONICAL_URL || '').replace(/\/+$/, '') || DEFAULT_CANONICAL_HOST;

/** Нормализует публичный корень сборки. Пустое значение — канон. */
export function resolveSiteUrl(raw?: string | null): string {
  const value = (raw ?? '').replace(/\/+$/, '');
  return value || CANONICAL_HOST;
}

export const siteUrl = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/** Абсолютный URL страницы на хосте этой сборки: siteUrl + /path + trailing slash. */
export function pageUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${siteUrl}${clean.replace(/\/?$/, '/')}`;
}

/** Канонический URL страницы — всегда CANONICAL_HOST, независимо от хоста сборки. */
export function canonicalPageUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${CANONICAL_HOST}${clean.replace(/\/?$/, '/')}`;
}

/** Абсолютный URL ассета из public/ (og, favicon и т.п.) на хосте этой сборки. */
export function assetUrl(assetPath: string): string {
  const clean = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${siteUrl}${clean}`;
}

/**
 * Путь до файла из public/ с учётом подкаталога деплоя.
 *
 * Для обычных ссылок (next/link) Next сам добавляет basePath, но голый <a href>
 * он не переписывает: при деплое в подкаталог (например, /mono) «/templates/x.txt»
 * ведёт в 404. Поэтому для скачиваемых файлов собираем путь здесь.
 * Пустой NEXT_PUBLIC_BASE_PATH (Fly, локальная сборка) даёт обычный «/...».
 */
export function publicPath(filePath: string): string {
  const clean = filePath.startsWith('/') ? filePath : `/${filePath}`;
  const base = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
  return `${base}${clean}`;
}
