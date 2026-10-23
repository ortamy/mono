'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { langFromPathname, switchLocalePath, type Lang } from '@/lib/locale';
import { cn } from '@/lib/utils';

/**
 * Компактный переключатель RU / EN / KA.
 *
 * Живёт в двух шапках: UnifiedHeader (большинство страниц) и AgentsHeader
 * (/agents, /en/agents, /ka/agents) — поэтому вынесен в отдельный компонент,
 * а не продублирован. Тон задаёт оформление: `light`/`dark` для монохромной
 * шапки, `design` — для шапки на CSS-переменных `--d-*`.
 *
 * Ссылки строит switchLocalePath: он знает, какие страницы реально существуют
 * в локали, и не ведёт на 404 (например, с /product на KA уводит на /ka/).
 */

const LANGS: Array<{ code: Lang; label: string }> = [
  { code: 'ru', label: 'RU' },
  { code: 'en', label: 'EN' },
  { code: 'ka', label: 'KA' },
];

interface LocaleSwitchProps {
  tone?: 'light' | 'dark' | 'design';
  size?: 'sm' | 'md';
  /** Подпись группы для скринридера — на языке текущей страницы. */
  label?: string;
  className?: string;
  /** Закрыть мобильное меню после перехода. */
  onNavigate?: () => void;
}

const TONE_STYLES = {
  light: {
    group: 'border-agentos-line',
    active: 'bg-agentos-ink text-white',
    idle: 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
  },
  dark: {
    group: 'border-white/15',
    active: 'bg-[#fafafa] text-[#0a0a0a]',
    idle: 'text-[#a1a1aa] hover:bg-white/10 hover:text-[#fafafa]',
  },
  design: {
    group: 'border-[var(--d-line)]',
    active: 'bg-[var(--d-inv-bg)] text-[var(--d-inv-ink)]',
    idle: 'text-[var(--d-muted)] hover:bg-[var(--d-soft)] hover:text-[var(--d-ink)]',
  },
} as const;

export default function LocaleSwitch({
  tone = 'light',
  size = 'md',
  label = 'Язык сайта',
  className,
  onNavigate,
}: LocaleSwitchProps) {
  const pathname = usePathname() ?? '/';
  const current = langFromPathname(pathname);
  const styles = TONE_STYLES[tone];

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'items-center gap-0.5 rounded-control border p-0.5',
        styles.group,
        className,
      )}
    >
      {LANGS.map(({ code, label: codeLabel }) => {
        const active = code === current;

        return (
          <Link
            key={code}
            href={switchLocalePath(pathname, code)}
            hrefLang={code}
            lang={code}
            onClick={onNavigate}
            aria-current={active ? 'true' : undefined}
            className={cn(
              'inline-flex items-center justify-center rounded-[4px] font-medium transition-colors duration-200',
              size === 'sm' ? 'h-6 min-w-[26px] px-1 text-[10px]' : 'h-7 min-w-[30px] px-1.5 text-[11px]',
              active ? styles.active : styles.idle,
            )}
          >
            {codeLabel}
          </Link>
        );
      })}
    </div>
  );
}
