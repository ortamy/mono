/**
 * Локаль раздела /agents и маркетинговых страниц.
 *
 * Русский лендинг остаётся каноническим `/agents` (без /ru).
 * Английская копия живёт под `/en/agents`, грузинская — под `/ka/*`.
 * Хелперы нормализуют trailing slash так же, как next.config (trailingSlash: true).
 */

export type AgentsLang = 'ru' | 'en';
export type Lang = AgentsLang | 'ka';

function withTrailingSlash(path: string): string {
  if (!path) return '/';
  return path.endsWith('/') ? path : `${path}/`;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim() || '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withTrailingSlash(withLead);
}

/** Язык по pathname: `/en` и `/en/...` — en, `/ka` и `/ka/...` — ka, всё остальное — ru. */
export function langFromPathname(pathname: string): Lang {
  const path = normalizePathname(pathname);
  if (path === '/en/' || path.startsWith('/en/')) return 'en';
  if (path === '/ka/' || path.startsWith('/ka/')) return 'ka';
  return 'ru';
}

export function agentsHomePath(lang: Lang = 'ru'): string {
  if (lang === 'en') return '/en/agents/';
  if (lang === 'ka') return '/ka/agents/';
  return '/agents/';
}

export function agentsWorkPath(slug: string, lang: Lang = 'ru'): string {
  const home = agentsHomePath(lang).replace(/\/$/, '');
  return `${home}/work/${slug}/`;
}

/**
 * Переключатель RU ↔ EN ↔ KA для текущего URL агентов.
 * Якоря (#work) сохраняем; неизвестные пути ведут на домашнюю страницу другой локали.
 * Цикл для агентов: ru → en → ka → ru (одиночный переключатель).
 */
export function switchAgentsLocalePath(pathname: string): string {
  const hashIndex = pathname.indexOf('#');
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const raw = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const path = normalizePathname(raw);
  const lang = langFromPathname(path);

  const next: Lang = lang === 'ru' ? 'en' : lang === 'en' ? 'ka' : 'ru';

  if (next === 'ru') {
    const stripped = path.replace(/^\/(en|ka)/, '') || '/';
    return `${withTrailingSlash(stripped)}${hash}`;
  }

  if (path === '/agents/' || path.startsWith('/agents/')) {
    return `/${next}${path}${hash}`;
  }

  return `${agentsHomePath(next)}${hash}`;
}

/**
 * Грузинские копии, которые реально собраны в app/ka (пути без префикса /ka).
 * Нужны, чтобы переключатель не вёл на несуществующие /ka/product или /ka/blog:
 * при отсутствии копии честнее открыть грузинскую главную.
 */
const KA_BASE_ROUTES = [
  '/',
  '/about/',
  '/agents/',
  '/audit/',
  '/brand/',
  '/contact/',
  '/mono/',
  '/privacy/',
  '/web/',
];

function hasKaRoute(base: string): boolean {
  if (KA_BASE_ROUTES.includes(base)) return true;
  // Кейсы агентов существуют и в грузинской версии.
  return base.startsWith('/agents/work/');
}

/**
 * Обобщённый переключатель локали для любой страницы.
 * targetLang — явно заданный целевой язык.
 * EN существует только в разделе /agents; KA — на страницах из KA_BASE_ROUTES.
 * Если копии нет, ведём на домашнюю страницу локали, а не на 404.
 */
export function switchLocalePath(pathname: string, targetLang: Lang): string {
  const hashIndex = pathname.indexOf('#');
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const raw = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const path = normalizePathname(raw);
  const current = langFromPathname(path);

  if (targetLang === current) return `${path}${hash}`;

  let base = path;
  if (path.startsWith('/en/') || path === '/en/') base = path.replace(/^\/en/, '') || '/';
  if (path.startsWith('/ka/') || path === '/ka/') base = path.replace(/^\/ka/, '') || '/';
  base = withTrailingSlash(base || '/');

  if (targetLang === 'ru') {
    return `${base}${hash}`;
  }

  if (targetLang === 'en') {
    if (base === '/agents/' || base.startsWith('/agents/')) {
      return `/en${base}${hash}`;
    }
    return `/en/agents/${hash}`;
  }

  if (base === '/') return `/ka/${hash}`;
  return hasKaRoute(base) ? `/ka${base}${hash}` : `/ka/${hash}`;
}

export function agentsHomePathKa(): string {
  return '/ka/agents/';
}
