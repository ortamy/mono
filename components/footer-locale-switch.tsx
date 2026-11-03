'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { langFromPathname, switchLocalePath } from '@/lib/locale';
import { cn } from '@/lib/utils';

/**
 * Компактный переключатель RU / EN в нижней панели подвала.
 *
 * Отдельный компонент, а не переиспользование LocaleSwitch: в шапке три языка
 * (RU/EN/KA), а в подвале по заданию только RU/EN. Ссылки строит тот же
 * switchLocalePath, поэтому переключение остаётся на текущей странице, если у
 * неё есть перевод, и честно ведёт на заглушку, если перевода нет.
 *
 * `usePathname` в клиентском компоненте рендерится и на сервере: ссылки
 * попадают в SSR-HTML (это проверяется на живом /pricing/).
 */
const LANGS = [
  { code: 'ru', label: 'RU' },
  { code: 'en', label: 'EN' },
] as const;

export default function FooterLocaleSwitch({ label }: { label: string }) {
  const pathname = usePathname() ?? '/';
  const current = langFromPathname(pathname);

  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center gap-0.5 rounded-[4px] border border-agentos-line p-0.5"
    >
      {LANGS.map(({ code, label: text }) => {
        const active = current === code;

        return (
          <Link
            key={code}
            href={switchLocalePath(pathname, code)}
            hrefLang={code}
            lang={code}
            aria-current={active ? 'true' : undefined}
            className={cn(
              'inline-flex h-7 min-w-[32px] items-center justify-center rounded-[3px] px-1.5 text-[11px] font-medium transition-colors duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
              active
                ? 'bg-agentos-soft text-agentos-ink'
                : 'text-agentos-muted hover:text-agentos-ink',
            )}
          >
            {text}
          </Link>
        );
      })}
    </div>
  );
}
