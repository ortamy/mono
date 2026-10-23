import type { Metadata } from 'next';
import Link from 'next/link';
import { Activity, Bot, TriangleAlert } from 'lucide-react';

import AgentsTree from '@/components/robots/agents-tree';
import LogsFeed from '@/components/robots/logs-feed';
import RefreshButton from '@/components/robots/refresh-button';
import Logo from '@/components/logo';
import { LOG_STATS } from '@/lib/robots-log';
import { cn } from '@/lib/utils';

/**
 * Пульт команды агентов: кто кем управляет и что каждый сделал последним.
 *
 * Страница собрана под статический экспорт (GitHub Pages): данные лежат в
 * data/robots-log.json и читаются на этапе сборки, серверной части нет, поэтому
 * «Обновить» пока просто перезагружает документ.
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

const STATS = [
  { label: 'Агентов', value: LOG_STATS.agents, Icon: Bot },
  { label: 'Действий', value: LOG_STATS.actions, Icon: Activity },
  { label: 'Со сбоем', value: LOG_STATS.errors, Icon: TriangleAlert },
] as const;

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
        {/* Шапка страницы: сразу цифры, затем рабочая область — дашборд не
            нуждается в большом hero, его открывают за делом. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto w-full max-w-[1280px] px-5 pb-7 pt-9 sm:px-8 sm:pb-8 sm:pt-11">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
                  Внутренний пульт
                </p>
                <h1 className="mt-2 text-[30px] font-semibold leading-[1.05] tracking-[-1.4px] text-agentos-ink sm:text-[40px]">
                  Команда агентов
                </h1>                <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">
                  Supervisor раздаёт задачи, исполнители отчитываются. Слева — структура
                  подчинения, справа — что происходило в последние часы.
                </p>
              </div>

              {/* Три счётчика в ряд держатся только от sm: на 375px подпись
                  «СО СБОЕМ» с иконкой не влезает в треть строки, поэтому на
                  телефоне блок занимает всю ширину, а цифры делят её поровну. */}
              <dl className="grid w-full shrink-0 grid-cols-3 rounded-agentos border border-agentos-line bg-agentos-card sm:w-auto">
                {STATS.map((stat, index) => {
                  const Icon = stat.Icon;
                  return (
                    <div
                      key={stat.label}
                      className={cn(
                        'min-w-0 px-3 py-2.5 sm:px-5 sm:py-3',
                        index > 0 && 'border-l border-agentos-line',
                      )}
                    >
                      <dt className="flex items-center gap-1 whitespace-nowrap text-[9px] uppercase tracking-[0.06em] text-agentos-faint sm:gap-1.5 sm:text-[10px]">
                        <Icon size={10} strokeWidth={1.9} aria-hidden="true" className="shrink-0" />
                        {stat.label}
                      </dt>
                      <dd className="mt-1.5 text-[20px] font-semibold leading-none tracking-[-0.6px] text-agentos-ink sm:text-[22px]">
                        {stat.value}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </div>
        </section>

        <div className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-8 lg:py-8">
          {/* Дерево слева, лента справа. Дерево липнет к верхнему краю на
              широких экранах: лента длиннее, и без этого схема уезжала бы
              вверх, пока читаешь действия. */}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
            <div className="lg:sticky lg:top-5">
              <AgentsTree />
            </div>
            <LogsFeed />
          </div>
        </div>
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
