import type { WidgetRouteLang } from './widget-route'

/**
 * Язык демо-страницы → язык глобального виджета.
 *
 * Виджет живёт в корневом layout (components/widget/global-widget.tsx) и берёт
 * язык из URL через resolveWidgetRoute. У демо-страниц с переключателем язык
 * живёт в клиентском стейте страницы, и URL о нём не узнаёт: маршрут остаётся
 * /demo/dental-house, а не /demo/dental-house/en. Поэтому страница кладёт
 * выбранный язык в этот стор, а загрузчик виджета читает его через
 * useSyncExternalStore и пересоздаёт скрипт с новым data-lang — тот же механизм,
 * которым уже пользуется мягкая навигация RU → KA на /ka.
 *
 * Почему стор, а не событие: страницу и виджет рендерят разные части дерева
 * (страница — page.tsx, виджет — layout). Событие, отправленное в эффекте
 * страницы, можно пропустить, если подписка виджета ещё не встала; стор же
 * хранит актуальное значение, и useSyncExternalStore читает его при подписке и
 * после неё. На сервере snapshot всегда null (getServerSnapshot), поэтому SSR
 * и гидратация не расходятся: до первого клиентского эффекта язык — маршрутный.
 *
 * Модуль изоморфный: сеттеры вызываются только из useEffect, то есть лишь в
 * браузере, а типизация доступна и серверным, и клиентским импортёрам.
 */

export type DemoLanguageState = {
  /** slug демо из /demo/<slug>: чужой виджет не должен переключаться. */
  slug: string
  lang: WidgetRouteLang
} | null

let current: DemoLanguageState = null
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

/** Текущий язык демо-страницы; null — берём язык маршрута. */
export function getDemoLanguage(): DemoLanguageState {
  return current
}

/**
 * Snapshot для SSR и первого клиентского рендера. Ничего не читает из стейта
 * страницы намеренно: так серверный HTML и гидратация совпадают.
 */
export function getDemoLanguageServerSnapshot(): DemoLanguageState {
  return null
}

/** Подписка для useSyncExternalStore. */
export function subscribeDemoLanguage(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Страница объявила язык — виджет перечитает его на ближайшем рендере. */
export function setDemoLanguage(slug: string, lang: WidgetRouteLang): void {
  if (current && current.slug === slug && current.lang === lang) return
  current = { slug, lang }
  emit()
}

/**
 * Страница размонтировалась: снимаем её выбор, чтобы при возврате на демо
 * виджет стартовал с языка маршрута, а не с прошлого выбора.
 */
export function clearDemoLanguage(slug: string): void {
  if (current?.slug !== slug) return
  current = null
  emit()
}
