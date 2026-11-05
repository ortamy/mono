/**
 * Тема сайта: одна на все страницы.
 *
 * Источник истины — атрибут `data-theme` на `<html>`. Так тему видят сразу все
 * слои: токены `--mono-*`, Tailwind-классы `bg-agentos-*`, legacy-переменные
 * `globals.css` и палитра портфолио `--d-*`. Раньше тема жила в state
 * DesignShell и действовала только на /design, /ai-agents и /stack.
 *
 * По умолчанию — светлая. Тёмную включает переключатель; выбор хранится в
 * localStorage. Инлайн-скрипт в app/layout.tsx применяет сохранённый выбор до
 * первой отрисовки, поэтому страница не мигает белым.
 */

export type Theme = 'light' | 'dark';

export const THEME_ATTR = 'data-theme';
export const THEME_STORAGE_KEY = 'mono-theme';
/** Ключ прежней темы портфолио: читаем его, чтобы выбор не потерялся. */
export const LEGACY_THEME_STORAGE_KEY = 'design-theme';
export const THEME_EVENT = 'mono:themechange';

export function normalizeTheme(value: string | null | undefined): Theme {
  return value === 'dark' ? 'dark' : 'light';
}

export function themeFromDocument(): Theme {
  if (typeof document === 'undefined') return 'light';
  return normalizeTheme(document.documentElement.getAttribute(THEME_ATTR));
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute(THEME_ATTR, theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* приватный режим — тема просто не запомнится */
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/**
 * Скрипт для <head>: выполняется до первой отрисовки, поэтому сохранённая
 * тёмная тема не даёт вспышки светлого фона.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}')||localStorage.getItem('${LEGACY_THEME_STORAGE_KEY}');if(t==='dark'||t==='light'){document.documentElement.setAttribute('${THEME_ATTR}',t);}}catch(e){}})();`;
