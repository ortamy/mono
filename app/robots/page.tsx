import type { Metadata } from 'next';

import RobotsDashboard from '@/components/robots/robots-dashboard';
import RefreshButton from '@/components/robots/refresh-button';
import SiteHeader from '@/components/site-header';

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
      <SiteHeader />

      {/* Свойства страницы (источник данных + перезагрузка) — это тулбар
          страницы, а не шапка: держим его отдельно, чтобы сайт имел одну
          шапку на всех маршрутах. */}
      <div className="border-b border-agentos-line bg-agentos-card/60">
        <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center justify-between gap-2 px-5 py-2 sm:px-8">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
            <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
            статика · мок-данные
          </span>
          <RefreshButton />
        </div>
      </div>

      <main id="main-content">
        <RobotsDashboard />
      </main>

      <footer className="border-t border-agentos-line">
        <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center justify-between gap-2 px-5 py-5 text-[11px] text-agentos-subtle sm:px-8">
          <span>mono. · пульт агентов · демонстрационные данные</span>
          <span>данные: data/robots-log.json</span>
        </div>
      </footer>
    </div>
  );
}
