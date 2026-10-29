import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { PartnerLoginForm } from '@/components/partners/partner-login-form';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { Card, Eyebrow } from '@/components/dashboard/ui';

/**
 * Вход в кабинет партнёра.
 *
 * Страница — статический каркас: форма клиентская, потому что отправляет POST и
 * делает редирект. Так /partners/login собирается и статическим экспортом.
 */

export const metadata: Metadata = {
  title: 'Вход в кабинет партнёра',
  description: 'Вход в партнёрский кабинет mono.: ссылка, компании и начисления.',
  robots: { index: false, follow: false, nocache: true },
};

export default function PartnerLoginPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-12 sm:px-8 sm:py-16">
        <Link
          href="/partners"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          О партнёрской программе
        </Link>

        <div className="mx-auto mt-8 max-w-[420px]">
          <div className="text-center">
            <Eyebrow>Партнёрский кабинет</Eyebrow>
            <h1 className="mt-3 text-[28px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[34px]">
              Вход для партнёров
            </h1>
            <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">
              Ссылка, компании и начисления — по email и паролю, которые вы указали при регистрации.
            </p>
          </div>

          <Card className="mt-8 p-5 sm:p-6">
            <PartnerLoginForm />
          </Card>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
