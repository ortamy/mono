'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { langFromPathname, switchLocalePath, type Lang } from '@/lib/locale';
import { cn } from '@/lib/utils';

/**
 * Компактный переключатель RU / EN / KA.
 *
 * Живёт в одной шапке (components/site-header.tsx) и в её меню, поэтому
 * вынесен в отдельный компонент, а не продублирован. Тон задаёт оформление:
 * `light`/`dark` для страниц со своим фоном, `design` — для темы портфолио
 * на CSS-переменных `--d-*`.
 *
 * Ссылки строит switchLocalePath: он знает, какие страницы реально существуют
 * в локали. Переведённая страница остаётся на месте, непереведённая уводит на
 * заглушку (/en/under-construction или /ka/under-construction), а не на 404
 * и не на чужую страницу вроде /en/ai-agents.
 */

const LANGS: Array<{ code: Lang; label: string }> = [
  { code: 'ru', label: 'RU' },
  { code: 'en', label: 'EN' },
  { code: 'ka', label: 'KA' },
];

interface LocaleSwitchProps {
  /**
   * Устаревший проп: раньше тона было три, потому что сайт жил в трёх
   * палитрах. Теперь цвета приходят из токенов и следуют теме, поэтому
   * значение игнорируется — оставлено, чтобы не править вызовы.
   */
  tone?: 'light' | 'dark' | 'design';
  size?: 'sm' | 'md';
  /** Подпись группы для скринридера — на языке текущей страницы. */
  label?: string;
  className?: string;
  /** Закрыть мобильное меню после перехода. */
  onNavigate?: () => void;
}

// Переключатель живёт только в публичном хроме (`SiteHeader` и его мега-меню),
// поэтому его палитра — постоянные токены шапки, а не тема страницы: на чёрном
// баре светлая тема иначе дала бы серую рамку и тёмный текст.
const TONE_STYLES = {
  group: 'border-[var(--hdr-line)]',
  active: 'bg-[var(--hdr-ink)] text-[var(--hdr-bg)]',
  idle: 'text-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
} as const;

export default function LocaleSwitch({
  size = 'md',
  label = 'Язык сайта',
  className,
  onNavigate,
}: LocaleSwitchProps) {
  const pathname = usePathname() ?? '/';
  const current = langFromPathname(pathname);
  const styles = TONE_STYLES;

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
              size === 'sm' ? 'h-6 min-w-[26px] px-1 text-[10px]' : 'h-8 min-w-[32px] px-2 text-[11px]',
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
