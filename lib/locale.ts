/**
 * Локаль раздела /ai-agents и маркетинговых страниц.
 *
 * Русский лендинг остаётся каноническим `/ai-agents` (без /ru).
 * Английские копии живут под `/en/*` (главная, продукт, студия, услуги, агенты,
 * блог), грузинские — под `/ka/*`.
 * Хелперы нормализуют trailing slash так же, как next.config (trailingSlash: true).
 *
 * Непереведённые страницы не отдают 404 и не подменяются чужой страницей:
 * переключатель локали ведёт на общую заглушку `/en/under-construction` или
 * `/ka/under-construction` (components/UnderConstruction.tsx).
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

/**
 * Язык по pathname: `/en` и `/en/...` — en, `/ka` и `/ka/...` — ka, всё
 * остальное — ru. Русский — канонический язык сайта, поэтому `/enterprise` —
 * русская версия, а английская живёт под `/en/enterprise` (как `/agent-os`).
 */
export function langFromPathname(pathname: string): Lang {
  const path = normalizePathname(pathname);
  if (path === '/en/' || path.startsWith('/en/')) return 'en';
  if (path === '/ka/' || path.startsWith('/ka/')) return 'ka';
  return 'ru';
}

export function agentsHomePath(lang: Lang = 'ru'): string {
  if (lang === 'en') return '/en/ai-agents/';
  if (lang === 'ka') return '/ka/ai-agents/';
  return '/ai-agents/';
}

export function agentsWorkPath(slug: string, lang: Lang = 'ru'): string {
  const home = agentsHomePath(lang).replace(/\/$/, '');
  return `${home}/work/${slug}/`;
}

/** Отрезает префикс локали: `/ka/about/` → `/about/`, `/en/` → `/`. */
function stripLocalePrefix(path: string): string {
  if (path.startsWith('/en/') || path === '/en/') {
    return withTrailingSlash(path.replace(/^\/en/, '') || '/');
  }
  if (path.startsWith('/ka/') || path === '/ka/') {
    return withTrailingSlash(path.replace(/^\/ka/, '') || '/');
  }
  return path;
}

/**
 * Переключатель RU ↔ EN ↔ KA для текущего URL агентов.
 * Якоря (#work) сохраняем; неизвестные пути ведут на домашнюю страницу другой локали.
 * Цикл для агентов: ru → en → ka → ru (одиночный переключатель).
 *
 * Путь сначала приводится к виду без префикса локали: иначе кейс
 * `/en/ai-agents/work/foo/` не распознавался как страница агентов, и переключатель
 * на KA выбрасывал посетителя на /ka/ai-agents/ вместо того же кейса.
 */
export function switchAgentsLocalePath(pathname: string): string {
  const hashIndex = pathname.indexOf('#');
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const raw = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const path = normalizePathname(raw);
  const lang = langFromPathname(path);

  const next: Lang = lang === 'ru' ? 'en' : lang === 'en' ? 'ka' : 'ru';

  const base = stripLocalePrefix(path);
  const isAgentsPage = base === '/ai-agents/' || base.startsWith('/ai-agents/');

  if (!isAgentsPage) return `${agentsHomePath(next)}${hash}`;
  if (next === 'ru') return `${base}${hash}`;
  return `/${next}${base}${hash}`;
}

/**
 * Грузинские копии, которые реально собраны в app/ka (пути без префикса /ka).
 * Нужны, чтобы переключатель не вёл на несуществующие /ka/product или /ka/blog:
 * при отсутствии копии честнее открыть заглушку — она сама объяснит, что
 * перевода нет, и через 5 секунд уведёт на русскую версию.
 */
const KA_BASE_ROUTES = [
  '/',
  '/about/',
  '/ai-agents/',
  '/audit/',
  '/contact/',
  '/privacy/',
  '/web/',
];

function hasKaRoute(base: string): boolean {
  if (KA_BASE_ROUTES.includes(base)) return true;
  // Кейсы агентов существуют и в грузинской версии.
  return base.startsWith('/ai-agents/work/');
}

/**
 * Английские копии, которые реально собраны в app/en (пути без префикса /en).
 *
 * Список явный, а не «всё, что начинается на /en»: переключатель локали должен
 * вести только туда, где страница существует. Переведённые разделы — главная,
 * продукт (/concierge, /pricing), студия (/about, /contact, /privacy, /terms) и
 * услуги (/web) плюс уже жившие под /en разделы агентов и блога. E-commerce
 * (/mono) и Brand (/brand) удалены из проекта, поэтому их здесь нет.
 * Всё остальное (/product, /stack, /audit, /design, /developer,
 * /demo/*) английской копии не имеет и уводит на заглушку
 * /en/under-construction/ — это честнее, чем 404 или чужая страница.
 */
const EN_BASE_ROUTES = [
  '/',
  '/concierge/',
  '/pricing/',
  '/contact/',
  '/privacy/',
  // /terms переведён в app/en/terms — английская версия условий должна быть
  // доступна с переключателя и из подвала, а не уводить на заглушку.
  '/terms/',
  '/about/',
  '/web/',
  '/ai-agents/',
  '/blog/',
  // /cases — витрина живых демо; английская копия app/en/cases.
  '/cases/',
  // /voice — лендинг голосового AI-администратора: английская копия
  // app/en/voice, поэтому переключатель ведёт на неё, а не на заглушку.
  '/voice/',
  // /ai-agents/clinics-hotels — кампанийный лендинг Agentic AI. RU-версия каноническая
  // (/ai-agents/clinics-hotels), EN-копия app/en/ai-agents/clinics-hotels, чтобы переключатель не уводил
  // на заглушку и не показывал английский текст под русским адресом.
  '/ai-agents/clinics-hotels/',
  // /agent-os — флагманский Enterprise-лендинг. Пара app/agent-os ↔
  // app/en/agent-os, поэтому переключатель остаётся на той же странице.
  '/agent-os/',
  // /enterprise — high-ticket лендинг Agentic OS. Пара app/enterprise ↔
  // app/en/enterprise; без этой строки EN-переключатель уводил бы на заглушку
  // вместо английской копии.
  '/enterprise/',
  // /enterprise-os — лендинг крупного сегмента (мульти-агентные сети, HITL и
  // безопасность, выделенный SLA). У пары app/enterprise-os ↔
  // app/en/enterprise-os есть английская копия, поэтому переключатель остаётся
  // на той же странице, а не уводит на /en/under-construction/.
  '/enterprise-os/',
  // Лендинги среднего бизнеса (Revenue Engine и Omnichannel AI), бывший
  // /mid-market/agentic-system (теперь meta-refresh на /agent-os) и A.R.G.U.S.
  // — лендинг безопасности ИИ. У каждой пары есть EN-двойник, поэтому
  // переключатель остаётся на той же странице, а не уводит на
  // /en/under-construction/. Список явный, как и остальной EN_BASE_ROUTES:
  // здесь только реально собранные страницы.
  '/mid-market/agentic-system/',
  '/omnichannel-ai/',
  '/revenue-engine/',
  '/enterprise/argus/',
  // «AI-поиск» (AEO) — живой индексируемый лендинг по адресу /ai-search
  // (бывший /lead-gen). EN-двойник существует, поэтому переключатель с
  // /ai-search/ ведёт на /en/ai-search/, а не на заглушку.
  '/ai-search/',
  // /ai-audience — продуктовый лендинг AI Audience. Пара app/ai-audience ↔
  // app/en/ai-audience, поэтому переключатель остаётся на той же странице.
  '/ai-audience/',
  // /agents — каталог готовых агентов: у него есть EN-двойник /en/agents,
  // поэтому переключатель остаётся на той же странице, а не уводит на
  // /en/under-construction/. Детальные страницы /agents/[slug] переведены
  // целиком (app/en/agents/[slug]), их покрывает отдельная ветка ниже.
  '/agents/',
  // /industries — индекс отраслевых решений, вход из пункта «Все отрасли».
  // Пара app/industries ↔ app/en/industries, поэтому EN-переключатель остаётся
  // на той же странице, а не уводит на /en/under-construction/.
  '/industries/',
  // /for-small-business — единый хаб решений (сайт с AI-консьержем, Agent OS,
  // Enterprise). Пара app/for-small-business ↔ app/en/for-small-business, поэтому EN-переключатель
  // остаётся на той же странице. Прежний /system больше не отдельный лендинг:
  // он 301-редиректит сюда, и в этом списке его быть не должно — иначе
  // переключатель языка на заглушке /system/ уводил бы на /en/system/.
  '/for-small-business/',
  // /for-mid-market и /for-enterprise — сегментные хабы, появившиеся 2026-11-05
  // вместо единого /solutions. У каждого есть EN-двойник, поэтому переключатель
  // остаётся на той же странице, а не уводит на /en/under-construction/.
  '/for-mid-market/',
  '/for-enterprise/',
  // /partners — партнёрская программа. Пара app/partners ↔ app/en/partners
  // собирается из общего `PartnerLanding`, поэтому переключатель остаётся на
  // той же странице, а не уводит на /en/under-construction/.
  '/partners/',
];

function hasEnRoute(base: string): boolean {
  if (EN_BASE_ROUTES.includes(base)) return true;
  // Поддеревья переведены целиком: кейсы агентов, каталог /agents/<slug> и
  // статьи EN-блога сохраняют slug в английской версии, поэтому
  // /agents/foo → /en/agents/foo, /ai-agents/work/foo → /en/ai-agents/work/foo.
  return (
    base.startsWith('/agents/') ||
    base.startsWith('/ai-agents/work/') ||
    base.startsWith('/blog/')
  );
}

/** Сегмент, под которым живут сами заглушки (без префикса локали). */
const UNDER_CONSTRUCTION_BASE = '/under-construction/';

/**
 * Адрес заглушки «страница ещё не переведена».
 *
 * Единая точка правды: её рендерят app/en/under-construction/page.tsx и
 * app/ka/under-construction/page.tsx, и сюда же ведёт переключатель локали,
 * когда у запрошенной страницы нет копии в выбранном языке.
 */
export function underConstructionPath(lang: 'en' | 'ka'): string {
  return lang === 'en' ? '/en/under-construction/' : '/ka/under-construction/';
}

/**
 * Обобщённый переключатель локали для любой страницы.
 *
 * targetLang — явно заданный целевой язык. Смысл не в том, чтобы «как-то»
 * сменить язык, а в том, чтобы не врать: если копии страницы в этом языке нет,
 * ведём на заглушку /{lang}/under-construction/, а не на /en/ai-agents.
 *
 * Раньше переключатель вёл на английскую домашнюю раздела агентов: с /pricing
 * клик по EN открывал чужую страницу (выглядело как сломанная навигация).
 * Теперь переведённая страница остаётся на месте, а непереведённая честно
 * уходит на заглушку.
 *
 * RU — канонический язык: у каждой страницы есть русская версия, поэтому
 * назад ведём простым срезанием префикса.
 */
export function switchLocalePath(pathname: string, targetLang: Lang): string {
  const hashIndex = pathname.indexOf('#');
  const hash = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const raw = hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const path = normalizePathname(raw);
  const current = langFromPathname(path);

  if (targetLang === current) return `${path}${hash}`;

  const base = stripLocalePrefix(path);

  if (targetLang === 'ru') {
    // У заглушки нет русского двойника: «назад» с неё ведёт на главную.
    return base === UNDER_CONSTRUCTION_BASE ? '/' : `${base}${hash}`;
  }

  if (targetLang === 'en') {
    return hasEnRoute(base) ? `/en${base}${hash}` : underConstructionPath('en');
  }

  // KA: главная существует, остальное — только страницы из KA_BASE_ROUTES.
  // Если перевода нет, заглушка получает `?from=` — по нему её кнопка и
  // авто-переход ведут на русскую версию той же страницы, а не на главную.
  if (base === '/') return '/ka/';
  // Сама заглушка не имеет русского двойника: `?from=/under-construction/`
  // повёл бы на 404.
  if (base === UNDER_CONSTRUCTION_BASE) return underConstructionPath('ka');
  return hasKaRoute(base)
    ? `/ka${base}${hash}`
    : `${underConstructionPath('ka')}?from=${encodeURIComponent(base)}${hash}`;
}

export function agentsHomePathKa(): string {
  return '/ka/ai-agents/';
}

/**
 * Ранний синхронизатор языка: инлайновый скрипт в <head> (app/layout.tsx).
 *
 * Root layout общий для всех локалей, а атрибут <html lang> в Next можно задать
 * только там. Из-за этого статический HTML английских страниц отдавался с
 * lang="ru", и до гидратации скринридер и краулеры видели неверный язык, а
 * skip-link — русский текст на /en. Скрипт выполняется до отрисовки body и
 * сразу выставляет lang по pathname; он же переключает двуязычный skip-link,
 * как только появляется DOM.
 *
 * Дублирует langFromPathname нарочно: это отдельный инлайновый скрипт, он не
 * может импортировать TS-модуль. Правило то же: /en и /en/... — en, /ka и
 * /ka/... — ka, всё остальное — ru (включая /enterprise: русская версия —
 * каноническая, английская живёт под /en/enterprise).
 */
export const LANG_INIT_SCRIPT = `(function(){try{var p=location.pathname;var l=(p==='/en'||p.indexOf('/en/')===0)?'en':((p==='/ka'||p.indexOf('/ka/')===0)?'ka':'ru');document.documentElement.lang=l;function s(){var r=document.querySelector('[data-skip-lang="ru"]');var e=document.querySelector('[data-skip-lang="en"]');if(r)r.hidden=l==='en';if(e)e.hidden=l!=='en';}if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',s,{once:true});}else{s();}}catch(_){}})();`;
