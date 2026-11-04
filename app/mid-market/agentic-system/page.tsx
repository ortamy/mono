import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * «Агентная система» больше не самостоятельная страница.
 *
 * 2026-11-03 пункт меню снят, а продукт переехал в колонку «Средний бизнес»
 * под именем Agent OS (lib/header-nav.ts → /agent-os). Серверный 301 объявлен
 * в lib/agents-redirects.mjs и подключается через next.config.mjs.
 *
 * Почему заглушка, а не удаление: статический экспорт на GitHub Pages
 * редиректов не умеет — блок redirects() там не собирается вовсе. Без этого
 * файла старая ссылка отдавала бы 404. Тот же приём, что в app/system/page.tsx
 * и app/robots/page.tsx: meta refresh + noindex, canonical на новый адрес,
 * чтобы краулер не считал плашку отдельной страницей, даже если увидит её до
 * 301.
 */
export const metadata: Metadata = {
  title: 'Agent OS',
  description:
    'Агентная система стала Agent OS: агенты продаж, поддержки и внутренних процессов в одном контуре с контролем действий и отчётностью.',
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/agent-os') },
};

export default function AgenticSystemPage() {
  return (
    <main
      lang="ru"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content="0;url=/agent-os/" />
      <div className="max-w-[440px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">Раздел переехал</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Теперь это Agent OS</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          «Агентная система» выросла в Agent OS — тот же продукт для среднего бизнеса, теперь с
          собственным лендингом: агенты продаж и поддержки в одном контуре управления.
        </p>
        <Link
          href="/agent-os"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Перейти
        </Link>
      </div>
    </main>
  );
}
