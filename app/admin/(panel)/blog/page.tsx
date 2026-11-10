import type { Metadata } from 'next';
import Link from 'next/link';

/**
 * Старый /admin/blog переехал в Контент-центр.
 *
 * `redirect()` не используем: админка должна пережить статический экспорт
 * (GitHub Pages), где серверных редиректов нет. Meta refresh — тот же приём,
 * что у /robots; ссылка внизу нужна, если refresh выключен браузером.
 */

export const metadata: Metadata = {
  title: 'Блог переехал',
  description: 'Блог и календарь публикаций теперь живут в Контент-центре.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminBlogRedirectPage() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased">
      <meta httpEquiv="refresh" content="0;url=/admin/content/" />
      <div className="max-w-[420px] text-center">
        <p className="text-meta uppercase tracking-[0.1em] text-agentos-subtle">
          Внутренний инструмент
        </p>
        <h1 className="mt-3 text-h3 font-semibold tracking-[-0.8px]">Блог переехал</h1>
        <p className="mt-3 text-small leading-[1.6] text-agentos-muted">
          Генератор, календарь и публикации теперь в одном Контент-центре.
        </p>
        <Link
          href="/admin/content/"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-small font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Открыть центр
        </Link>
      </div>
    </main>
  );
}
