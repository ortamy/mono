import type { Metadata } from 'next';
import Link from 'next/link';

import RobotsDashboard from '@/components/robots/robots-dashboard';
import RefreshButton from '@/components/robots/refresh-button';
import Logo from '@/components/logo';

/**
 * Пульт команды агентов: кто кем управляет и что каждый сделал последним.
 *
 * Страница собрана под статический экспорт (GitHub Pages): данные лежат в
 * data/robots-log.json и читаются на этапе сборки, серверной части нет, поэтому
 * «Обновить» пока просто перезагружает документ.
 *
 * Интерактив (фильтры, мок-запуск) живёт в RobotsDashboard: клиентская граница
 * опущена как можно ниже, чтобы шапка, футер и metadata остались серверными.
 *
 * Индексация закрыта намеренно: это внутренняя кухня студии, а не витрина.
 * Ссылка на страницу нигде в навигации не публикуется — она живёт по прямой
 * ссылке, как /design до решения о публикации. Из app/sitemap.ts страница
 * исключена по той же причине (см. комментарий там).
 */
export const metadata: Metadata = {
  title: 'Пульт агентов',
  description:
    'Внутренний дашборд: дерево AI-агентов студии, их роли и лента последних действий с результатами.',
  robots: { index: false, follow: false },
};

export default function RobotsPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <header className="border-b border-agentos-line bg-agentos-bg/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            className="text-[17px] font-semibold tracking-[-0.6px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
          >
            <Logo mutedClassName="text-agentos-muted" section="robots" />
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
              статика · мок-данные
            </span>
            <RefreshButton />
          </div>
        </div>
      </header>

      <main id="main-content">
        <RobotsDashboard />
      </main>

      <footer className="border-t border-agentos-line">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 py-5 text-[11px] text-agentos-faint sm:px-8">
          <span>mono. · пульт агентов · демонстрационные данные</span>
          <span>данные: data/robots-log.json</span>
        </div>
      </footer>
    </div>
  );
}
