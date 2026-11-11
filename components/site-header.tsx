/**
 * Единственная шапка сайта.
 *
 * Заменяет пять разных реализаций (unified-header, agents-header,
 * design-header, шапки /ka и /robots) одной: одинаковые высота, контейнер,
 * кегль логотипа, размеры кнопок, меню и поведение на всех страницах.
 *
 * Визуальный контракт — Vercel Dark (Pure Black):
 *  - фон всегда #000, в обеих темах страницы (`--hdr-*` — постоянный хром);
 *  - ни стекла, ни градиентов, ни серых полос: только чёрный, белый и
 *    волосяная граница #262626;
 *  - в баре четыре пункта — Каталог агентов · Agent OS · Решения · Компания;
 *    «Решения» и «Компания» раскрываются компактными списками, огромных
 *    колонок по размеру бизнеса больше нет;
 *  - единственная акцентная кнопка — «Проверить сайт» → /ai-search, белая с
 *    чёрным текстом; на hover у неё появляется белое кольцо с чёрным отступом;
 *  - логотип и все иконки белые, вторичный текст — `--hdr-muted` (#a1a1aa).
 *    Роли muted/ink берутся из `--hdr-*`, а не из `agentos.*`: хром всегда
 *    чёрный, и `text-agentos-ink` в светлой теме сделал бы пункты меню
 *    невидимыми на чёрном фоне (docs/ui/RULES.md §3.7).
 *
 * Ключевые правила:
 *  - логотип всегда ведёт на «/» — главную студию (на /en/* — на /en/);
 *  - раздел («mono. / agents») берётся из lib/sections.ts по pathname, а не
 *    из пропсов страницы — иначе снова появится «/ web» на /developer;
 *  - одна кнопка-действие на весь сайт (lib/header-nav.ts → ctaFor); на
 *    мобильных она остаётся в шапке, но с короткой подписью (shortLabel):
 *    полная фраза до 768px переносится на две строки;
 *  - мобильное меню — полноэкранный диалог (components/site-menu.tsx) с теми
 *    же четырьмя пунктами; на десктопе бургер не нужен;
 *  - если пользователь авторизован, вместо CTA рисуется профиль с меню
 *    (components/header-user-menu.tsx), а состояние приходит с сервера через
 *    `user` (components/site-header-server.tsx). Поэтому в первом HTML уже
 *    есть либо аватар, либо кнопки входа — без «мигания».
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, LogIn, Menu } from 'lucide-react';
import HeaderUserMenu from '@/components/header-user-menu';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import SiteMenu from '@/components/site-menu';
import ThemeToggle from '@/components/theme-toggle';
import { currentSnapshot, sessionToken, signOut } from '@/lib/accounts/browser';
import { headerUserOf, type HeaderUser } from '@/lib/accounts/header-user';
import { normalizePath, sectionMeta } from '@/lib/sections';
import {
  barNav,
  ctaFor,
  headerCopy,
  type BarNavId,
  type BarNavItem,
  type HeaderCta,
  type HeaderLink,
} from '@/lib/header-nav';
import { langFromPathname } from '@/lib/locale';
import { cn } from '@/lib/utils';

export interface SiteHeaderProps {
  /**
   * Профиль из серверной сессии. Только у `SiteHeaderServer`; клиентская шапка
   * (docs, статический экспорт) рендерится с `null` и подхватывает сохранённую
   * сессию в `useEffect` ниже. Проп — объект из БД, а не флаг, чтобы шапка не
   * ходила в API за именем и ролью.
   */
  user?: HeaderUser | null;
}

/** Кнопки и ссылки шапки — один размер на все страницы. */
const control =
  'inline-flex h-10 items-center justify-center rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

/** Пункт бара: текстом, без рамок и «тегов». */
const barLink =
  'inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-control px-2.5 text-ui font-medium text-[var(--hdr-muted)] transition-colors hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

/** Строка выпадающего списка бара. */
const barMenuItem =
  'flex items-center justify-between gap-4 rounded-control px-3 py-2 text-ui font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-inset';

/**
 * Подпись CTA: до 768px — короткая, с md — полная.
 *
 * Обе подписи рендерятся всегда, а какую видно, решает media query. Поэтому
 * разметка на сервере и на клиенте одинаковая (нет рассинхрона гидратации),
 * а `display:none` убирает скрытую подпись ещё и из accessible name — скринридер
 * не прочитает «Начать Попробовать бесплатно» дважды.
 */
function CtaLabel({ cta }: { cta: HeaderCta }) {
  return (
    <>
      <span className="md:hidden">{cta.shortLabel}</span>
      <span className="hidden md:inline">{cta.label}</span>
    </>
  );
}

/** Путь ссылки без якоря/query — для aria-current в баре. */
function linkPath(href: string): string {
  return normalizePath(href.split(/[?#]/)[0] || '/');
}

/**
 * Лаконичный бар: четыре пункта, два из них раскрываются списком.
 *
 * Почему выпадашки на кнопках, а не всегда открытые ссылки: «Отрасли» и
 * «Компания» — разделы из пяти-шести страниц. Если вывалить их в бар, шапка
 * станет той самой строкой из десяти пунктов, от которой мы уходим. Клик по
 * кнопке открывает короткий список; Escape, клик мимо и переход по ссылке
 * закрывают его. Полное меню с колонками остаётся в бургере.
 */
function BarNav({
  items,
  pathname,
  label,
}: {
  items: BarNavItem[];
  pathname: string;
  label: string;
}) {
  const current = normalizePath(pathname);
  const [opened, setOpened] = useState<{ pathname: string; id: BarNavId } | null>(null);
  // Открытие привязано к маршруту: при переходе pathname меняется, и меню
  // само становится закрытым — без setState в эффекте.
  const openId = opened?.pathname === pathname ? opened.id : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Partial<Record<BarNavId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (!openId) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpened(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpened(null);
      triggerRefs.current[openId]?.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openId]);

  // Активен и сам раздел, и вложенная страница: «Каталог агентов» остаётся
  // подсвеченным на /agents/<slug>, «Решения» — на отраслевом лендинге.
  const isActive = (href: string) => {
    const path = linkPath(href);
    return current === path || (path !== '/' && current.startsWith(`${path}/`));
  };
  const isGroupActive = (links: HeaderLink[]) => links.some((link) => isActive(link.href));

  return (
    <nav ref={rootRef} aria-label={label} className="hidden items-center gap-0.5 lg:flex">
      {items.map((item) => {
        if (!item.links) {
          // Магазин теперь ведёт на собственную страницу каталога /agents, а не
          // на главную с якорем #catalog, поэтому активное состояние считается
          // по обычному совпадению маршрута — без особой ветки для «/».
          const active = isActive(item.href ?? '');
          return (
            <Link
              key={item.id}
              href={item.href ?? '/'}
              aria-current={active ? 'page' : undefined}
              className={cn(barLink, active && 'text-[var(--hdr-ink)]')}
            >
              {item.label}
            </Link>
          );
        }

        const active = isGroupActive(item.links);
        const open = openId === item.id;
        return (
          <div key={item.id} className="relative">
            <button
              ref={(node) => {
                triggerRefs.current[item.id] = node;
              }}
              type="button"
              aria-expanded={open}
              aria-controls={`header-bar-${item.id}`}
              onClick={() =>
                setOpened((state) =>
                  state?.pathname === pathname && state.id === item.id
                    ? null
                    : { pathname, id: item.id },
                )
              }
              className={cn(barLink, active && 'text-[var(--hdr-ink)]')}
            >
              {item.label}
              <ChevronDown
                size={14}
                strokeWidth={1.7}
                aria-hidden="true"
                className={cn(
                  'text-[var(--hdr-muted)] transition-transform duration-200',
                  open && 'rotate-180 text-[var(--hdr-ink)]',
                )}
              />
            </button>

            {open ? (
              <div
                id={`header-bar-${item.id}`}
                className="absolute left-0 top-full z-[60] mt-4 w-max min-w-[200px] overflow-hidden rounded-agentos border border-[var(--hdr-line)] bg-[var(--hdr-bg)] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
              >
                <ul className="flex flex-col gap-0.5">
                  {item.links.map((link) => {
                    const linkActive = isActive(link.href);
                    return (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          onClick={() => setOpened(null)}
                          aria-current={linkActive ? 'page' : undefined}
                          className={cn(
                            barMenuItem,
                            linkActive
                              ? 'bg-[var(--hdr-soft)] text-[var(--hdr-ink)]'
                              : 'text-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
                          )}
                        >
                          <span className="truncate">{link.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

export default function SiteHeader({ user: initialUser = null }: SiteHeaderProps) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  /**
   * Меню открыто только на том маршруте, где его открыли: при переходе
   * (в том числе кнопкой «назад») путь меняется, и `open` сам становится
   * false — без setState в эффекте, который запрещает react-hooks.
   */
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const open = menuPath === pathname;
  const openMenu = () => setMenuPath(pathname);
  const closeMenu = () => setMenuPath(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  /**
   * Локальная копия серверного профиля. Нужна для мгновенной реакции на
   * «Выйти» и для старых сессий, которые ещё не перешли на HttpOnly-куку.
   */
  const [user, setUser] = useState<HeaderUser | null>(initialUser);
  const [signingOut, setSigningOut] = useState(false);

  /*
   * router.refresh() после входа/выхода приносит новый user с сервера.
   * Синхронизируемся во время рендера, а не в useEffect: setState в эффекте
   * даёт каскадный рендер, а React рекомендует именно этот паттерн
   * («adjusting state when a prop changes»).
   */
  const [serverUser, setServerUser] = useState(initialUser);
  if (initialUser !== serverUser) {
    setServerUser(initialUser);
    setUser(initialUser);
  }

  /**
   * Совместимость с сессиями, начатыми до появления куки `mono_account`:
   * сервер профиля не видит, но токен лежит в localStorage. Один запрос
   * `/api/account/me` и обновляет шапку, и ставит куку — следующий переход
   * уже рендерится на сервере. Гостя без токена это не касается: ни запроса,
   * ни задержки.
   */
  useEffect(() => {
    if (initialUser) return;
    if (!sessionToken()) return;

    let cancelled = false;
    currentSnapshot()
      .then((snapshot) => {
        if (cancelled || !snapshot?.account) return;
        setUser(headerUserOf(snapshot.account));
      })
      .catch(() => {
        // Битая сессия: currentSnapshot сам её почистит. Шапка остаётся гостевой.
      });

    return () => {
      cancelled = true;
    };
  }, [initialUser]);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    // Аватар убираем сразу: ждать сетевой выход, чтобы показать кнопки входа,
    // значит оставить пользователя смотреть на свой профиль после нажатия.
    setUser(null);
    setMenuPath(null);

    try {
      await signOut();
    } finally {
      setSigningOut(false);
      // refresh перерисовывает серверную шапку (кука уже удалена), replace
      // уводит с закрытого кабинета на главную.
      router.replace('/');
      router.refresh();
    }
  }, [router, signingOut]);

  const lang = langFromPathname(pathname);
  const meta = sectionMeta(pathname);
  const copy = headerCopy(lang);
  const cta = ctaFor(pathname, lang);
  const barItems = barNav(lang);
  /**
   * На самих экранах входа кнопка «Войти» не нужна: она вела бы на страницу,
   * которую человек уже открыл. Сравниваем нормализованный путь, потому что
   * при `trailingSlash: true` адрес приходит как `/login/`.
   */
  const path = normalizePath(pathname);
  const onAuthPage = path === '/login' || path === '/register';
  /**
   * Логотип ведёт на главную того же языка. С /en/* адрес «/» уводил бы на
   * русскую студию — это выглядело как потеря языка при первом же клике по
   * бренду. На русских страницах остаётся канонический «/».
   */
  const homeHref = lang === 'en' ? '/en/' : '/';

  // После закрытия возвращаем фокус на бургер: иначе он теряется в body.
  useEffect(() => {
    if (wasOpen.current && !open) burgerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <header
      className="sticky top-0 z-40 border-b border-[var(--hdr-line)] bg-[var(--hdr-bg)] text-[var(--hdr-ink)]"
      // Стабильный якорь для тестов и проверки деплоя: по нему видно, что
      // сервер отдал профиль/админа, а не только после гидратации.
      data-header-auth={user ? (user.isAdmin ? 'admin' : 'user') : 'guest'}
    >
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={homeHref}
            aria-label={copy.logoAria}
            className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-[var(--hdr-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--hdr-bg)]"
          >
            <Logo
              section={meta.label ?? undefined}
              mutedClassName="text-[var(--hdr-muted)]"
              sectionClassName="hidden sm:inline"
            />
          </Link>

          <BarNav items={barItems} pathname={pathname} label={copy.nav} />
        </div>

        <div className="flex items-center gap-2">
          {/* Десктопные ссылки живут в BarNav выше. Здесь — только хром:
              язык, тема, действие и бургер для мобильного меню. */}

          <LocaleSwitch label={copy.lang} className="mr-1 hidden lg:inline-flex" />

          {/* Тема — на каждой странице и во всех размерах: это часть хрома,
              а не настройка отдельного раздела. */}
          <ThemeToggle labelDark={copy.themeDark} labelLight={copy.themeLight} />

          {user ? (
            // Авторизованному не продаём бесплатный старт: главное действие —
            // профиль. CTA исчезает вместе с кнопкой.
            <HeaderUserMenu
              user={user}
              copy={copy}
              onSignOut={handleSignOut}
              signingOut={signingOut}
            />
          ) : (
            <>
              {/* Гостевая точка входа: без неё на десктопе не было ни «Войти»,
                  ни «Кабинет» — до формы можно было добраться только по
                  адресу. Ниже lg кнопку заменяет бургер (там же пункт «Войти»),
                  поэтому здесь она появляется с lg. */}
              {!onAuthPage && (
                <Link
                  href="/login"
                  className={cn(
                    control,
                    'hidden gap-1.5 whitespace-nowrap border border-[var(--hdr-line)] px-3 text-ui font-medium text-[var(--hdr-ink)] hover:bg-[var(--hdr-soft)] md:px-4 lg:inline-flex',
                  )}
                >
                  <LogIn size={15} strokeWidth={1.5} aria-hidden="true" />
                  {copy.login}
                </Link>
              )}
              <Link
                href={cta.href}
                className={cn(
                  control,
                  'whitespace-nowrap bg-[var(--hdr-accent-bg)] px-3 text-ui font-medium text-[var(--hdr-accent-ink)] transition-[color,background-color,box-shadow] duration-200 hover:bg-[var(--hdr-accent-hover)] hover:ring-2 hover:ring-[var(--hdr-ring)] hover:ring-offset-2 hover:ring-offset-[var(--hdr-bg)] md:px-4',
                )}
              >
                <CtaLabel cta={cta} />
              </Link>
            </>
          )}

          <button
            ref={burgerRef}
            type="button"
            onClick={openMenu}
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={copy.openMenu}
            className={cn(
              control,
              'w-10 border border-[var(--hdr-line)] text-[var(--hdr-ink)] hover:border-[var(--hdr-muted)] hover:bg-[var(--hdr-soft)] lg:hidden',
            )}
          >
            <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <SiteMenu
        open={open}
        onClose={closeMenu}
        copy={copy}
        pathname={pathname}
        section={meta.label}
        user={user}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    </header>
  );
}
