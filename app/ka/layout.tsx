import type { ReactNode } from 'react';
import Link from 'next/link';
import LocaleSwitch from '@/components/navigation/locale-switch';

/**
 * Общая рамка грузинских страниц (/ka/*).
 *
 * Раньше у них не было шапки вовсе: это WIP-заглушки с голым HTML. Из-за этого
 * с /ka нельзя было вернуться на русскую или английскую версию — переключатель
 * языка оставался недоступен. Минимальная шапка (логотип + переключатель +
 * ссылка на портфолио) решает только эту задачу и не претендует на дизайн
 * полноценного грузинского лендинга.
 *
 * Метаданные здесь не задаются: у каждой страницы свой buildMetadata, и
 * layout не должен перебивать canonical/robots.
 */
export default function KaLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/ka/"
            className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-agentos-ink"
            aria-label="mono. / ka — მთავარი გვერდი"
          >
            mono.<span className="text-agentos-faint"> / ka</span>
          </Link>

          <div className="flex items-center gap-3">
            <LocaleSwitch tone="light" size="sm" label="საიტის ენა" className="inline-flex" />
            <Link
              href="/"
              className="hidden text-[12px] text-agentos-muted transition-colors hover:text-agentos-ink sm:inline"
            >
              mono. ↗
            </Link>
          </div>
        </div>
      </header>

      {children}
    </>
  );
}
