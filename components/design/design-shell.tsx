/**
 * Оболочка портфолио и лендингов агентов (/design, /agents, /stack, /en/agents).
 *
 * Тема больше не живёт здесь: она одна на весь сайт и задаётся атрибутом
 * `data-theme` на `<html>` (components/theme-toggle.tsx, lib/theme.ts).
 * Оболочке осталось только пространство: шапка, контент и подвал.
 */
'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import SiteHeader from '@/components/site-header';
import DesignFooter from './design-footer';
import { langFromPathname, type AgentsLang } from '@/lib/locale';

export type DesignTheme = 'light' | 'dark';
export type DesignChromeVariant = 'design' | 'agents';

export default function DesignShell({ children, section }: { children: ReactNode; section: string }) {
  const chromeVariant: DesignChromeVariant =
    section === 'agents' || section === 'stack' ? 'agents' : 'design';
  const lang = langFromPathname(usePathname() ?? '') as AgentsLang;

  return (
    <div className="design-scope min-h-screen">
      <SiteHeader />
      <main id="main-content">{children}</main>
      <DesignFooter variant={chromeVariant} lang={lang} />
    </div>
  );
}
