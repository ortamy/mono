'use client';

import { useRef, useState, type KeyboardEvent } from 'react';

import type { MarketplaceLang } from '@/components/marketplace/copy';
import { cn } from '@/lib/utils';

/**
 * «Сценарии по ролям» на главной — текстовый блок с табами.
 *
 * Зачем блок: главная продаёт каталог, но посетителю нужно узнать себя в
 * продукте за пару секунд. Три роли — маркетолог, SEO, основатель — получают
 * по одному-двум предложениям о том, как продукт закрывает их боль. Общий
 * сюжет один: сканер находит проблему, агент её исправляет.
 *
 * Это осознанно простой client-остров: ни каталога, ни запросов. Тексты лежат
 * в словаре рядом, чтобы RU и EN не разъезжались, а панель рендерится только
 * для выбранной роли — DOM не растёт вместе с числом сценариев.
 *
 * ARIA: настоящий `tablist` с roving tabIndex и стрелками (как в admin-панелях),
 * поэтому блок доступен с клавиатуры, а не только мышью.
 */
const COPY = {
  ru: {
    eyebrow: '/ Сценарии',
    title: 'Сканер находит — агент исправляет',
    lead: 'Один путь для каждой роли: находка, правка и отчёт в кабинете.',
    tablistLabel: 'Сценарии по ролям',
    tabs: [
      {
        id: 'marketers',
        label: 'Для маркетологов',
        kicker: 'Находка → правка',
        title: 'Контент есть, цитирования нет',
        text: 'Сканер показывает страницы, которые AI-поиск не цитирует, а агент переписывает заголовки, FAQ и разметку. Маркетолог получает готовую правку, а не список задач.',
      },
      {
        id: 'seo',
        label: 'Для SEO',
        kicker: 'Аудит → правка',
        title: 'Аудит и правки в одном месте',
        text: 'Аудит объясняет, какие сигналы мешают AI-краулерам, а агент вносит правки в семантику и JSON-LD. Диагностика и исправление не расходятся по разным подрядчикам.',
      },
      {
        id: 'founders',
        label: 'Для основателей',
        kicker: 'Потеря лида → правка',
        title: 'Сначала видно, где теряются лиды',
        text: 'Сканер находит провалы в видимости и обработке заявок, агент закрывает их и отчитывается в кабинете. Понятно, за что платите, ещё до подключения.',
      },
    ],
  },
  en: {
    eyebrow: '/ Scenarios',
    title: 'The scanner finds it, the agent fixes it',
    lead: 'One path for every role: finding, fix and report in the dashboard.',
    tablistLabel: 'Scenarios by role',
    tabs: [
      {
        id: 'marketers',
        label: 'For marketers',
        kicker: 'Finding → fix',
        title: 'Content exists, citations do not',
        text: 'The scanner shows pages AI search does not cite, and the agent rewrites headings, FAQ and markup. Marketers get a finished fix instead of another task list.',
      },
      {
        id: 'seo',
        label: 'For SEO',
        kicker: 'Audit → fix',
        title: 'Audit and fixes in one place',
        text: 'The audit explains which signals block AI crawlers, and the agent applies the semantic and JSON-LD fixes. Diagnosis and repair no longer sit with different vendors.',
      },
      {
        id: 'founders',
        label: 'For founders',
        kicker: 'Leak → fix',
        title: 'See where leads leak first',
        text: 'The scanner finds gaps in visibility and lead handling; the agent closes them and reports in the dashboard. You know what you pay for before you connect.',
      },
    ],
  },
} as const;

export default function RoleScenarios({ lang }: { lang: MarketplaceLang }) {
  const copy = COPY[lang];
  const [activeId, setActiveId] = useState<(typeof COPY)['ru']['tabs'][number]['id']>(
    copy.tabs[0].id,
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeIndex = copy.tabs.findIndex((tab) => tab.id === activeId);
  const current = copy.tabs[activeIndex] ?? copy.tabs[0];

  /**
   * Стрелки, Home и End переключают табы — требование ARIA для `tablist`.
   * Фокус ведём через ref, потому что неактивные кнопки выведены из порядка
   * Tab (roving tabIndex) и до них иначе не добраться.
   */
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = copy.tabs.length - 1;
    let next = activeIndex;

    if (event.key === 'ArrowRight') next = activeIndex === last ? 0 : activeIndex + 1;
    else if (event.key === 'ArrowLeft') next = activeIndex === 0 ? last : activeIndex - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;

    event.preventDefault();
    setActiveId(copy.tabs[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <section aria-labelledby="role-scenarios-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.eyebrow}</p>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="role-scenarios-title"
            className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
          >
            {copy.title}
          </h2>
          <p className="max-w-[420px] text-body leading-[1.65] text-agentos-muted">{copy.lead}</p>
        </div>

        <div
          role="tablist"
          aria-label={copy.tablistLabel}
          className="mt-8 inline-flex flex-wrap items-center gap-1 rounded-control border border-agentos-line bg-agentos-card p-1"
          onKeyDown={handleTabKeyDown}
        >
          {copy.tabs.map((tab, index) => {
            const isActive = tab.id === activeId;

            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={`role-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`role-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveId(tab.id)}
                className={cn(
                  'inline-flex h-9 items-center whitespace-nowrap rounded-control px-3.5 text-ui transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                  isActive
                    ? 'bg-agentos-ink text-agentos-inverseInk'
                    : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          id={`role-panel-${current.id}`}
          role="tabpanel"
          aria-labelledby={`role-tab-${current.id}`}
          tabIndex={0}
          className="mt-4 rounded-agentos border border-agentos-line bg-agentos-card p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink sm:p-8"
        >
          <p className="text-eyebrow uppercase text-agentos-subtle">{current.kicker}</p>
          <h3 className="mt-3 text-h3 text-agentos-ink">{current.title}</h3>
          <p className="mt-2 max-w-[620px] text-body leading-[1.65] text-agentos-muted">{current.text}</p>
        </div>
      </div>
    </section>
  );
}
