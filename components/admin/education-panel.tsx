'use client';

import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, MessagesSquare, Search, Settings, Wrench, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { EducationDoc, EducationSection } from '@/lib/education-types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Вкладка «Обучение»: слева материалы, справа инструкция с поиском и
 * аккордеонами.
 *
 * Контент приходит готовым из Server Component (`lib/education.ts` рендерит
 * markdown на этапе сборки), поэтому здесь нет ни запросов, ни `fs` — панель
 * работает в статическом экспорте так же, как на Render. `dangerouslySetInnerHTML`
 * безопасен: `markdownToHtml` экранирует весь HTML до вставки тегов.
 *
 * Состояние раскрытия — один массив id на все материалы: поиск раскрывает
 * найденное, переключение материала оставляет открытым первый пункт. Эффектов
 * нет: всё меняется в обработчиках, а не после рендера.
 */

const DOC_ICONS: Record<string, LucideIcon> = {
  troubleshooting: Wrench,
  'agent-setup': Settings,
  'sales-scripts': MessagesSquare,
};

const FALLBACK_ICON = BookOpen;

/** Регистр, «ё» и лишние пробелы не должны мешать поиску. */
function normalize(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Совпадение требует все слова запроса: «ключ telegram» не разбрасывает выдачу. */
function findMatches(docs: EducationDoc[], terms: string[]): { doc: EducationDoc; section: EducationSection }[] {
  if (terms.length === 0) return [];

  return docs.flatMap((doc) =>
    doc.sections
      .filter((section) => {
        const haystack = normalize(`${section.title} ${section.text}`);
        return terms.every((term) => haystack.includes(term));
      })
      .map((section) => ({ doc, section })),
  );
}

export default function EducationPanel({ docs }: { docs: EducationDoc[] }) {
  const { t } = useAdminI18n();
  const copy = t.education;

  const [activeSlug, setActiveSlug] = useState(docs[0]?.slug ?? '');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<string[]>(() =>
    docs[0]?.sections[0] ? [docs[0].sections[0].id] : [],
  );

  const terms = useMemo(() => normalize(query).split(' ').filter(Boolean), [query]);
  const searching = terms.length > 0;
  const results = useMemo(() => findMatches(docs, terms), [docs, terms]);

  const activeDoc = docs.find((doc) => doc.slug === activeSlug) ?? docs[0];
  const totalSections = docs.reduce((sum, doc) => sum + doc.sections.length, 0);

  const visibleItems: { doc: EducationDoc; section: EducationSection }[] = activeDoc
    ? searching
      ? results
      : activeDoc.sections.map((section) => ({ doc: activeDoc, section }))
    : [];

  function selectDoc(slug: string) {
    setActiveSlug(slug);
    setQuery('');
    const doc = docs.find((item) => item.slug === slug);
    setOpenIds(doc?.sections[0] ? [doc.sections[0].id] : []);
  }

  function changeQuery(value: string) {
    setQuery(value);
    const nextTerms = normalize(value).split(' ').filter(Boolean);
    if (nextTerms.length === 0) {
      // Поиск очистили — возвращаем привычное состояние: первый пункт открыт.
      setOpenIds(activeDoc.sections[0] ? [activeDoc.sections[0].id] : []);
      return;
    }
    // Найденное раскрываем сразу: иначе поиск выдаёт список заголовков, и
    // пользователь кликает каждый, чтобы понять, туда ли он попал.
    setOpenIds(findMatches(docs, nextTerms).map(({ section }) => section.id));
  }

  function toggleSection(id: string) {
    setOpenIds((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }

  if (!activeDoc) {
    return (
      <section aria-labelledby="admin-heading-education">
        <h2
          id="admin-heading-education"
          className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
        >
          {copy.heading}
        </h2>
        <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
          {copy.subtitle}
        </p>
        <div className="mt-4 rounded-agentos border border-agentos-line bg-agentos-card px-5 py-10 text-center">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-[420px] text-[12px] leading-[1.6] text-agentos-muted">
            {copy.emptyText}
          </p>
        </div>
      </section>
    );
  }

  const ActiveIcon = DOC_ICONS[activeDoc.slug] ?? FALLBACK_ICON;
  const HeadingIcon = searching ? Search : ActiveIcon;

  return (
    <section aria-labelledby="admin-heading-education">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-education"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          {copy.sectionsCount(totalSections)}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[232px_minmax(0,1fr)]">
        <nav
          aria-label={copy.docsLabel}
          className="flex min-w-0 flex-col gap-0 lg:sticky lg:top-4 lg:self-start"
        >
          <p className="px-1 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
            {copy.docsLabel}
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            {docs.map((doc) => {
              const Icon = DOC_ICONS[doc.slug] ?? FALLBACK_ICON;
              const isActive = !searching && doc.slug === activeDoc.slug;

              return (
                <button
                  key={doc.slug}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectDoc(doc.slug)}
                  className={cn(
                    'group flex shrink-0 items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[12.5px] transition-colors duration-200',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                    'lg:w-full lg:shrink',
                    isActive
                      ? 'bg-agentos-soft font-medium text-agentos-ink'
                      : 'text-agentos-muted hover:bg-agentos-soft/60 hover:text-agentos-ink',
                  )}
                >
                  <Icon
                    size={15}
                    strokeWidth={1.7}
                    aria-hidden="true"
                    className={cn(
                      'shrink-0 transition-colors duration-200',
                      isActive ? 'text-agentos-ink' : 'text-agentos-subtle group-hover:text-agentos-ink',
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">{doc.title}</span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[10.5px] tabular-nums',
                      isActive ? 'text-agentos-muted' : 'text-agentos-faint',
                    )}
                  >
                    {doc.sections.length}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 px-1 text-[11px] leading-[1.6] text-agentos-subtle">{copy.sourceNote}</p>
        </nav>

        <div className="min-w-0 rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="border-b border-agentos-line p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted"
                aria-hidden="true"
              >
                <HeadingIcon size={17} strokeWidth={1.7} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {searching ? copy.searchHeading : activeDoc.title}
                </h3>
                <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
                  {searching ? copy.searchHint : activeDoc.description}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="admin-education-search" className="sr-only">
                {copy.searchLabel}
              </label>
              <div className="relative">
                <Search
                  size={15}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-agentos-subtle"
                />
                <input
                  id="admin-education-search"
                  type="search"
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  placeholder={copy.searchPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full rounded-control border border-agentos-line bg-agentos-bg pl-9 pr-10 text-[13px] text-agentos-ink placeholder:text-agentos-faint focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 [&::-webkit-search-cancel-button]:appearance-none"
                />
                {searching && (
                  <button
                    type="button"
                    onClick={() => changeQuery('')}
                    aria-label={copy.clearSearch}
                    title={copy.clearSearch}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-control text-agentos-subtle transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-inset"
                  >
                    <X size={14} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-agentos-subtle" role="status" aria-live="polite">
                {searching
                  ? copy.results(results.length)
                  : copy.sectionsCount(activeDoc.sections.length)}
              </p>
            </div>
          </div>

          {!searching && activeDoc.introHtml && (
            <div
              className="border-b border-agentos-line px-4 py-4 text-[13px] sm:px-5 [&_blockquote:first-child]:mt-0 [&_p:first-child]:mt-0"
              // HTML собран markdownToHtml: исходный HTML экранирован, теги — наши.
              dangerouslySetInnerHTML={{ __html: activeDoc.introHtml }}
            />
          )}

          {visibleItems.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[13px] font-medium text-agentos-ink">{copy.noResultsTitle}</p>
              <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-[1.6] text-agentos-muted">
                {copy.noResultsText}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-agentos-line">
              {visibleItems.map(({ doc, section }, index) => {
                const open = openIds.includes(section.id);
                const panelId = `education-panel-${section.id}`;

                return (
                  <li key={section.id}>
                    <h4>
                      <button
                        type="button"
                        id={`${panelId}-button`}
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => toggleSection(section.id)}
                        className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors duration-200 hover:bg-agentos-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-inset sm:px-5"
                      >
                        <span
                          className="mt-0.5 flex h-5 shrink-0 items-center rounded-[4px] bg-agentos-soft px-1.5 font-mono text-[10.5px] tabular-nums text-agentos-subtle"
                          aria-hidden="true"
                        >
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-medium leading-[1.45] text-agentos-ink">
                            {section.title}
                          </span>
                          {searching && (
                            <span className="mt-0.5 block text-[11px] text-agentos-subtle">
                              {doc.title}
                            </span>
                          )}
                        </span>
                        <ChevronDown
                          size={15}
                          strokeWidth={1.8}
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 shrink-0 text-agentos-subtle transition-transform duration-200',
                            open && 'rotate-180',
                          )}
                        />
                      </button>
                    </h4>

                    {/* Панель остаётся в DOM (`hidden`), чтобы aria-controls
                        всегда указывал на существующий регион. */}
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={`${panelId}-button`}
                      hidden={!open}
                      className="px-4 pb-5 pt-1 sm:px-5"
                    >
                      <div
                        className="max-w-[720px] [&_blockquote:first-child]:mt-0 [&_div:first-child]:mt-0 [&_h3:first-child]:mt-0 [&_h4:first-child]:mt-0 [&_ol:first-child]:mt-0 [&_p:first-child]:mt-0 [&_pre:first-child]:mt-0 [&_ul:first-child]:mt-0"
                        // Тот же markdownToHtml, что у блога и /docs: HTML внутри уже экранирован.
                        dangerouslySetInnerHTML={{ __html: section.html }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
