/**
 * Шапка лендинга /agents: якорная навигация по блокам страницы.
 *
 * Не переиспользует пункты /design — клиент приходит купить агента,
 * а не смотреть дизайн-портфолио. Визуал тот же (тема, бургер, Telegram),
 * меняются только ссылки.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Globe, Menu, Moon, Send, Sun, X } from 'lucide-react';
import type { DesignTheme } from '@/components/design/design-shell';
import Logo from '@/components/logo';
import { agentsHomePath, langFromPathname, switchAgentsLocalePath, type AgentsLang } from '@/lib/locale';

const TELEGRAM = 'https://t.me/ortamy';

const SECTION_LINKS: Record<AgentsLang, { label: string; href: string }[]> = {
  ru: [
    { label: 'Возможности', href: '#chatbot' },
    { label: 'Кейсы', href: '#work' },
    { label: 'Тарифы', href: '#pricing' },
    { label: 'FAQ', href: '#faq' },
    { label: 'Заявка', href: '#contact' },
  ],
  en: [
    { label: 'Capabilities', href: '#chatbot' },
    { label: 'Cases', href: '#work' },
    { label: 'Pricing', href: '#pricing' },
    { label: 'FAQ', href: '#faq' },
    { label: 'Request', href: '#contact' },
  ],
};

const COPY: Record<AgentsLang, {
  logoAria: string;
  navAria: string;
  mobileAria: string;
  back: string;
  write: string;
  themeToDark: string;
  themeToLight: string;
  openMenu: string;
  closeMenu: string;
  switchAria: string;
  switchLabel: string;
}> = {
  ru: {
    logoAria: 'mono. / agents — на лендинг агентов',
    navAria: 'Разделы',
    mobileAria: 'Мобильное меню',
    back: 'Назад к агентам',
    write: 'Написать',
    themeToDark: 'Включить чёрную тему',
    themeToLight: 'Включить белую тему',
    openMenu: 'Открыть меню',
    closeMenu: 'Закрыть меню',
    switchAria: 'Switch to English',
    switchLabel: 'EN',
  },
  en: {
    logoAria: 'mono. / agents — back to the agents landing',
    navAria: 'Sections',
    mobileAria: 'Mobile menu',
    back: 'Back to agents',
    write: 'Message',
    themeToDark: 'Switch to dark theme',
    themeToLight: 'Switch to light theme',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    switchAria: 'Переключить на русский',
    switchLabel: 'RU',
  },
};

interface Props {
  theme: DesignTheme;
  onToggleTheme: () => void;
}

function isAgentsWorkPath(pathname: string): boolean {
  // trailingSlash: /agents/work/slug/ — проверяем и со слэшем, и без.
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return path.includes('/agents/work/');
}

export default function AgentsHeader({ theme, onToggleTheme }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? '';
  const lang = langFromPathname(pathname) as AgentsLang;
  const copy = COPY[lang];
  const home = agentsHomePath(lang);
  const onWorkPage = isAgentsWorkPath(pathname);
  const localeHref = switchAgentsLocalePath(pathname);

  const links = SECTION_LINKS[lang].map((l) => ({
    ...l,
    href: onWorkPage ? `${home}${l.href}` : l.href,
  }));

  const themeLabel = theme === 'light' ? copy.themeToDark : copy.themeToLight;

  return (
    <header className="d-card sticky top-0 z-50 rounded-none border-x-0 border-t-0">
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between px-5 sm:px-8">
        <Link href={home} className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-[var(--d-ink)]" aria-label={copy.logoAria}>
          <Logo section="agents" mutedClassName="d-faint" />
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label={copy.navAria}>
          {onWorkPage ? (
            <Link href={home} className="inline-flex items-center gap-1.5 text-[13px] d-muted transition-colors hover:text-[var(--d-ink)]">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden /> {copy.back}
            </Link>
          ) : null}
          {links.map((l) => (
            <a key={l.href} href={l.href} className="text-[13px] d-muted transition-colors hover:text-[var(--d-ink)]">
              {l.label}
            </a>
          ))}
          <Link
            href={localeHref}
            className="d-icon-btn gap-1 px-2 text-[12px] font-semibold"
            aria-label={copy.switchAria}
            title={copy.switchAria}
          >
            <Globe size={14} strokeWidth={1.5} aria-hidden />
            {copy.switchLabel}
          </Link>
          <button
            type="button"
            onClick={onToggleTheme}
            className="d-icon-btn"
            aria-label={themeLabel}
            title={themeLabel}
          >
            {theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
          </button>
          <a href={TELEGRAM} target="_blank" rel="noreferrer" className="d-btn d-btn-primary h-auto whitespace-nowrap px-3 py-2 text-sm md:h-9 md:px-4 md:text-[13px]">
            <Send size={14} strokeWidth={1.5} className="md:hidden" aria-hidden /> {copy.write}
          </a>
        </nav>

        <div className="flex items-center gap-2 md:hidden">
          <Link
            href={localeHref}
            className="d-icon-btn h-10 w-10"
            aria-label={copy.switchAria}
            title={copy.switchAria}
          >
            <Globe size={16} strokeWidth={1.5} aria-hidden />
          </Link>
          <a href={TELEGRAM} target="_blank" rel="noreferrer" className="d-btn d-btn-primary h-10 whitespace-nowrap px-4 py-0 text-sm">
            <Send size={14} strokeWidth={1.5} aria-hidden /> {copy.write}
          </a>
          <button type="button" onClick={onToggleTheme} className="d-icon-btn h-10 w-10" aria-label={themeLabel}>
            {theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? copy.closeMenu : copy.openMenu}
            className="d-icon-btn h-10 w-10"
          >
            {open ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      <nav
        className={`d-card border-x-0 border-t-0 rounded-none md:hidden ${open ? 'block' : 'hidden'}`}
        aria-label={copy.mobileAria}
      >
        <div className="mx-auto flex max-w-[1100px] flex-col px-5 py-3 sm:px-8">
          {onWorkPage ? (
            <Link href={home} onClick={() => setOpen(false)} className="inline-flex items-center gap-1.5 border-b border-[var(--d-line)] py-3 text-[15px] text-[var(--d-ink)]">
              <ArrowLeft size={15} strokeWidth={1.5} aria-hidden /> {copy.back}
            </Link>
          ) : null}
          {links.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="border-b border-[var(--d-line)] py-3 text-[15px] text-[var(--d-ink)]">
              {l.label}
            </a>
          ))}
          <Link href={localeHref} onClick={() => setOpen(false)} className="inline-flex items-center gap-2 border-b border-[var(--d-line)] py-3 text-[15px] text-[var(--d-ink)]">
            <Globe size={15} strokeWidth={1.5} aria-hidden /> {copy.switchAria}
          </Link>
          <a href={TELEGRAM} target="_blank" rel="noreferrer" className="d-btn d-btn-primary mt-4 w-full whitespace-nowrap">
            {copy.write}
          </a>
        </div>
      </nav>
    </header>
  );
}
