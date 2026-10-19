/**
 * Локаль раздела /agents.
 *
 * Русский лендинг остаётся каноническим `/agents` (без /ru).
 * Английская копия живёт под `/en/agents`. Хелперы нормализуют
 * trailing slash так же, как next.config (trailingSlash: true).
 */

export type AgentsLang = 'ru' | 'en';

function withTrailingSlash(path: string): string {
  if (!path) return '/';
  return path.endsWith('/') ? path : `${path}/`;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim() || '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withTrailingSlash(withLead);
}

/** Язык по pathname: `/en` и `/en/...` — en, всё остальное — ru. */
export function langFromPathname(pathname: string): AgentsLang {
  const path = normalizePathname(pathname);
  if (path === '/en/' || path.startsWith('/en/')) return 'en';
  return 'ru';
}

export function agentsHomePath(lang: AgentsLang = 'ru'): string {
  return lang === 'en' ? '/en/agents/' : '/agents/';
}

export function agentsWorkPath(slug: string, lang: AgentsLang = 'ru'): string {
  const home = agentsHomePath(lang).replace(/\/$/, '');
  return `${home}/work/${slug}/`;
}

/**
 * Переключатель RU ↔ EN для текущего URL агентов.
 * Якоря (#work) сохраняем; неизвестные пути ведут на домашнюю страницу другой локали.
 */
export function switchAgentsLocalePath(pathname: string): string {
  const hashIndex = pathname.indexOf('#');
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const raw = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const path = normalizePathname(raw);
  const lang = langFromPathname(path);

  if (lang === 'en') {
    const stripped = path.replace(/^\/en/, '') || '/';
    return `${withTrailingSlash(stripped)}${hash}`;
  }

  if (path === '/agents/' || path.startsWith('/agents/')) {
    return `/en${path}${hash}`;
  }

  return `/en/agents/${hash}`;
}
