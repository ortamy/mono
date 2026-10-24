/**
 * Публичный корень сайта и хелперы абсолютных URL для метаданных.
 *
 * - siteUrl — публичный корень, ГДЕ ЛЕЖИТ ЭТА СБОРКА, вместе с подкаталогом
 *   деплоя: для GitHub Pages это https://<user>.github.io/<repo>, для хостинга
 *   в корне домена — просто https://example.com. Значение приходит из
 *   NEXT_PUBLIC_SITE_URL на сборке.
 *
 * - CANONICAL_HOST — единственный индексный хост (Render). Зеркало GitHub Pages
 *   не индексируется: robots.txt закрывает его целиком, а canonical/sitemap
 *   всегда указывают на Render, даже если сборка идёт на Pages.
 *
 * ⚠️ Подкаталог должен быть уже внутри siteUrl. Раньше assetUrl() добавлял к
 * siteUrl ещё и NEXT_PUBLIC_BASE_PATH — на Pages получалось /mono/mono/api/og,
 * то есть битые OG-картинка и favicon. NEXT_PUBLIC_BASE_PATH по-прежнему нужен
 * Next для маршрутизации (см. next.config.mjs), но в метаданные его подмешивать
 * нельзя: Next не переписывает произвольные строки в metadata.
 */

/** Канонический хост продакшена. Поисковики должны индексировать только его. */
export const CANONICAL_HOST = 'https://mono-79im.onrender.com';

/** Нормализует публичный корень сборки. Пустое значение — канон на Render. */
export function resolveSiteUrl(raw?: string | null): string {
  const value = (raw ?? '').replace(/\/+$/, '');
  return value || CANONICAL_HOST;
}

/** Зеркало GitHub Pages: индексировать нельзя, иначе два хоста дерутся в выдаче. */
export function isGithubPagesMirror(url: string): boolean {
  return /github\.io/i.test(url);
}

export const siteUrl = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/** Абсолютный URL страницы на хосте этой сборки: siteUrl + /path + trailing slash. */
export function pageUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${siteUrl}${clean.replace(/\/?$/, '/')}`;
}

/** Канонический URL страницы — всегда Render, независимо от хоста сборки. */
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
 * он не переписывает: на GitHub Pages сайт живёт в /mono, и «/templates/x.txt»
 * там ведёт в 404. Поэтому для скачиваемых файлов собираем путь здесь.
 * Пустой NEXT_PUBLIC_BASE_PATH (Render, локальная сборка) даёт обычный «/...».
 */
export function publicPath(filePath: string): string {
  const clean = filePath.startsWith('/') ? filePath : `/${filePath}`;
  const base = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
  return `${base}${clean}`;
}
