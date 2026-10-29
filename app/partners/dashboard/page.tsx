import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import PartnerDashboard from '@/components/partners/partner-dashboard';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';

/**
 * Кабинет партнёра.
 *
 * Серверная оболочка + клиентская панель: HTML собирается статически (важно для
 * `build:static`), а данные приходят из /api/partners/me после проверки
 * HttpOnly-куки. Суммы и почта партнёра в исходник страницы не попадают.
 */

export const metadata: Metadata = {
  title: 'Кабинет партнёра',
  description: 'Статистика партнёрской программы mono.: ссылка, компании и начисления.',
  robots: { index: false, follow: false, nocache: true },
};

export default function PartnerDashboardPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-12">
        <Link
          href="/partners"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          О программе
        </Link>

        <div className="mt-8">
          <PartnerDashboard />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
