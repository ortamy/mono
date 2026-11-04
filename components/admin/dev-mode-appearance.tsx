'use client';

import { useEffect, useRef } from 'react';
import { Moon, Sun, X } from 'lucide-react';

import { useLanguage } from '@/components/i18n/language-provider';
import { useTheme } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Микро-панель «Aa»: тема и язык в одном месте.
 *
 * Зачем отдельный компонент: до этого тема и `RU/EN` занимали в капсуле две
 * кнопки (48 px + два обработчика). Оформление — редкое действие, ему достаточно
 * одной иконки и маленькой панели над капсулой.
 *
 * Панель немодальная: без фокус-трапа, закрывается по Esc и клику вне, фокус
 * возвращает вызывающая кнопка (см. `dev-mode-pill.tsx`). Позиционируется
 * `fixed` по центру над капсулой — без измерения координат и без новых
 * зависимостей. Тема и язык пишутся в те же хуки, что шапка сайта, поэтому
 * переключение меняет весь интерфейс и запоминается.
 */

export interface DevModeAppearanceProps {
  onClose: () => void;
}

const ROW = 'flex items-center justify-between gap-3 px-3 py-2';
const CHOICE =
  'inline-flex h-7 items-center justify-center gap-1 rounded-control border px-2 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk';

export default function DevModeAppearance({ onClose }: DevModeAppearanceProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const [theme, setTheme] = useTheme();
  const { lang, setLang } = useLanguage();

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }

    function handlePointer(event: PointerEvent) {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.target instanceof Node && panel.contains(event.target)) return;
      onClose();
    }

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('pointerdown', handlePointer, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('pointerdown', handlePointer, true);
    };
  }, [onClose]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label={copy.appearance}
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 3.25rem)' }}
      className="fixed inset-x-0 z-40 mx-auto w-[224px] overflow-hidden rounded-agentos border border-agentos-islandLine bg-agentos-island text-agentos-islandInk shadow-[0_16px_40px_rgba(10,10,10,0.35)]"
    >
      <div className="flex items-center justify-between border-b border-agentos-islandLine px-3 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-agentos-islandMuted">
          {copy.appearance}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="flex h-6 w-6 items-center justify-center rounded-control text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk"
        >
          <X size={12} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="divide-y divide-agentos-islandLine">
        <div className={ROW}>
          <span className="text-[11.5px]">{copy.themeLabel}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={cn(
                CHOICE,
                theme === 'light'
                  ? 'border-agentos-islandInk bg-agentos-islandInk text-agentos-island'
                  : 'border-agentos-islandLine text-agentos-islandMuted hover:text-agentos-islandInk',
              )}
            >
              <Sun size={12} strokeWidth={1.8} aria-hidden="true" />
              {copy.themeLightShort}
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={cn(
                CHOICE,
                theme === 'dark'
                  ? 'border-agentos-islandInk bg-agentos-islandInk text-agentos-island'
                  : 'border-agentos-islandLine text-agentos-islandMuted hover:text-agentos-islandInk',
              )}
            >
              <Moon size={12} strokeWidth={1.8} aria-hidden="true" />
              {copy.themeDarkShort}
            </button>
          </div>
        </div>

        <div className={ROW}>
          <span className="text-[11.5px]">{copy.languageLabel}</span>
          <div className="flex items-center gap-1">
            {(['ru', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                aria-pressed={lang === code}
                className={cn(
                  CHOICE,
                  'w-9 uppercase',
                  lang === code
                    ? 'border-agentos-islandInk bg-agentos-islandInk text-agentos-island'
                    : 'border-agentos-islandLine text-agentos-islandMuted hover:text-agentos-islandInk',
                )}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
