import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * Снятый адрес: /ai-agents/clinics-hotels (2026-11-05).
 *
 * Серверный 301 объявлен в lib/agents-redirects.mjs → positioningRedirects()
 * и подключается через next.config.mjs. Заглушка нужна статическому экспорту
 * (GitHub Pages): блокa redirects() там нет вовсе, и без этого файла старая
 * ссылка отдавала бы 404. Тот же приём, что в app/system/page.tsx:
 * meta refresh + noindex + canonical на новый адрес, чтобы краулер не считал
 * плашку отдельной страницей, даже если увидит её до 301.
 */
export const metadata: Metadata = {
  title: "Agentic AI переехал",
  description: "Кампанийный лендинг стал частью раздела AI-агентов: тот же оффер, тот же аудит, новый адрес.",
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/ai-agents/clinics-hotels') },
};

export default function AgenticRedirectStub() {
  return (
    <main
      lang="ru"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content="0;url=/ai-agents/clinics-hotels/" />
      <div className="max-w-[440px] text-center">
        <p className="text-eyebrow uppercase text-agentos-faint">Раздел переехал</p>
        <h1 className="mt-3 text-h3-lg">Теперь это AI-агенты для клиник и отелей</h1>
        <p className="mt-3 text-small text-agentos-muted">Кампанийный лендинг стал частью раздела AI-агентов: тот же оффер, тот же аудит, новый адрес.</p>
        <Link
          href="/ai-agents/clinics-hotels"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Перейти
        </Link>
      </div>
    </main>
  );
}
