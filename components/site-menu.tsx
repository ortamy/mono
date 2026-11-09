/**
 * Полноэкранное меню шапки — единственный паттерн меню на сайте.
 *
 * Раньше их было два: на главной и маркетинговых страницах — диалог с
 * блокировкой скролла и Escape, на /ai-agents и /design — аккордеон в потоке без
 * оверлея, без Escape и без переноса фокуса. Здесь собран лучший вариант и
 * добавлено то, чего не было ни там, ни там:
 *
 *  - focus trap: Tab не уходит на контент под оверлеем;
 *  - Escape и клик по пункту закрывают меню;
 *  - пока меню открыто, плавающий виджет чата скрыт: у него z-index
 *    2147483000 (public/widget.js), и он перекрывал пункты меню на главной;
 *  - авторизованный пользователь видит в меню свой профиль (имя, email,
 *    «Выйти», а админ — ссылку на /admin): на мобильном это единственное место,
 *    где живёт аккаунт, потому что CTA в шапке заменён аватаром.
 */
'use client';

import { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Boxes, Crown, LayoutDashboard, LogOut, Mail, Send, Settings, ShieldCheck, X } from 'lucide-react';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import type { HeaderUser } from '@/lib/accounts/header-user';
import { cn } from '@/lib/utils';
import { normalizePath } from '@/lib/sections';
import { langFromPathname } from '@/lib/locale';
import { EMAIL, TELEGRAM, industryLinks, type HeaderCopy, type HeaderCta, type HeaderLink, type NavGroup } from '@/lib/header-nav';

interface SiteMenuProps {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  copy: HeaderCopy;
  cta: HeaderCta;
  pathname: string;
  section: string | null;
  /** Профиль с сервера; null — гость, показываем кнопки входа/CTA. */
  user: HeaderUser | null;
  onSignOut: () => void | Promise<void>;
  signingOut: boolean;
}

const ghostButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--hdr-line)] px-4 text-[13px] font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

const promoButton =
  'mt-4 inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--hdr-accent-bg)] px-4 text-[13px] font-medium text-[var(--hdr-accent-ink)] transition-colors hover:bg-[var(--hdr-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-soft)]';

const accountItem =
  'flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[14px] font-medium text-[var(--hdr-ink)] transition-colors hover:bg-[var(--hdr-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-inset';

/** Бейдж роли: одинаковый в десктопной карточке и мобильном блоке. */
function AdminBadge({ label }: { label: string }) {
  return (
    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hdr-admin)]">
      <Crown size={11} strokeWidth={2} aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * Делит пункты колонки на блоки по `subgroup`.
 *
 * Колонок в сетке четыре, как в подвале. Сейчас в шапке подгрупп нет: блок
 * «Работы» снят 2026-11-01, а /audit, /design и /web остаются живыми страницами
 * без глобального меню. Механизм оставлен общим: если колонке снова понадобится
 * блок под разделителем, пятой колонки для этого не потребуется.
 */
function linkBlocks(links: HeaderLink[]): Array<{ title?: string; links: HeaderLink[] }> {
  const blocks: Array<{ title?: string; links: HeaderLink[] }> = [];
  for (const link of links) {
    const last = blocks[blocks.length - 1];
    if (last && last.title === link.subgroup) last.links.push(link);
    else blocks.push({ title: link.subgroup, links: [link] });
  }
  return blocks;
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
        'flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--hdr-line)] px-4 text-[13px] font-medium text-[var(--hdr-danger)] transition-colors hover:bg-[var(--hdr-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-soft)] disabled:pointer-events-none disabled:opacity-60',
        className,
      )}
    >
      <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Мобильный блок профиля. Стоит в начале меню, а не в подвале: на телефоне
 * это единственное место с аккаунтом (CTA в шапке заменён аватаром), и
 * «Выйти» не должен прятаться под двенадцатью ссылками.
 */
function MobileAccountBlock({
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
      className="mb-6 rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-4 lg:hidden"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--hdr-soft)] text-[14px] font-semibold text-[var(--hdr-ink)] ring-1 ring-[var(--hdr-line)]',
            isAdmin && 'ring-1 ring-[var(--hdr-admin)] ring-offset-2 ring-offset-[var(--hdr-soft)]',
          )}
        >
          {user.initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold leading-tight text-[var(--hdr-ink)]">
            {user.name}
          </p>
          <p className="mt-0.5 truncate text-[12px] leading-tight text-[var(--hdr-muted)]">
            {user.email}
          </p>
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

export default function SiteMenu({
  open,
  onClose,
  groups,
  copy,
  cta,
  pathname,
  section,
  user,
  onSignOut,
  signingOut,
}: SiteMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const current = normalizePath(pathname);
  // Логотип в меню ведёт туда же, что и в шапке: на главную того же языка.
  const lang = langFromPathname(pathname);
  const homeHref = lang === 'en' ? '/en/' : '/';
  // Отрасли — коммерческие лендинги (/for-*), а не демо: см. комментарий
  // у INDUSTRY_LINKS в lib/header-nav.ts.
  const industries = industryLinks(lang);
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
          {user && (
            <MobileAccountBlock
              user={user}
              copy={copy}
              isAdmin={isAdmin}
              onClose={onClose}
              onSignOut={handleSignOut}
              signingOut={signingOut}
            />
          )}

          <nav aria-label={copy.mainMenu} className="w-full">
            {/* Четыре колонки на lg. Зазор 8 px (было 12) и подпись 15 px на lg
                (с xl — снова 16 px) расширяют ячейку ссылки до ~218 px при
                экране 1024 px: самая длинная подпись «Кастомная архитектура»
                с бейджем «Бета» влезает в одну строку (по метрикам Inter
                запас ~4 px, а там, где системный моноширинный шире, — ~2 px). */}
            <div className="grid w-full gap-6 sm:grid-cols-2 sm:gap-8 lg:grid-cols-4 lg:gap-x-2">
              {groups.map((group) => (
                <div key={group.title}>
                  <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--hdr-muted)]">
                    {group.title}
                  </p>
                  {linkBlocks(group.links).map((block, index) => (
                    <div
                      key={block.title ?? `block-${index}`}
                      className={cn(index > 0 && 'mt-4 border-t border-[var(--hdr-line)] pt-3')}
                    >
                      {block.title ? (
                        <p
                          className={cn(
                            'text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--hdr-muted)]',
                            index === 0 && 'mt-2.5',
                          )}
                        >
                          {block.title}
                        </p>
                      ) : null}
                      <ul className={block.title ? 'mt-1' : 'mt-1.5'}>
                        {block.links.map((link) => {
                          const active = current === normalizePath(link.href);
                          return (
                            <li key={link.href}>
                              <Link
                                href={link.href}
                                onClick={onClose}
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                  // Подпись → бейдж 8 px (было 12): справа стоит
                                  // статус, и каждый пиксель идёт подписи.
                                  // Кегль на lg — 15 px (с xl — 16 px): при 16 px
                                  // «Кастомная архитектура» рядом с бейджем «Бета»
                                  // обрезалась в колонке на 1024 px, а 17 px не
                                  // сходились и в «Омниканальном ИИ».
                                  'group flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-[16px] leading-tight tracking-[-0.3px] transition-colors sm:px-3 sm:py-2.5 sm:text-[17px] lg:px-2 lg:text-[15px] xl:text-[16px]',
                                  link.featured &&
                                    'mb-1 border border-[var(--hdr-line)] bg-[var(--hdr-soft)] font-medium text-[var(--hdr-ink)]',
                                  active
                                    ? 'bg-[var(--hdr-soft)] font-medium text-[var(--hdr-ink)]'
                                    : 'text-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
                                )}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  {link.featured ? (
                                    <span
                                      className="flex h-5 w-5 flex-none items-center justify-center rounded-[4px] border border-[var(--hdr-line)] bg-[var(--hdr-bg)]"
                                      aria-hidden="true"
                                    >
                                      <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--hdr-ink)]" />
                                    </span>
                                  ) : null}
                                  <span className="truncate">{link.label}</span>
                                </span>
                                {/* Статус продукта — тихая плашка, а не действие:
                                    рамка, приглушённая поверхность и muted-текст
                                    из токенов `--hdr-*`, никаких цветов статуса
                                    (docs/ui/RULES.md §2). Стрелки в строке с
                                    бейджем нет: справа уже стоит статус, а на
                                    четырёх колонках (~218–237 px) подпись +
                                    «COMING SOON» + стрелка не влезают. */}
                                {link.badge ? (
                                  <span className="flex flex-none items-center">
                                    <span className="whitespace-nowrap rounded-[4px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] px-1.5 py-0.5 font-mono text-meta uppercase leading-3 tracking-[0.06em] text-[var(--hdr-muted)]">
                                      {link.badge}
                                    </span>
                                  </span>
                                ) : (
                                  <ArrowUpRight
                                    size={15}
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                    className="opacity-0 transition-opacity group-hover:opacity-100"
                                  />
                                )}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}

              {/* Отрасли — отдельная полоса под четырьмя колонками, а не пятая
                  колонка: сетка меню остаётся по размеру бизнеса, а у ниш есть
                  собственный вход. Ссылки ведут на коммерческие лендинги
                  (/for-dental и т.д.), демо — отдельной строкой: песочница и
                  оффер не должны путаться. */}
              <div className="rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-4 sm:col-span-2 lg:col-span-4">
                <p className="text-eyebrow uppercase text-[var(--hdr-muted)]">{copy.industries}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  {industries.map((link) => {
                    const active = current === normalizePath(link.href);
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={onClose}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-control px-1 py-1 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-soft)]',
                          active
                            ? 'font-medium text-[var(--hdr-ink)]'
                            : 'text-[var(--hdr-muted)] hover:text-[var(--hdr-ink)]',
                        )}
                      >
                        {link.label}
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Пятая ячейка сетки — после четырёх колонок: полоса на всю
                  ширину под ними. Вход в аккаунт или в диалог: для гостя —
                  промо с CTA, для авторизованного — карточка профиля, чтобы
                  «Попробовать бесплатно» не соседствовало с уже созданным
                  аккаунтом. Полосой, а не пятой колонкой: четыре колонки при
                  ширине 1100 px делят ~1036 px, и пятая сжала бы каждую до
                  ~160 px — подписи вроде «Интернет-магазины» обрезались бы. */}
              {user ? (
                <div
                  data-account-block="desktop"
                  className="hidden rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-5 lg:col-span-4 lg:flex lg:flex-row lg:items-center lg:gap-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--hdr-soft)] text-[14px] font-semibold text-[var(--hdr-ink)] ring-1 ring-[var(--hdr-line)]',
                        isAdmin && 'ring-1 ring-[var(--hdr-admin)] ring-offset-2 ring-offset-[var(--hdr-soft)]',
                      )}
                    >
                      {user.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold leading-tight text-[var(--hdr-ink)]">
                        {user.name}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] leading-tight text-[var(--hdr-muted)]">
                        {user.email}
                      </p>
                      {isAdmin && <AdminBadge label={copy.adminRole} />}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-1 lg:mt-0 lg:flex-row lg:items-center">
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
                    onClick={handleSignOut}
                    signingOut={signingOut}
                    className="mt-4 lg:ml-auto lg:mt-0 lg:w-auto"
                  />
                </div>
              ) : (
                <div className="hidden rounded-[12px] border border-[var(--hdr-line)] bg-[var(--hdr-soft)] p-5 lg:col-span-4 lg:flex lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--hdr-ink)]">{copy.promoTitle}</p>
                    <p className="mt-1.5 text-[13px] leading-[1.55] text-[var(--hdr-muted)]">
                      {copy.promoText}
                    </p>
                  </div>
                  {cta.external ? (
                    <a
                      href={cta.href}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(promoButton, 'lg:mt-0')}
                      onClick={onClose}
                    >
                      {cta.label}
                    </a>
                  ) : (
                    <Link href={cta.href} onClick={onClose} className={cn(promoButton, 'lg:mt-0')}>
                      {cta.label}
                    </Link>
                  )}
                </div>
              )}
            </div>
          </nav>


          <div className="mt-auto flex flex-col gap-4 border-t border-[var(--hdr-line)] pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
            <div className="flex flex-wrap items-center gap-2">
              {!user && (
                <Link href="/dashboard" onClick={onClose} className={ghostButton}>
                  {copy.cabinet}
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
