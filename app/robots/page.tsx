import type { Metadata } from 'next';
import Link from 'next/link';

/**
 * Пульт агентов переехал в админку: /admin/agents.
 *
 * Раньше это был статический мок-дашборд с деревом агентов и лентой действий.
 * Теперь те же данные (агенты + выполненные задачи) живут в Supabase и
 * показываются в защищённом разделе админки.
 *
 * Оставляем meta refresh, а не redirect(): страница должна пережить
 * статический экспорт (GitHub Pages), где серверных редиректов нет.
 */
export const metadata: Metadata = {
  title: 'Пульт агентов переехал',
  description: 'Внутренний дашборд агентов теперь живёт в /admin/agents.',
  robots: { index: false, follow: false },
};

export default function RobotsPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased">
      <meta httpEquiv="refresh" content="0;url=/admin/agents/" />
      <div className="max-w-[420px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">Внутренний инструмент</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Пульт агентов переехал</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          Агенты и их выполненные задачи теперь в защищённом разделе админки.
        </p>
        <Link
          href="/admin/agents"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-opacity hover:opacity-85"
        >
          Открыть /admin/agents
        </Link>
      </div>
    </main>
  );
}
