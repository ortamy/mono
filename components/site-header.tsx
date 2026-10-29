/**
 * Единственная шапка сайта.
 *
 * Заменяет пять разных реализаций (unified-header, agents-header,
 * design-header, шапки /ka и /robots) одной: одинаковые высота, контейнер,
 * кегль логотипа, размеры кнопок, меню и поведение на всех страницах. Цвета
 * приходят из токенов `--hdr-*`, поэтому компонент не знает ни про тему
 * портфолио, ни про тёмные legacy-страницы.
 *
 * Ключевые правила:
 *  - логотип всегда ведёт на «/» — главную страницу с консьержем;
 *  - раздел («mono. / agents») берётся из lib/sections.ts по pathname, а не
 *    из пропсов страницы — иначе снова появится «/ web» на /developer;
 *  - одна кнопка-действие на весь сайт (lib/header-nav.ts → ctaFor); на
 *    мобильных она остаётся в шапке, но с короткой подписью (shortLabel):
 *    полная фраза до 768px переносится на две строки;
 *  - одно меню — полноэкранный диалог (components/site-menu.tsx);
 *  - если пользователь авторизован, вместо CTA рисуется профиль с меню
 *    (components/header-user-menu.tsx), а состояние приходит с сервера через
 *    `user` (components/site-header-server.tsx). Поэтому в первом HTML уже
 *    есть либо аватар, либо кнопки входа — без «мигания».
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Send } from 'lucide-react';
import HeaderUserMenu from '@/components/header-user-menu';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import SiteMenu from '@/components/site-menu';
import ThemeToggle from '@/components/theme-toggle';
import { currentSnapshot, sessionToken, signOut } from '@/lib/accounts/browser';
import { headerUserOf, type HeaderUser } from '@/lib/accounts/header-user';
import { normalizePath, sectionMeta } from '@/lib/sections';
import { ctaFor, headerCopy, navGroups, sectionLinks, TELEGRAM, type HeaderCta } from '@/lib/header-nav';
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
  'inline-flex h-10 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]';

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

  useEffect(() => {
    // router.refresh() после входа/выхода приносит новый user с сервера.
    setUser(initialUser);
  }, [initialUser]);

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
  const groups = navGroups(lang);
  const links = sectionLinks(pathname, lang);
  const cta = ctaFor(pathname, lang);
  const current = normalizePath(pathname);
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

  const isCurrent = (href: string) => current === normalizePath(href);

  return (
    <header
      className="sticky top-0 z-40 border-b border-[var(--hdr-line)] bg-[var(--hdr-bg)] text-[var(--hdr-ink)]"
      // Стабильный якорь для тестов и проверки деплоя: по нему видно, что
      // сервер отдал профиль/админа, а не только после гидратации.
      data-header-auth={user ? (user.isAdmin ? 'admin' : 'user') : 'guest'}
    >
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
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

        <div className="flex items-center gap-2">
          <nav aria-label={copy.nav} className="hidden items-center gap-4 lg:flex xl:gap-5">
            {links.map((link) =>
              link.href.startsWith('#') || link.external ? (
                <a
                  key={link.href}
                  href={link.href}
                  target={link.external ? '_blank' : undefined}
                  rel={link.external ? 'noreferrer' : undefined}
                  className="whitespace-nowrap text-[13px] font-medium text-[var(--hdr-muted)] transition-colors hover:text-[var(--hdr-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--hdr-bg)]"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isCurrent(link.href) ? 'page' : undefined}
                  className={cn(
                    'whitespace-nowrap text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--hdr-bg)]',
                    isCurrent(link.href)
                      ? 'text-[var(--hdr-ink)]'
                      : 'text-[var(--hdr-muted)] hover:text-[var(--hdr-ink)]',
                  )}
                >
                  {link.label}
                </Link>
              ),
            )}
          </nav>

          <LocaleSwitch label={copy.lang} className="mr-1 hidden lg:inline-flex" />

          <a
            href={TELEGRAM}
            target="_blank"
            rel="noreferrer"
            aria-label={copy.telegram}
            title={copy.telegram}
            className={cn(
              control,
              'hidden w-10 border border-[var(--hdr-line)] text-[var(--hdr-ink)] hover:bg-[var(--hdr-soft)] xl:inline-flex',
            )}
          >
            <Send size={15} strokeWidth={1.5} aria-hidden="true" />
          </a>

          {/* Тема — на каждой странице и во всех размерах: это часть хрома,
              а не настройка отдельного раздела. */}
          <ThemeToggle labelDark={copy.themeDark} labelLight={copy.themeLight} />

          {user ? (
            // Авторизованному не продаём бесплатный старт: главное действие —
            // профиль. CTA исчезает вместе с кнопками входа.
            <HeaderUserMenu
              user={user}
              copy={copy}
              onSignOut={handleSignOut}
              signingOut={signingOut}
            />
          ) : cta.external ? (
            <a
              href={cta.href}
              target="_blank"
              rel="noreferrer"
              className={cn(
                control,
                'whitespace-nowrap bg-[var(--hdr-accent-bg)] px-3 text-[14px] font-medium text-[var(--hdr-accent-ink)] hover:bg-[var(--hdr-accent-hover)] md:px-4',
              )}
            >
              <CtaLabel cta={cta} />
            </a>
          ) : (
            <Link
              href={cta.href}
              className={cn(
                control,
                'whitespace-nowrap bg-[var(--hdr-accent-bg)] px-3 text-[14px] font-medium text-[var(--hdr-accent-ink)] hover:bg-[var(--hdr-accent-hover)] md:px-4',
              )}
            >
              <CtaLabel cta={cta} />
            </Link>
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
              'w-10 border border-[var(--hdr-line)] text-[var(--hdr-ink)] hover:bg-[var(--hdr-soft)]',
            )}
          >
            <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <SiteMenu
        open={open}
        onClose={closeMenu}
        groups={groups}
        copy={copy}
        cta={cta}
        pathname={pathname}
        section={meta.label}
        user={user}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    </header>
  );
}
