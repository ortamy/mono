'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Globe, Mail, Menu, Send, Sun, Moon, X } from 'lucide-react';
import { NAV } from '@/lib/nav';
import { langFromPathname } from '@/lib/locale';
import LocaleSwitch from '@/components/navigation/locale-switch';
import Logo from '@/components/logo';
import { cn } from '@/lib/utils';

interface UnifiedHeaderProps {
  section?: string;
  anchorLinks?: { label: string; href: string; end?: boolean }[];
  requestHref?: string;
  requestLabel?: string;
  themeToggle?: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  lang?: 'ru' | 'en';
  /**
   * Оформление шапки. 'light' — светлая (главная, /audit, /brand в новой
   * теме), 'dark' — тёмная (legacy-страницы /web, /about, /contact, /mono,
   * /privacy, у которых фон задан в globals.css).
   */
  variant?: 'light' | 'dark';
}

const TELEGRAM = 'https://t.me/ortamy';
const EMAIL = 'hamaschiah@proton.me';

/**
 * Шапка сайта: логотип, кнопка-действие и бургер.
 *
 * Все пункты меню живут в полноэкранной панели, а не в строке: на главной и
 * лендингах 12 ссылок перетягивали внимание с контента и не помещались на
 * средних экранах. Бургер открывает меню одинаково на всех страницах, а
 * anchorLinks (например, у /audit) подменяют общий список NAV.
 */
export default function UnifiedHeader({
  section,
  anchorLinks,
  requestHref = '#contact',
  requestLabel = 'Обсудить проект',
  themeToggle = false,
  theme,
  onToggleTheme,
  lang = 'ru',
  variant = 'light',
}: UnifiedHeaderProps) {
  const pathname = usePathname();
  const currentLang = langFromPathname(pathname);
  // Проп lang остаётся для страниц, которые явно задают копию интерфейса;
  // фактический язык берём из URL, иначе на /en/* шапка «залипала» бы на ru.
  const uiLang = lang === 'en' || currentLang === 'en' ? 'en' : 'ru';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const didMount = useRef(false);

  const isDark = variant === 'dark';
  const isActive = (href: string, end?: boolean) =>
    end ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const headerLinks = anchorLinks?.length ? anchorLinks : NAV;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Блокируем прокрутку фона, пока открыто полноэкранное меню.
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  // Фокус: в меню — на крестик, после закрытия — обратно на бургер.
  // На первом рендере не трогаем фокус, иначе страница «прыгает» при загрузке.
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    if (open) closeRef.current?.focus();
    else burgerRef.current?.focus();
  }, [open]);

  const themeLabel =
    theme === 'light'
      ? uiLang === 'ru'
        ? 'Включить чёрную тему'
        : 'Switch to dark theme'
      : uiLang === 'ru'
        ? 'Включить белую тему'
        : 'Switch to light theme';
  const themeIcon = theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />;

  const copy =
    uiLang === 'en'
      ? {
          menu: 'Menu',
          close: 'Close menu',
          write: 'Message',
          telegram: 'Telegram',
          email: 'Email',
          lang: 'Site language',
        }
      : {
          menu: 'Меню',
          close: 'Закрыть меню',
          write: 'Написать',
          telegram: 'Telegram',
          email: 'Email',
          lang: 'Язык сайта',
        };

  const ctaClassName = cn(
    'inline-flex h-10 items-center justify-center rounded-control px-4 text-[14px] font-medium transition-colors',
    isDark ? 'bg-[#fafafa] text-[#0a0a0a] hover:bg-[#d4d4d8]' : 'bg-agentos-ink text-white hover:bg-agentos-graphite',
  );

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b',
        isDark ? 'border-white/10 bg-[#09090b] text-[#fafafa]' : 'border-agentos-line bg-agentos-card text-agentos-ink',
      )}
      ref={rootRef}
    >
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className={cn(
            'whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px]',
            isDark ? 'text-[#fafafa]' : 'text-agentos-ink',
          )}
          aria-label={section ? `mono. / ${section} — на главную` : 'mono. — главная'}
        >
          <Logo section={section} mutedClassName={isDark ? 'text-[#77777e]' : 'text-agentos-faint'} />
        </Link>

        <div className="flex items-center gap-2">
          {themeToggle && theme && onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className={cn(
                'inline-flex h-10 w-10 items-center justify-center rounded-control transition-colors',
                isDark ? 'text-[#fafafa] hover:bg-white/10' : 'text-agentos-ink hover:bg-agentos-soft',
              )}
              aria-label={themeLabel}
              title={themeLabel}
            >
              {themeIcon}
            </button>
          )}

          {requestHref.startsWith('/') ? (
            <Link
              href={requestHref}
              className={cn(ctaClassName, 'hidden min-[360px]:inline-flex')}
            >
              {requestLabel}
            </Link>
          ) : (
            <a href={requestHref} className={cn(ctaClassName, 'hidden min-[360px]:inline-flex')}>
              {requestLabel}
            </a>
          )}

          <LocaleSwitch
            tone={isDark ? 'dark' : 'light'}
            label={copy.lang}
            className="mr-1 hidden sm:inline-flex"
          />

          <button
            ref={burgerRef}
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={copy.menu}
            className={cn(
              'inline-flex h-10 w-10 items-center justify-center rounded-control border transition-colors',
              isDark
                ? 'border-white/15 text-[#fafafa] hover:bg-white/10'
                : 'border-agentos-line text-agentos-ink hover:bg-agentos-soft',
            )}
          >
            <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="site-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Меню сайта"
            className={cn(
              'fixed inset-0 z-[60] flex flex-col',
              isDark ? 'bg-[#09090b] text-[#fafafa]' : 'bg-agentos-bg text-agentos-ink',
            )}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <div className={cn('shrink-0 border-b', isDark ? 'border-white/10' : 'border-agentos-line')}>
              <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
                <Link
                  href="/"
                  onClick={() => setOpen(false)}
                  className={cn('whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px]')}
                  aria-label="mono. — на главную"
                >
                  <Logo section={section} mutedClassName={isDark ? 'text-[#77777e]' : 'text-agentos-faint'} />
                </Link>

                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={copy.close}
                  className={cn(
                    'inline-flex h-10 w-10 items-center justify-center rounded-control border transition-colors',
                    isDark
                      ? 'border-white/15 text-[#fafafa] hover:bg-white/10'
                      : 'border-agentos-line text-agentos-ink hover:bg-agentos-soft',
                  )}
                >
                  <X size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="mx-auto flex min-h-full max-w-[1100px] flex-col px-5 py-8 sm:px-8 sm:py-12">
                <nav aria-label="Основное меню" className="w-full">
                  <ul className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
                    {headerLinks.map((n, index) => {
                      const active = isActive(n.href, n.end);
                      return (
                        <li key={n.href} className="h-full">
                          <Link
                            href={n.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              'group flex h-full items-center justify-between gap-4 rounded-control border px-4 py-4 transition-colors sm:px-5',
                              isDark
                                ? active
                                  ? 'border-white/40 bg-white/5 text-[#fafafa]'
                                  : 'border-white/10 text-[#a1a1aa] hover:border-white/25 hover:bg-white/5 hover:text-[#fafafa]'
                                : active
                                  ? 'border-agentos-ink bg-agentos-soft text-agentos-ink'
                                  : 'border-agentos-line text-agentos-muted hover:border-agentos-ink/40 hover:bg-agentos-soft hover:text-agentos-ink',
                            )}
                          >
                            <span className="text-[18px] font-medium leading-tight tracking-[-0.5px] sm:text-[20px]">
                              {n.label}
                            </span>
                            <span className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                              {String(index + 1).padStart(2, '0')}
                              <ArrowUpRight
                                size={14}
                                strokeWidth={1.5}
                                className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </nav>

                <div className="mt-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    {requestHref.startsWith('/') ? (
                      <Link href={requestHref} onClick={() => setOpen(false)} className={ctaClassName}>
                        {requestLabel}
                      </Link>
                    ) : (
                      <a href={requestHref} onClick={() => setOpen(false)} className={ctaClassName}>
                        {requestLabel}
                      </a>
                    )}

                    <a
                      href={TELEGRAM}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(
                        'inline-flex h-10 items-center justify-center gap-2 rounded-control border px-4 text-[14px] font-medium transition-colors',
                        isDark
                          ? 'border-white/15 text-[#fafafa] hover:bg-white/10'
                          : 'border-agentos-line text-agentos-ink hover:bg-agentos-soft',
                      )}
                    >
                      <Send size={14} strokeWidth={1.5} aria-hidden="true" />
                      {copy.write}
                    </a>

                    <a
                      href={`mailto:${EMAIL}`}
                      className={cn(
                        'inline-flex h-10 items-center justify-center gap-2 rounded-control border px-4 text-[14px] font-medium transition-colors',
                        isDark
                          ? 'border-white/15 text-[#fafafa] hover:bg-white/10'
                          : 'border-agentos-line text-agentos-ink hover:bg-agentos-soft',
                      )}
                    >
                      <Mail size={14} strokeWidth={1.5} aria-hidden="true" />
                      {copy.email}
                    </a>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Globe
                        size={15}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className={isDark ? 'text-[#a1a1aa]' : 'text-agentos-muted'}
                      />
                      <LocaleSwitch
                        tone={isDark ? 'dark' : 'light'}
                        label={copy.lang}
                        className="inline-flex"
                        onNavigate={() => setOpen(false)}
                      />
                    </div>

                    {themeToggle && theme && onToggleTheme && (
                      <button
                        type="button"
                        onClick={onToggleTheme}
                        className={cn(
                          'inline-flex h-9 w-9 items-center justify-center rounded-control border transition-colors',
                          isDark
                            ? 'border-white/15 text-[#fafafa] hover:bg-white/10'
                            : 'border-agentos-line text-agentos-ink hover:bg-agentos-soft',
                        )}
                        aria-label={themeLabel}
                        title={themeLabel}
                      >
                        {themeIcon}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
