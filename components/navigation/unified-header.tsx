'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X, Send, Mail, Sun, Moon, Globe } from 'lucide-react';
import { NAV } from '@/lib/nav';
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const isDark = variant === 'dark';
  const isActive = (href: string, end?: boolean) =>
    end ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const headerLinks = anchorLinks?.length ? anchorLinks : NAV;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: MouseEvent) => {
      if (open && rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const themeLabel = theme === 'light' ? (lang === 'ru' ? 'Включить чёрную тему' : 'Switch to dark theme') : (lang === 'ru' ? 'Включить белую тему' : 'Switch to light theme');
  const themeIcon = theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />;

  const copy = lang === 'en' ? {
    openMenu: 'Open menu', closeMenu: 'Close menu', write: 'Message',
    telegram: 'Telegram', email: 'Email', switchLabel: 'RU',
  } : {
    openMenu: 'Открыть меню', closeMenu: 'Закрыть меню', write: 'Написать',
    telegram: 'Telegram', email: 'Email', switchLabel: 'EN',
  };


  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b',
        isDark ? 'border-white/10 bg-[#09090b] text-[#fafafa]' : 'border-agentos-line bg-agentos-card text-agentos-ink',
      )}
      ref={rootRef}
    >
      <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-5 sm:px-8">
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

        <nav className="hidden items-center gap-8 md:flex" aria-label="Основное меню">
          {headerLinks.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                'transition-colors',
                isDark
                  ? isActive(n.href, n.end)
                    ? 'font-medium text-[#fafafa]'
                    : 'text-[#a1a1aa] hover:text-[#fafafa]'
                  : isActive(n.href, n.end)
                    ? 'font-medium text-agentos-ink'
                    : 'text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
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
              className={cn(
                'inline-flex h-10 items-center justify-center rounded-control px-4 text-[14px] font-medium transition-colors',
                isDark ? 'bg-[#fafafa] text-[#0a0a0a] hover:bg-[#d4d4d8]' : 'bg-agentos-ink text-white hover:bg-agentos-graphite',
              )}
            >
              {requestLabel}
            </Link>
          ) : (
            <a
              href={requestHref}
              className={cn(
                'inline-flex h-10 items-center justify-center rounded-control px-4 text-[14px] font-medium transition-colors',
                isDark ? 'bg-[#fafafa] text-[#0a0a0a] hover:bg-[#d4d4d8]' : 'bg-agentos-ink text-white hover:bg-agentos-graphite',
              )}
            >
              {requestLabel}
            </a>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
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
          <a
            href={TELEGRAM}
            target="_blank"
            rel="noreferrer"
            className={cn(
              'inline-flex h-10 items-center justify-center rounded-control px-4 text-[14px] font-medium transition-colors',
              isDark ? 'bg-[#fafafa] text-[#0a0a0a] hover:bg-[#d4d4d8]' : 'bg-agentos-ink text-white hover:bg-agentos-graphite',
            )}
          >
            <Send size={14} strokeWidth={1.5} aria-hidden /> {copy.write}
          </a>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? copy.closeMenu : copy.openMenu}
            className={cn(
              'inline-flex h-10 w-10 items-center justify-center rounded-control transition-colors',
              isDark ? 'text-[#fafafa] hover:bg-white/10' : 'text-agentos-ink hover:bg-agentos-soft',
            )}
          >
            {open ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
          </button>
        </div>

        <AnimatePresence>
          {open && (
            <motion.div
              className={cn('overflow-hidden border-t md:hidden', isDark ? 'border-white/10 bg-[#09090b]' : 'border-agentos-line bg-agentos-card')}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              <div className="mx-auto flex max-w-[1160px] flex-col px-5 py-4 sm:px-8">
                <nav className="flex flex-col" aria-label="Меню разделов">
                  {headerLinks.map((n) => (
                    <Link
                      key={n.href}
                      href={n.href}
                      className={cn(
                        'border-b py-3 text-[15px]',
                        isDark
                          ? isActive(n.href, n.end)
                            ? 'border-[#fafafa] text-[#fafafa]'
                            : 'border-white/10 text-[#c9c9cd]'
                          : isActive(n.href, n.end)
                            ? 'border-agentos-ink text-agentos-ink'
                            : 'border-agentos-line text-agentos-ink',
                      )}
                      onClick={() => setOpen(false)}
                    >
                      {n.label}
                    </Link>
                  ))}
                </nav>
                <div className="mt-4 flex flex-col gap-3">
                  {requestHref.startsWith('/') ? (
                    <Link
                      href={requestHref}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'inline-flex h-11 items-center justify-center rounded-control px-4 text-[14px] font-medium',
                        isDark ? 'bg-[#fafafa] text-[#0a0a0a]' : 'bg-agentos-ink text-white',
                      )}
                    >
                      {requestLabel}
                    </Link>
                  ) : (
                    <a
                      href={requestHref}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'inline-flex h-11 items-center justify-center rounded-control px-4 text-[14px] font-medium',
                        isDark ? 'bg-[#fafafa] text-[#0a0a0a]' : 'bg-agentos-ink text-white',
                      )}
                    >
                      {requestLabel}
                    </a>
                  )}
                  <a
                    href={TELEGRAM}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      'inline-flex h-11 items-center justify-center rounded-control px-4 text-[14px] font-medium',
                      isDark ? 'bg-[#fafafa] text-[#0a0a0a]' : 'bg-agentos-ink text-white',
                    )}
                  >
                    <Send size={14} strokeWidth={1.5} aria-hidden /> {copy.write}
                  </a>
                  <a
                    href={`mailto:${EMAIL}`}
                    className={cn(
                      'inline-flex h-11 items-center justify-center rounded-control border px-4 text-[14px] font-medium',
                      isDark ? 'border-white/15 text-[#fafafa]' : 'border-agentos-line text-agentos-ink',
                    )}
                  >
                    <Mail size={14} strokeWidth={1.5} aria-hidden /> {copy.email}
                  </a>
                </div>
                <Link
                  href={lang === 'ru' ? '/en/agents/' : '/agents/'}
                  className={cn(
                    'mt-3 inline-flex items-center gap-2 border-b py-3 text-[15px]',
                    isDark ? 'border-white/10 text-[#fafafa]' : 'border-agentos-line text-agentos-ink',
                  )}
                >
                  <Globe size={15} strokeWidth={1.5} aria-hidden /> {copy.switchLabel}
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
