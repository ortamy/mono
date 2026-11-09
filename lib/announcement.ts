/**
 * Верхний анонс «marketplace_launch»: одна точка правды для показа и текстов.
 *
 * Баннер живёт в корневом layout, а шапка — в каждой странице отдельно.
 * Поэтому модуль не знает ни React, ни Next: он отвечает на три вопроса —
 * где показывать, что писать и как запомнить закрытие. Его же использует
 * инлайн-скрипт в <head> (ANNOUNCEMENT_INIT_SCRIPT): решение принимается до
 * первой отрисовки, иначе sticky-шапка сдвигалась бы уже после гидратации
 * (CLS на первом экране и мигание баннера у тех, кто его закрыл).
 *
 * Показываем только на главной и в разделе AI-агентов (RU/EN). На страницах
 * каталога /agents и /en/agents — нет: баннер ведёт туда, дублировать CTA на
 * целевой странице бессмысленно. После визита в каталог в этой вкладке баннер
 * тоже молчит (sessionStorage): пользователь уже видел витрину.
 *
 * KA исключён намеренно: грузинской версии каталога нет, ссылка вела бы
 * на заглушку. Текст без перевода хуже, чем отсутствие анонса.
 */

export const ANNOUNCEMENT_ID = 'marketplace_launch';

/** localStorage: пользователь закрыл анонс и больше не хочет его видеть. */
export const ANNOUNCEMENT_STORAGE_KEY = 'mono.announcement.marketplace_launch';

/** sessionStorage: в этой вкладке уже были в магазине — не дублируем CTA. */
export const MARKETPLACE_SEEN_KEY = 'mono.marketplace.seen';

/** Атрибут на <html>: по нему CSS показывает бар и сдвигает шапку. */
export const ANNOUNCEMENT_ATTR = 'data-announcement';
export const ANNOUNCEMENT_OPEN = 'open';

/** Событие для useSyncExternalStore: закрытие и межвкладочные изменения. */
export const ANNOUNCEMENT_EVENT = 'mono:announcementchange';

export type AnnouncementLang = 'ru' | 'en';

export interface AnnouncementCopy {
  /** Название региона для скринридера. */
  label: string;
  /** Короткая метка слева: «Новое» / «New». */
  badge: string;
  /** Полный текст от 768px. */
  desktop: string;
  /** Короткий текст до 768px. */
  mobile: string;
  /** Подпись CTA: по правилу UI — не больше двух слов. */
  cta: string;
  /** aria-label крестика. */
  close: string;
  href: string;
}

/**
 * Тексты анонса. Полная фраза — не длиннее восьми слов (CRO: бар читают
 * краем глаза), мобильная — три, CTA — одно. Ссылка ведёт на язык страницы:
 * с /en баннер не должен уводить в русскую витрину.
 */
export const ANNOUNCEMENT_COPY: Record<AnnouncementLang, AnnouncementCopy> = {
  ru: {
    label: 'Анонс',
    badge: 'Новое',
    desktop: 'Магазин AI-агентов — наймите цифрового сотрудника',
    mobile: 'AI-агенты в наличии',
    cta: 'Смотреть',
    close: 'Закрыть анонс',
    href: '/agents/',
  },
  en: {
    label: 'Announcement',
    badge: 'New',
    desktop: 'AI agent marketplace — hire a digital employee',
    mobile: 'AI agents available',
    cta: 'View',
    close: 'Dismiss announcement',
    href: '/en/agents/',
  },
};

/** Путь без query-хвоста и без повторных/хвостовых слэшей. */
export function normalizeAnnouncementPath(pathname: string): string {
  const trimmed = (pathname || '/').trim() || '/';
  const withLead = trimmed.charAt(0) === '/' ? trimmed : `/${trimmed}`;
  let end = withLead.length;
  while (end > 1 && withLead.charAt(end - 1) === '/') end -= 1;
  const path = withLead.slice(0, end);
  return path.length > 0 ? path : '/';
}

/** Язык анонса; null — на этой локали баннера нет (KA). */
export function announcementLang(pathname: string): AnnouncementLang | null {
  const path = normalizeAnnouncementPath(pathname);
  if (path === '/en' || path.startsWith('/en/')) return 'en';
  if (path === '/ka' || path.startsWith('/ka/')) return null;
  return 'ru';
}

/** Путь без префикса локали: /en/ai-agents/x → /ai-agents/x. */
function basePath(pathname: string): { lang: AnnouncementLang; base: string } | null {
  const lang = announcementLang(pathname);
  if (!lang) return null;
  const path = normalizeAnnouncementPath(pathname);
  if (lang === 'ru') return { lang, base: path };
  const base = path === '/en' ? '/' : path.slice(3) || '/';
  return { lang, base };
}

/**
 * Страница каталога — цель анонса: на ней сам баннер не показываем.
 * С 2026-11-09 каталог живёт на собственном маршруте /agents (RU) и
 * /en/agents (EN) вместо якоря #catalog на главной, поэтому проверяем
 * базовый путь без префикса локали.
 */
export function isMarketplacePath(pathname: string): boolean {
  const resolved = basePath(pathname);
  if (!resolved) return false;
  return resolved.base === '/agents' || resolved.base.startsWith('/agents/');
}

/**
 * Где баннер уместен: главная и раздел AI-агентов (включая кейсы под ним).
 * Проверка на страницы каталога /agents здесь же — это одна ветка, которую
 * нельзя забыть в разметке: компонент и инлайн-скрипт спрашивают именно эту
 * функцию.
 */
export function isAnnouncementPath(pathname: string): boolean {
  const resolved = basePath(pathname);
  if (!resolved) return false;
  const { base } = resolved;
  if (base === '/agents' || base.startsWith('/agents/')) return false;
  return base === '/' || base === '/ai-agents' || base.startsWith('/ai-agents/');
}

/**
 * Итоговое решение о показе. Чистая функция, чтобы её проверял тест:
 * закрытие в localStorage, визит в магазин в этой сессии и маршрут.
 */
export function announcementShouldShow(
  pathname: string,
  dismissed: boolean,
  marketplaceSeen: boolean,
): boolean {
  if (dismissed || marketplaceSeen) return false;
  return isAnnouncementPath(pathname);
}

function storageOf(kind: 'local' | 'session'): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    // Приватный режим или запрет cookies: баннер просто не запомнится.
    return null;
  }
}

function readFlag(key: string, kind: 'local' | 'session'): boolean {
  try {
    return storageOf(kind)?.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, kind: 'local' | 'session', value: boolean): void {
  try {
    const storage = storageOf(kind);
    if (!storage) return;
    if (value) storage.setItem(key, '1');
    else storage.removeItem(key);
  } catch {
    // Нет доступа к хранилищу — продолжаем без запоминания.
  }
}

/** Открыт ли баннер сейчас (атрибут выставляет init-скрипт или reconcile). */
export function announcementIsOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute(ANNOUNCEMENT_ATTR) === ANNOUNCEMENT_OPEN;
}

/**
 * Сверить атрибут с текущим маршрутом и хранилищами.
 *
 * Вызывается на монтировании и на мягкой навигации: init-скрипт работает
 * только при полной загрузке документа, а App Router меняет pathname без
 * перезагрузки. Возвращает решение — им пользуются тесты и компонент.
 */
export function reconcileAnnouncement(pathname: string): boolean {
  if (typeof document === 'undefined') return false;

  if (isMarketplacePath(pathname)) writeFlag(MARKETPLACE_SEEN_KEY, 'session', true);

  const show = announcementShouldShow(
    pathname,
    readFlag(ANNOUNCEMENT_STORAGE_KEY, 'local'),
    readFlag(MARKETPLACE_SEEN_KEY, 'session'),
  );

  const root = document.documentElement;
  if (show) root.setAttribute(ANNOUNCEMENT_ATTR, ANNOUNCEMENT_OPEN);
  else root.removeAttribute(ANNOUNCEMENT_ATTR);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ANNOUNCEMENT_EVENT));
  }
  return show;
}

/** Закрытие крестиком: запоминаем навсегда и убираем бар с экрана. */
export function dismissAnnouncement(): void {
  if (typeof document === 'undefined') return;
  writeFlag(ANNOUNCEMENT_STORAGE_KEY, 'local', true);
  document.documentElement.removeAttribute(ANNOUNCEMENT_ATTR);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ANNOUNCEMENT_EVENT));
  }
}

/**
 * Скрипт для <head>: показывает бар до первой отрисовки, поэтому контент и
 * sticky-шапка сразу стоят на месте, а закрытый анонс не мигает.
 *
 * Дублирует announcementShouldShow нарочно: инлайновый скрипт не может
 * импортировать TS-модуль. Правила те же: закрытие (localStorage), визит в
 * каталог (sessionStorage), только главная и /ai-agents, RU/EN.
 */
export const ANNOUNCEMENT_INIT_SCRIPT = `(function(){try{
var k='${ANNOUNCEMENT_STORAGE_KEY}',s='${MARKETPLACE_SEEN_KEY}',a='${ANNOUNCEMENT_ATTR}',o='${ANNOUNCEMENT_OPEN}';
var d=false;try{d=localStorage.getItem(k)==='1'}catch(e){}
if(d)return;
var p=location.pathname;while(p.length>1&&p.charAt(p.length-1)==='/')p=p.slice(0,-1);
var en=(p==='/en'||p.indexOf('/en/')===0),base=p;
if(en)base=(p==='/en'?'/':p.slice(3));
if(base==='/agents'||base.indexOf('/agents/')===0){try{sessionStorage.setItem(s,'1')}catch(e){}return;}
var seen=false;try{seen=sessionStorage.getItem(s)==='1'}catch(e){}
if(seen)return;
if(base==='/'||base==='/ai-agents'||base.indexOf('/ai-agents/')===0){document.documentElement.setAttribute(a,o);}
}catch(e){}})();`;
