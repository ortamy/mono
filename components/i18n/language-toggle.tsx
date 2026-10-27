'use client';

/**
 * Переключатель языка интерфейса кабинетов: RU / EN.
 *
 * Оформление повторяет LocaleSwitch сайта (components/navigation/locale-switch.tsx),
 * но ссылок не строит: язык кабинета — не URL, а состояние контекста
 * (components/i18n/language-provider.tsx). Кнопки, а не <Link>: адрес остаётся тем же,
 * меняется только текст на экране.
 */

import { cn } from '@/lib/utils';
import { useLanguage } from './language-provider';

const LANGUAGES = [
  { code: 'ru', label: 'RU' },
  { code: 'en', label: 'EN' },
] as const;

interface LanguageToggleProps {
  /** Подпись группы для скринридера — на текущем языке интерфейса. */
  label: string;
  className?: string;
}

export function LanguageToggle({ label, className }: LanguageToggleProps) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-control border border-agentos-line bg-agentos-card p-0.5',
        className,
      )}
    >
      {LANGUAGES.map(({ code, label: codeLabel }) => {
        const active = lang === code;

        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            aria-pressed={active}
            lang={code}
            className={cn(
              'inline-flex h-6 min-w-[28px] items-center justify-center rounded-[4px] px-1.5 text-[11px] font-medium transition-colors duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
              active
                ? 'bg-agentos-ink text-white'
                : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
            )}
          >
            {codeLabel}
          </button>
        );
      })}
    </div>
  );
}
