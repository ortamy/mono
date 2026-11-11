'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Boxes, ChevronDown, Crown, LayoutDashboard, LogOut, Settings, ShieldCheck } from 'lucide-react';

import type { HeaderUser } from '@/lib/accounts/header-user';
import type { HeaderCopy } from '@/lib/header-nav';
import { cn } from '@/lib/utils';

/**
 * Профиль авторизованного пользователя в шапке: аватар с инициалами и меню.
 *
 * Почему отдельный компонент, а не разметка внутри SiteHeader:
 *  - здесь вся логика поповера (клик мимо, Escape, стрелки, возврат фокуса),
 *    и её не хочется смешивать с расчётом CTA и локали;
 *  - меню профиля переиспользуется в мобильном меню (SiteMenu) в виде блока,
 *    поэтому строки-действия описаны здесь же — не разъедутся.
 *
 * Данные приходят из SSR (`headerUserFromCookies`): сервер уже знает имя, email
 * и роль, поэтому в первом HTML есть и аватар, и бейдж админа. Никакого
 * «сначала кнопки входа, потом профиль».
 */

interface HeaderUserMenuProps {
  user: HeaderUser;
  copy: HeaderCopy;
  /** Выход: чистит сессию, куку и перерисовывает шапку гостем. */
  onSignOut: () => void | Promise<void>;
  signingOut: boolean;
}

const ITEM =
  'flex w-full items-center gap-2.5 whitespace-nowrap rounded-[8px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-60';

export default function HeaderUserMenu({ user, copy, onSignOut, signingOut }: HeaderUserMenuProps) {
  const pathname = usePathname() ?? '/';
  /**
   * Открытие привязано к маршруту: при переходе по ссылке из меню pathname
   * меняется, и `open` сам становится false — без setState в эффекте, который
   * запрещён react-hooks. Тот же приём, что у полноэкранного меню.
   */
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  const open = openedPath === pathname;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus = false) => {
    setOpenedPath(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const toggle = useCallback(() => {
    setOpenedPath((current) => (current === pathname ? null : pathname));
  }, [pathname]);

  // Фокус уходит в первое действие меню: с клавиатуры не нужно догадываться,
  // что поповер вообще открылся.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Клик мимо и Escape закрывают меню. `pointerdown`, а не `click`: иначе меню
  // успевало бы закрыться после клика по ссылке внутри и потеряло бы переход.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  /** Стрелки/Home/End — перемещение по пунктам меню. */
  const onPanelKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!panelRef.current) return;
    const items = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    if (items.length === 0) return;

    const index = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;

    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;

    event.preventDefault();
    items[next]?.focus();
  }, []);

  const label = user.isAdmin
    ? `${copy.accountMenu}: ${user.name} — ${copy.adminRole}`
    : `${copy.accountMenu}: ${user.name}`;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="header-user-menu"
        aria-label={label}
        title={label}
        data-admin={user.isAdmin ? 'true' : undefined}
        className={cn(
          'relative inline-flex h-10 items-center gap-2 rounded-full border py-0.5 pl-0.5 pr-2 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]',
          user.isAdmin
            ? 'border-[var(--hdr-admin)] bg-[var(--hdr-admin-soft)] hover:bg-[var(--hdr-soft)]'
            : 'border-[var(--hdr-line)] bg-[var(--hdr-bg)] hover:bg-[var(--hdr-soft)]',
        )}
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[var(--hdr-soft)] text-[12px] font-semibold tracking-[0.02em] text-[var(--hdr-ink)] ring-1 ring-[var(--hdr-line)]"
        >
          {user.initials}
        </span>
        <span className="hidden max-w-[120px] truncate text-[13px] font-medium text-[var(--hdr-ink)] xl:inline">
          {user.name}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.5}
          aria-hidden="true"
          className={cn(
            'text-[var(--hdr-muted)] transition-transform',
            open && 'rotate-180',
          )}
        />
        {user.isAdmin && (
          <span
            aria-hidden="true"
            title={copy.adminRole}
            className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[var(--hdr-bg)] bg-[var(--hdr-admin)] text-[var(--hdr-bg)]"
          >
            <Crown size={8} strokeWidth={2.5} />
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          id="header-user-menu"
          role="menu"
          aria-label={copy.accountMenu}
          onKeyDown={onPanelKeyDown}
          className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[min(288px,calc(100vw-32px))] overflow-hidden rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-bg)] p-1.5 text-[var(--hdr-ink)] shadow-[0_16px_40px_rgba(10,10,10,0.16)]"
        >
          <div className="px-2.5 pb-2 pt-1.5">
            <p className="truncate text-[13px] font-semibold leading-tight text-[var(--hdr-ink)]">
              {user.name}
            </p>
            {/* У админской сессии почты нет: вторая строка продублировала бы
                логин, поэтому она не рендерится вовсе. */}
            {user.email ? (
              <p className="mt-0.5 truncate text-[12px] leading-tight text-[var(--hdr-muted)]">
                {user.email}
              </p>
            ) : null}
            {user.isAdmin && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hdr-admin)]">
                <Crown size={11} strokeWidth={2} aria-hidden="true" />
                {copy.adminRole}
              </p>
            )}
          </div>

          {user.isAdmin && (
            <Link
              href="/admin"
              role="menuitem"
              onClick={() => close()}
              className={cn(ITEM, 'bg-[var(--hdr-admin-soft)]')}
            >
              <ShieldCheck
                size={15}
                strokeWidth={1.5}
                aria-hidden="true"
                className="flex-none text-[var(--hdr-admin)]"
              />
              <span className="flex-1">{copy.adminPanel}</span>
            </Link>
          )}

          <span className="my-1 block h-px bg-[var(--hdr-line)]" aria-hidden="true" />

          <Link href="/dashboard" role="menuitem" onClick={() => close()} className={ITEM}>
            <LayoutDashboard
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="flex-none text-[var(--hdr-muted)]"
            />
            {copy.dashboard}
          </Link>
          {/* Купленные агенты: экран /dashboard/agents, а не вкладка — кабинет
              переключает вкладки без URL, а сюда нужна прямая ссылка. */}
          <Link href="/dashboard/agents" role="menuitem" onClick={() => close()} className={ITEM}>
            <Boxes
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="flex-none text-[var(--hdr-muted)]"
            />
            {copy.myAgents}
          </Link>
          <Link
            href="/dashboard/settings"
            role="menuitem"
            onClick={() => close()}
            className={ITEM}
          >
            <Settings
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="flex-none text-[var(--hdr-muted)]"
            />
            {copy.settings}
          </Link>

          <span className="my-1 block h-px bg-[var(--hdr-line)]" aria-hidden="true" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              void onSignOut();
            }}
            disabled={signingOut}
            className={cn(ITEM, 'text-[var(--hdr-danger)] hover:bg-[var(--hdr-soft)]')}
          >
            <LogOut
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="flex-none"
            />
            {copy.signOut}
          </button>
        </div>
      )}
    </div>
  );
}
