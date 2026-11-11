/**
 * Мобильное меню шапки — компактный список тех же четырёх пунктов, что и бар.
 *
 * До 2026-11-10 это был полноэкранный мега-меню с четырьмя колонками по размеру
 * бизнеса, полосой отраслей и промо-панелью. Колонки повторяли деление
 * «малый / средний / крупный», которого больше нет в позиционировании сайта, а
 * на телефоне занимали три экрана. Теперь меню — один короткий список:
 *
 *  - Каталог агентов → /agents
 *  - Agent OS → /pricing
 *  - Решения (отрасли) → /for-dental · /for-hotels · /for-legal · /industries
 *  - Компания → /about · /cases · /blog · /partners · /contact
 *
 * Данные берутся из `barNav` (lib/header-nav.ts), поэтому десктопный бар и
 * мобильное меню не могут разъехаться. Меню по-прежнему в SSR-разметке: оно
 * скрыто CSS (`aria-hidden`, `opacity-0`), а не размонтировано, и поисковик
 * видит те же ссылки, что и пользователь.
 *
 * Сохранены все механики, которые уже стоили багов: focus trap, Escape,
 * блокировка скролла и скрытие плавающего виджета (у него z-index выше меню),
 * профиль с «Выйти» и админ-ссылкой, переход на язык того же меню.
 */
'use client';

import { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Boxes, Crown, LayoutDashboard, LogOut, Mail, Send, Settings, ShieldCheck, X } from 'lucide-react';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import type { HeaderUser } from '@/lib/accounts/header-user';
import { cn } from '@/lib/utils';
import { normalizePath } from '@/lib/sections';
import { langFromPathname } from '@/lib/locale';
import {
  EMAIL,
  TELEGRAM,
  barNav,
  type HeaderCopy,
  type HeaderLink,
} from '@/lib/header-nav';

interface SiteMenuProps {
  open: boolean;
  onClose: () => void;
  copy: HeaderCopy;
  pathname: string;
  section: string | null;
  /** Профиль с сервера; null — гость, показываем кнопки входа/CTA. */
  user: HeaderUser | null;
  onSignOut: () => void | Promise<void>;
  signingOut: boolean;
}

const ghostButton =
  'inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-[var(--hdr-line)] px-4 text-small font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

const accountItem =
  'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-ui font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-inset';

/** Бейдж роли: одинаковый в профиле и в мобильном меню. */
function AdminBadge({ label }: { label: string }) {
  return (
    <span className="mt-1 inline-flex items-center gap-1 text-meta font-medium text-[var(--hdr-admin)]">
      <Crown size={11} strokeWidth={2} aria-hidden="true" />
      {label}
    </span>
  );
}

/** Кнопка «Выйти»: отдельно, чтобы не дублировать обработку disabled. */
function SignOutButton({
  label,
  onClick,
  signingOut,
  className,
}: {
  label: string;
  onClick: () => void;
  signingOut: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={signingOut}
      className={cn(
        'flex h-10 w-full items-center justify-center gap-2 rounded-control border border-[var(--hdr-line)] px-4 text-small font-medium text-[var(--hdr-danger)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-soft)] disabled:pointer-events-none disabled:opacity-60',
        className,
      )}
    >
      <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
      {label}
    </button>
  );
}

/** Профиль в меню: на телефоне это единственное место с аккаунтом. */
function AccountBlock({
  user,
  copy,
  isAdmin,
  onClose,
  onSignOut,
  signingOut,
}: {
  user: HeaderUser;
  copy: HeaderCopy;
  isAdmin: boolean;
  onClose: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  return (
    <div
      data-account-block="mobile"
      className="mb-6 rounded-agentos border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-4"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--hdr-soft)] text-ui font-semibold text-[var(--hdr-ink)] ring-1 ring-[var(--hdr-line)]',
            isAdmin && 'ring-1 ring-[var(--hdr-admin)] ring-offset-2 ring-offset-[var(--hdr-soft)]',
          )}
        >
          {user.initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-body font-semibold leading-tight text-[var(--hdr-ink)]">
            {user.name}
          </p>
          {user.email ? (
            <p className="mt-0.5 truncate text-caption leading-tight text-[var(--hdr-muted)]">
              {user.email}
            </p>
          ) : null}
          {isAdmin && <AdminBadge label={copy.adminRole} />}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-1">
        {isAdmin && (
          <Link
            href="/admin"
            onClick={onClose}
            className={cn(accountItem, 'bg-[var(--hdr-admin-soft)]')}
          >
            <ShieldCheck
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="flex-none text-[var(--hdr-admin)]"
            />
            {copy.adminPanel}
          </Link>
        )}
        <Link href="/dashboard" onClick={onClose} className={accountItem}>
          <LayoutDashboard
            size={15}
            strokeWidth={1.5}
            aria-hidden="true"
            className="flex-none text-[var(--hdr-muted)]"
          />
          {copy.dashboard}
        </Link>
        <Link href="/dashboard/agents" onClick={onClose} className={accountItem}>
          <Boxes
            size={15}
            strokeWidth={1.5}
            aria-hidden="true"
            className="flex-none text-[var(--hdr-muted)]"
          />
          {copy.myAgents}
        </Link>
        <Link href="/dashboard/settings" onClick={onClose} className={accountItem}>
          <Settings
            size={15}
            strokeWidth={1.5}
            aria-hidden="true"
            className="flex-none text-[var(--hdr-muted)]"
          />
          {copy.settings}
        </Link>
      </div>

      <SignOutButton
        label={copy.signOut}
        onClick={onSignOut}
        signingOut={signingOut}
        className="mt-4"
      />
    </div>
  );
}

/** Пункт списка: одна строка меню, без колонок и бейджей. */
const navItem =
  'flex h-11 items-center rounded-control px-3 text-ui font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-inset';

function isCurrent(pathname: string, href: string): boolean {
  const path = normalizePath(href.split(/[?#]/)[0] || '/');
  return pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));
}

function NavGroupLinks({
  links,
  pathname,
  onClose,
}: {
  links: HeaderLink[];
  pathname: string;
  onClose: () => void;
}) {
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5">
      {links.map((link) => {
        const active = isCurrent(pathname, link.href);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              onClick={onClose}
              aria-current={active ? 'page' : undefined}
              className={cn(
                navItem,
                active
                  ? 'bg-[var(--hdr-soft)] text-[var(--hdr-ink)]'
                  : 'text-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
              )}
            >
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function SiteMenu({
  open,
  onClose,
  copy,
  pathname,
  section,
  user,
  onSignOut,
  signingOut,
}: SiteMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const current = normalizePath(pathname);
  const lang = langFromPathname(pathname);
  const items = barNav(lang);
  // Логотип в меню ведёт туда же, что и в шапке: на главную того же языка.
  const homeHref = lang === 'en' ? '/en/' : '/';
  const isAdmin = user?.isAdmin === true;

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

  const handleSignOut = () => {
    onClose();
    void onSignOut();
  };

  return (
    <div
      ref={panelRef}
      id="site-menu"
      role="dialog"
      aria-modal={open}
      aria-hidden={!open}
      aria-label={copy.menu}
      className={cn(
        'fixed inset-0 z-[70] flex flex-col bg-[var(--hdr-bg)] text-[var(--hdr-ink)] transition-opacity duration-200',
        open ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0',
      )}
    >
      <div className="shrink-0 border-b border-[var(--hdr-line)]">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href={homeHref}
            onClick={onClose}
            className="whitespace-nowrap text-lead font-semibold tracking-[-0.6px] text-[var(--hdr-ink)]"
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-[var(--hdr-line)] text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]"
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1100px] flex-col px-5 py-6 sm:px-8 sm:py-8">
          {user && (
            <AccountBlock
              user={user}
              copy={copy}
              isAdmin={isAdmin}
              onClose={onClose}
              onSignOut={handleSignOut}
              signingOut={signingOut}
            />
          )}

          {/* Четыре пункта, а не колонки: прямые ссылки сверху, разделы — с
              коротким заголовком. Ширина ограничена, чтобы на планшете список
              не растягивался на весь экран и читался одной колонкой. */}
          <nav aria-label={copy.mainMenu} className="w-full max-w-[560px]">
            <ul className="flex flex-col gap-0.5">
              {items.map((item) =>
                item.links ? (
                  <li key={item.id} className="pt-5 first:pt-0">
                    <p className="px-3 text-eyebrow uppercase text-[var(--hdr-muted)]">
                      {item.label}
                    </p>
                    <NavGroupLinks links={item.links} pathname={current} onClose={onClose} />
                  </li>
                ) : (
                  <li key={item.id}>
                    <Link
                      href={item.href ?? '/'}
                      onClick={onClose}
                      aria-current={isCurrent(current, item.href ?? '') ? 'page' : undefined}
                      className={cn(
                        navItem,
                        isCurrent(current, item.href ?? '')
                          ? 'bg-[var(--hdr-soft)] text-[var(--hdr-ink)]'
                          : 'text-[var(--hdr-ink)] hover:bg-[var(--hdr-soft)]',
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </nav>

          <div className="mt-auto flex flex-col gap-4 border-t border-[var(--hdr-line)] pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
            <div className="flex flex-wrap items-center gap-2">
              {!user && (
                // Для гостя единственный осмысленный адрес — форма входа:
                // «Кабинет» вёл на закрытый /dashboard, то есть сначала грузил
                // клиентский гейт и только потом редиректил сюда же.
                <Link href="/login" onClick={onClose} className={ghostButton}>
                  {copy.login}
                </Link>
              )}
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
    </div>
  );
}
