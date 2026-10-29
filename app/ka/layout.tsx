import type { ReactNode } from 'react';
import SiteHeader from '@/components/site-header-server';

/**
 * Общая рамка грузинских страниц (/ka/*).
 *
 * Контент пока русский (перевод в работе), но хром — тот же, что на всём
 * сайте: раньше здесь была ручная шапка на 57px без CTA и без меню, из-за
 * чего /ka выбивалась из общего ряда и не давала вернуться на главную
 * по логотипу.
 *
 * Метаданные здесь не задаются: у каждой страницы свой buildMetadata, и
 * layout не должен перебивать canonical/robots.
 */
export default function KaLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
