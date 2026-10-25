/**
 * Переключатель темы.
 *
 * Читает и пишет `data-theme` на `<html>` (lib/theme.ts), поэтому одинаково
 * работает на любой странице и не требует провайдера. Подписка — через
 * useSyncExternalStore: на сервере и при гидратации отдаётся 'light' (это же
 * значение стоит в разметке), а после монтирования подхватывается фактическое.
 */
'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  applyTheme,
  normalizeTheme,
  THEME_ATTR,
  THEME_EVENT,
  themeFromDocument,
  type Theme,
} from '@/lib/theme';

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function getSnapshot(): Theme {
  return themeFromDocument();
}

function getServerSnapshot(): Theme {
  return 'light';
}

export function useTheme(): [Theme, (next?: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = useCallback((next?: Theme) => {
    const target = next ?? (themeFromDocument() === 'dark' ? 'light' : 'dark');
    applyTheme(normalizeTheme(target));
  }, []);

  return [theme, setTheme];
}

interface ThemeToggleProps {
  /** Подписи на языке страницы. */
  labelDark: string;
  labelLight: string;
  className?: string;
}

export default function ThemeToggle({ labelDark, labelLight, className }: ThemeToggleProps) {
  const [theme, setTheme] = useTheme();
  const nextLabel = theme === 'dark' ? labelLight : labelDark;

  return (
    <button
      type="button"
      onClick={() => setTheme()}
      aria-label={nextLabel}
      title={nextLabel}
      aria-pressed={theme === 'dark'}
      data-theme-current={theme}
      className={cn(
        'inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--hdr-line)] text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]',
        className,
      )}
    >
      {theme === 'dark' ? (
        <Sun size={16} strokeWidth={1.5} aria-hidden="true" />
      ) : (
        <Moon size={16} strokeWidth={1.5} aria-hidden="true" />
      )}
    </button>
  );
}

export { THEME_ATTR };
