/**
 * Язык интерфейса внутренних кабинетов: /dashboard и /admin.
 *
 * На сайте локали разведены по URL (`lib/locale.ts`, /en/ai-agents, /ka/*):
 * язык знает роутер, и каждая копия страницы — отдельная статическая страница.
 * Для кабинетов это не годится: /dashboard и /admin — авторизованные SPA-экраны
 * с одним адресом, дублировать их под /en/dashboard бессмысленно (страница
 * закрыта AuthGate, метаданные у неё noindex, а статический экспорт плодил бы
 * копии одного и того же клиентского состояния).
 *
 * Поэтому язык дашборда — состояние клиента: контекст
 * (components/i18n/language-provider.tsx), словари
 * (lib/dashboard-i18n.ts для кабинета клиента, lib/admin-i18n.ts для админки)
 * и localStorage, чтобы выбор переживал перезагрузку.
 *
 * Тип языка переиспользуется из locale.ts: набор языков у сайта и кабинетов
 * один и тот же (`ru`/`en`), и разъезжаться им незачем.
 */

import type { AgentsLang } from './locale';

/** Язык интерфейса кабинета: ровно те же два языка, что и у агентского лендинга. */
export type Language = AgentsLang;

/** Ключ localStorage. Отдельный от `mono-theme`, чтобы тема и язык не мешали друг другу. */
export const LANGUAGE_STORAGE_KEY = 'mono-dashboard-lang';

/** Язык по умолчанию: русский канонический, как и на сайте. */
export const DEFAULT_LANGUAGE: Language = 'ru';

/** Приводит произвольное значение из localStorage к известному языку. */
export function normalizeLanguage(value: unknown): Language {
  return value === 'en' ? 'en' : DEFAULT_LANGUAGE;
}

/** Сохранённый язык. Только в браузере; на сервере/при экспорте — русский. */
export function readStoredLanguage(): Language {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    // Приватный режим или заблокированное хранилище: язык просто не запомнится.
    return DEFAULT_LANGUAGE;
  }
}

export function storeLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    /* см. readStoredLanguage */
  }
}

/**
 * Тег локали для Intl (даты, числа, проценты).
 *
 * Нужен, чтобы «1 234,5» в русской версии и «1,234.5» в английской
 * получались из одного вызова, а не из ручной замены запятой на точку.
 */
export function localeTag(lang: Language): string {
  return lang === 'en' ? 'en-US' : 'ru-RU';
}

/**
 * Синхронизирует атрибут `lang` у <html>.
 *
 * HtmlLangSync ставит язык по pathname сайта; в кабинете путь всегда `/dashboard`
 * или `/admin`, поэтому здесь язык берётся из выбора пользователя.
 */
export function applyDocumentLanguage(lang: Language): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
}
