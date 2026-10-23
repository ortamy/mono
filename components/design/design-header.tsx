/**
 * Шапка портфолио: своя, не переиспользует shop-header лендинга mono —
 * там другой оффер (кастомные магазины) и другая навигация.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, Moon, Send, Sun, X } from 'lucide-react';
import type { DesignTheme } from './design-shell';
import LocaleSwitch from '@/components/navigation/locale-switch';
import Logo from '@/components/logo';

const DESIGN_LINKS = [
  { label: 'Работы', href: '/design/#work' },
  { label: 'Услуги', href: '/design/#services' },
  { label: 'Обо мне', href: '/design/#about' },
  { label: 'Контакты', href: '/design/#contact' },
];

const AGENTS_LINKS = [
  { label: 'Возможности', href: '/agents/#chatbot' },
  { label: 'Кейсы', href: '/agents/#work' },
  { label: 'Тарифы', href: '/agents/#pricing' },
  { label: 'FAQ', href: '/agents/#faq' },
  { label: 'Заявка', href: '/agents/#contact' },
];

export type DesignChromeVariant = 'design' | 'agents';

interface Props {
  theme: DesignTheme;
  onToggleTheme: () => void;
  /** Раздел страницы для логотипа «mono. / раздел»: portfolio, agents, stack. */
  section: string;
  /** На /agents и /stack логотип ведёт на лендинг агентов, не на портфолио. */
  variant?: DesignChromeVariant;
}

export default function DesignHeader({ theme, onToggleTheme, section, variant = 'design' }: Props) {
  const [open, setOpen] = useState(false);
  const isAgents = variant === 'agents';
  const links = isAgents ? AGENTS_LINKS : DESIGN_LINKS;
  const logoHref = isAgents ? '/agents/' : '/design/';
  const logoAria = isAgents
    ? `mono. / ${section} — на лендинг агентов`
    : `mono. / ${section} — на главную портфолио`;

  return (
    <header className="d-card sticky top-0 z-50 rounded-none border-x-0 border-t-0">
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between px-5 sm:px-8">
        <Link href={logoHref} className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-[var(--d-ink)]" aria-label={logoAria}>
          <Logo section={section} mutedClassName="d-faint" />
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Разделы">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="text-[13px] d-muted transition-colors hover:text-[var(--d-ink)]">
              {l.label}
            </a>
          ))}
          <LocaleSwitch tone="design" size="sm" label="Язык сайта" className="inline-flex" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="d-icon-btn"
            aria-label={theme === 'light' ? 'Включить чёрную тему' : 'Включить белую тему'}
            title={theme === 'light' ? 'Чёрная тема' : 'Белая тема'}
          >
            {theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
          </button>
          <a href="https://t.me/ortamy" target="_blank" rel="noreferrer" className="d-btn d-btn-primary h-auto whitespace-nowrap px-3 py-2 text-sm md:h-9 md:px-4 md:text-[13px]">
            <Send size={14} strokeWidth={1.5} className="md:hidden" aria-hidden /> Написать
          </a>
        </nav>

        <div className="flex items-center gap-2 md:hidden">
          <a href="https://t.me/ortamy" target="_blank" rel="noreferrer" className="d-btn d-btn-primary h-10 whitespace-nowrap px-4 py-0 text-sm">
            <Send size={14} strokeWidth={1.5} aria-hidden /> Написать
          </a>
          <button type="button" onClick={onToggleTheme} className="d-icon-btn h-10 w-10" aria-label={theme === 'light' ? 'Включить чёрную тему' : 'Включить белую тему'}>
            {theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
            className="d-icon-btn h-10 w-10"
          >
            {open ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      <nav
        className={`d-card border-x-0 border-t-0 rounded-none md:hidden ${open ? 'block' : 'hidden'}`}
        aria-label="Мобильное меню"
      >
        <div className="mx-auto flex max-w-[1100px] flex-col px-5 py-3 sm:px-8">
          {links.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="border-b border-[var(--d-line)] py-3 text-[15px] text-[var(--d-ink)]">
              {l.label}
            </a>
          ))}
          <LocaleSwitch
            tone="design"
            label="Язык сайта"
            className="inline-flex border-b-0 py-3"
            onNavigate={() => setOpen(false)}
          />
          <a href="https://t.me/ortamy" target="_blank" rel="noreferrer" className="d-btn d-btn-primary mt-4 w-full whitespace-nowrap">
            Написать
          </a>
        </div>
      </nav>
    </header>
  );
}