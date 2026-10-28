/**
 * Полноэкранное меню шапки — единственный паттерн меню на сайте.
 *
 * Раньше их было два: на главной и маркетинговых страницах — диалог с
 * блокировкой скролла и Escape, на /agents и /design — аккордеон в потоке без
 * оверлея, без Escape и без переноса фокуса. Здесь собран лучший вариант и
 * добавлено то, чего не было ни там, ни там:
 *
 *  - focus trap: Tab не уходит на контент под оверлеем;
 *  - Escape и клик по пункту закрывают меню;
 *  - пока меню открыто, плавающий виджет чата скрыт: у него z-index
 *    2147483000 (public/widget.js), и он перекрывал пункты меню на главной.
 */
'use client';

import { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Mail, Send, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import { cn } from '@/lib/utils';
import { normalizePath } from '@/lib/sections';
import { langFromPathname } from '@/lib/locale';
import { EMAIL, TELEGRAM, type HeaderCopy, type HeaderCta, type NavGroup } from '@/lib/header-nav';

interface SiteMenuProps {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  copy: HeaderCopy;
  cta: HeaderCta;
  pathname: string;
  section: string | null;
}

const ghostButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--hdr-line)] px-4 text-[13px] font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

const promoButton =
  'mt-4 inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--hdr-accent-bg)] px-4 text-[13px] font-medium text-[var(--hdr-accent-ink)] transition-colors hover:bg-[var(--hdr-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-soft)]';

export default function SiteMenu({
  open,
  onClose,
  groups,
  copy,
  cta,
  pathname,
  section,
}: SiteMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const current = normalizePath(pathname);
  // Логотип в меню ведёт туда же, что и в шапке: на главную того же языка.
  const homeHref = langFromPathname(pathname) === 'en' ? '/en/' : '/';

  // Блокировка скролла + скрытие виджета на время открытого меню.
  useEffect(() => {
    if (!open) return;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const widget = document.querySelector<HTMLElement>('[data-mono-widget]');
    const widgetDisplay = widget ? widget.style.display : '';
    if (widget) widget.style.display = 'none';

    // Серверная кнопка-заглушка живёт в light DOM (components/widget/widget-launcher.tsx)
    // и до старта виджета не прячется вместе с хостом. Без этого она перекрыла
    // бы полноэкранное меню: у неё z-index 2147483000.
    const launcher = document.querySelector<HTMLElement>('[data-mono-launcher]');
    const launcherDisplay = launcher ? launcher.style.display : '';
    if (launcher) launcher.style.display = 'none';

    return () => {
      document.body.style.overflow = bodyOverflow;
      if (widget) widget.style.display = widgetDisplay;
      // Если виджет уже смонтировался, заглушку возвращать нельзя — иначе
      // в углу окажутся два лаунчера.
      if (launcher) {
        launcher.style.display = document.querySelector('[data-mono-widget]') ? 'none' : launcherDisplay;
      }
    };
  }, [open]);

  // Фокус уходит в меню и возвращается на бургер после закрытия.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Escape закрывает, Tab ходит по кругу внутри панели.
  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) return;
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onKeyDown]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          id="site-menu"
          role="dialog"
          aria-modal="true"
          aria-label={copy.menu}
          className="fixed inset-0 z-[70] flex flex-col bg-[var(--hdr-bg)] text-[var(--hdr-ink)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <div className="shrink-0 border-b border-[var(--hdr-line)]">
            <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
              <Link
                href={homeHref}
                onClick={onClose}
                className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-[var(--hdr-ink)]"
                aria-label={copy.logoAria}
              >
                <Logo
                  section={section ?? undefined}
                  mutedClassName="text-[var(--hdr-muted)]"
                  sectionClassName="hidden sm:inline"
                />
              </Link>

              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label={copy.closeMenu}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--hdr-line)] text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]"
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full max-w-[1100px] flex-col px-5 py-6 sm:px-8 sm:py-10">
              <nav aria-label={copy.mainMenu} className="w-full">
                <div className="grid w-full gap-6 sm:grid-cols-2 sm:gap-8 lg:grid-cols-[1fr_1fr_1fr_minmax(210px,270px)]">
                  {groups.map((group) => (
                    <div key={group.title}>
                      <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--hdr-muted)]">
                        {group.title}
                      </p>
                      <ul className="mt-1.5">
                        {group.links.map((link) => {
                          const active = current === normalizePath(link.href);
                          return (
                            <li key={link.href}>
                              <Link
                                href={link.href}
                                onClick={onClose}
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                  'group flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-[16px] leading-tight tracking-[-0.3px] transition-colors sm:px-3 sm:py-2.5 sm:text-[17px]',
                                  active
                                    ? 'bg-[var(--hdr-soft)] font-medium text-[var(--hdr-ink)]'
                                    : 'text-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
                                )}
                              >
                                <span>{link.label}</span>
                                <ArrowUpRight
                                  size={15}
                                  strokeWidth={1.5}
                                  aria-hidden="true"
                                  className="opacity-0 transition-opacity group-hover:opacity-100"
                                />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}

                  {/* На широком экране меню иначе остаётся наполовину пустым:
                      четвёртая колонка — короткий вход в диалог, не декор. */}
                  <div className="hidden rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-5 lg:flex lg:flex-col">
                    <p className="text-[13px] font-medium text-[var(--hdr-ink)]">{copy.promoTitle}</p>
                    <p className="mt-1.5 text-[13px] leading-[1.55] text-[var(--hdr-muted)]">
                      {copy.promoText}
                    </p>
                    {cta.external ? (
                      <a
                        href={cta.href}
                        target="_blank"
                        rel="noreferrer"
                        className={promoButton}
                        onClick={onClose}
                      >
                        {cta.label}
                      </a>
                    ) : (
                      <Link href={cta.href} onClick={onClose} className={promoButton}>
                        {cta.label}
                      </Link>
                    )}
                  </div>
                </div>
              </nav>

              <div className="mt-auto flex flex-col gap-4 border-t border-[var(--hdr-line)] pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href="/dashboard" onClick={onClose} className={ghostButton}>
                    {copy.cabinet}
                  </Link>
                  <a href={TELEGRAM} target="_blank" rel="noreferrer" className={ghostButton}>
                    <Send size={14} strokeWidth={1.5} aria-hidden="true" />
                    {copy.telegramShort}
                  </a>
                  <a href={`mailto:${EMAIL}`} className={ghostButton}>
                    <Mail size={14} strokeWidth={1.5} aria-hidden="true" />
                    {copy.emailShort}
                  </a>
                </div>

                <div className="flex items-center gap-3">
                  <LocaleSwitch label={copy.lang} className="inline-flex" onNavigate={onClose} />
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
