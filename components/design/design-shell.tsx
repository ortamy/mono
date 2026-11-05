/**
 * Оболочка портфолио и лендингов агентов (/design, /ai-agents, /stack, /en/ai-agents).
 *
 * Тема больше не живёт здесь: она одна на весь сайт и задаётся атрибутом
 * `data-theme` на `<html>` (components/theme-toggle.tsx, lib/theme.ts).
 * Оболочке осталось только пространство: шапка, контент и подвал.
 *
 * Шапка приходит пропом `header` из серверного layout: этот файл клиентский
 * (`usePathname` нужен для языка подвала), а `SiteHeader` теперь серверный —
 * иначе профиль пользователя не попал бы в первый HTML. Серверный компонент
 * можно передать клиентскому как ReactNode, этим и пользуемся.
 */
'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import DesignFooter from './design-footer';
import { langFromPathname, type AgentsLang } from '@/lib/locale';

export type DesignTheme = 'light' | 'dark';
export type DesignChromeVariant = 'design' | 'agents';

export default function DesignShell({
  children,
  section,
  header,
}: {
  children: ReactNode;
  section: string;
  /** Уже отрендеренная серверная шапка (`SiteHeader` из layout-а). */
  header: ReactNode;
}) {
  const chromeVariant: DesignChromeVariant =
    section === 'agents' || section === 'stack' ? 'agents' : 'design';
  const lang = langFromPathname(usePathname() ?? '') as AgentsLang;

  return (
    <div className="design-scope min-h-screen">
      {header}
      <main id="main-content">{children}</main>
      <DesignFooter variant={chromeVariant} lang={lang} />
    </div>
  );
}
