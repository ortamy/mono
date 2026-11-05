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
 *  - одно меню — полноэкранный диалог (components/site-menu.tsx) и
 *    единственная навигация: на десктопе текстовых ссылок в баре нет
 *    намеренно (логотип + язык + тема + CTA), весь набор — в бургере;
 *  - если пользователь авторизован, вместо CTA рисуется профиль с меню
 *    (components/header-user-menu.tsx), а состояние приходит с сервера через
 *    `user` (components/site-header-server.tsx). Поэтому в первом HTML уже
 *    есть либо аватар, либо кнопки входа — без «мигания».
 */
'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Send, Store } from 'lucide-react';
import HeaderUserMenu from '@/components/header-user-menu';
import Logo from '@/components/logo';
import LocaleSwitch from '@/components/navigation/locale-switch';
import SiteMenu from '@/components/site-menu';
import ThemeToggle from '@/components/theme-toggle';
import { currentSnapshot, sessionToken, signOut } from '@/lib/accounts/browser';
import { headerUserOf, type HeaderUser } from '@/lib/accounts/header-user';
import { sectionMeta } from '@/lib/sections';
import { ctaFor, headerCopy, navGroups, TELEGRAM, type HeaderCta } from '@/lib/header-nav';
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

/**
 * Продуктовый таб в баре.
 *
 * Один компонент на два таба (Agent OS и магазин): до lg они живут в бургере,
 * в баре стоят только они, и разъехавшаяся вёрстка двух «одинаковых» ссылок
 * была бы вопросом времени. `icon` — глиф lucide; у Agent OS его нет намеренно
 * (это квадрат-плейсхолдер бренда), поэтому поле необязательное.
 */
function ProductTab({
  href,
  label,
  badge,
  active,
  icon,
}: {
  href: string;
  label: string;
  badge?: string;
  active: boolean;
  icon?: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group hidden h-9 flex-none items-center gap-2 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors lg:inline-flex',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hdr-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hdr-bg)]',
        active
          ? 'border-[var(--hdr-line)] bg-[var(--hdr-soft)] text-[var(--hdr-ink)]'
          : 'border-transparent text-[var(--hdr-muted)] hover:border-[var(--hdr-line)] hover:bg-[var(--hdr-soft)] hover:text-[var(--hdr-ink)]',
      )}
    >
      {icon ?? (
        <span
          className="flex h-4 w-4 flex-none items-center justify-center rounded-[4px] border border-[var(--hdr-line)] bg-[var(--hdr-bg)]"
          aria-hidden="true"
        >
          <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--hdr-ink)]" />
        </span>
      )}
      <span className="whitespace-nowrap">{label}</span>
      {badge ? (
        <span className="hidden whitespace-nowrap rounded-[4px] border border-[var(--hdr-line)] px-1 py-0.5 font-mono text-meta uppercase tracking-[0.1em] text-[var(--hdr-muted)] xl:inline">
          {badge}
        </span>
      ) : null}
    </Link>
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
  const cta = ctaFor(pathname, lang);
  /**
   * Логотип ведёт на главную того же языка. С /en/* адрес «/» уводил бы на
   * русскую студию — это выглядело как потеря языка при первом же клике по
   * бренду. На русских страницах остаётся канонический «/».
   */
  const homeHref = lang === 'en' ? '/en/' : '/';
  /** Флагманский продукт: отдельный таб в баре, а не пункт общего меню. */
  const agentOsHref = lang === 'en' ? '/en/agent-os' : '/agent-os';
  const agentOsActive =
    pathname === '/agent-os' ||
    pathname.startsWith('/agent-os/') ||
    pathname === '/en/agent-os' ||
    pathname.startsWith('/en/agent-os/');
  /**
   * Магазин готовых агентов — второй таб в баре: это единственный готовый
   * продукт с собственной витриной, и ему нужен вход с любой страницы. В баре
   * он не дублирует пункт меню, а сокращает путь; подпись — из словаря шапки.
   */
  const storeHref = lang === 'en' ? '/en/marketplace' : '/marketplace';
  const storeActive = pathname === '/marketplace' || pathname.startsWith('/marketplace/');

  // После закрытия возвращаем фокус на бургер: иначе он теряется в body.
  useEffect(() => {
    if (wasOpen.current && !open) burgerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <header
      className="sticky top-0 z-40 border-b border-[var(--hdr-line)] text-[var(--hdr-ink)]"
      // Стабильный якорь для тестов и проверки деплоя: по нему видно, что
      // сервер отдал профиль/админа, а не только после гидратации.
      data-header-auth={user ? (user.isAdmin ? 'admin' : 'user') : 'guest'}
    >
      {/* Стекло шапки — отдельным слоем ПОД содержимым, а не классом на самом
          <header>. Причина не косметическая: `backdrop-filter` (это и есть
          `.glass-chrome`) делает элемент containing block'ом для
          `position: fixed` потомков. Меню (components/site-menu.tsx) живёт
          внутри шапки и стоит `fixed inset-0` — с фильтром на <header> оно
          считало своей областью бара высотой 64 px: бургер «нажимался», но
          вместо полноэкранного меню открывалась полоска, а сам бар исчезал
          под ней. Слой в `absolute inset-0` даёт ровно то же стекло и не
          создаёт содержащий блок для fixed. `-z-10` держит слой под логотипом
          и кнопками (шапка — stacking context из-за `z-40`). */}
      <div
        aria-hidden="true"
        className="glass-chrome pointer-events-none absolute inset-0 -z-10"
      />
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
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

          {/* Два продуктовых таба: флагман Agent OS и магазин готовых агентов.
              До lg оба живут в бургере (SiteMenu), в баре не дублируем больше
              двух, чтобы не отнимать место у языка, темы и CTA. */}
          <span className="hidden h-5 w-px bg-[var(--hdr-line)] lg:block" aria-hidden="true" />
          <ProductTab
            href={agentOsHref}
            label={copy.agentOs}
            badge={copy.agentOsBadge}
            active={agentOsActive}
          />
          <ProductTab
            href={storeHref}
            label={copy.marketplace}
            active={storeActive}
            icon={<Store size={14} strokeWidth={1.7} aria-hidden="true" className="flex-none" />}
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Десктопных текстовых ссылок здесь намеренно нет: навигация живёт
              в бургере (components/site-menu.tsx), а в баре остаются только
              логотип, язык, тема и CTA. Так шапка не превращается в строку из
              десяти пунктов на широких экранах — см. style(header). */}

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
