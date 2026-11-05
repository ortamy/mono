'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Link2,
  MessagesSquare,
  Pencil,
  Search,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { EducationDoc, EducationGroup, EducationSection } from '@/lib/education-types';
import {
  educationRawTerms,
  educationSearchTerms,
  educationSnippet,
  matchesEducationSection,
  normalizeEducationSearch,
} from '@/lib/education-search';
import { cn } from '@/lib/utils';
import { publicPath } from '@/lib/site';
import { useAdminI18n } from './i18n';

/**
 * Вкладка «Обучение»: слева материалы, сгруппированные по темам, справа
 * инструкция с поиском и аккордеонами.
 *
 * Контент приходит готовым из Server Component (`lib/education.ts` рендерит
 * markdown на этапе сборки), поэтому здесь нет ни запросов, ни `fs` — панель
 * работает в статическом экспорте так же, как на Render. `dangerouslySetInnerHTML`
 * безопасен: `markdownToHtml` экранирует весь HTML до вставки тегов.
 *
 * Навигация: `<select>` на мобильных (15+ материалов в строку не влезают) и
 * группы в сайдбаре на десктопе. Якорь `#education-panel-<section>` открывает
 * нужный материал и пункт: ссылкой можно поделиться, её копирует кнопка в
 * заголовке раскрытого аккордеона.
 */

const DOC_ICONS: Record<string, LucideIcon> = {
  troubleshooting: Wrench,
  'agent-setup': Settings,
  'service-local-dev': Settings,
  'service-supabase': Settings,
  'service-render': Settings,
  'service-telegram': MessagesSquare,
  'service-openrouter': Settings,
  'service-deepseek': Settings,
  'service-jev': Settings,
  'service-blockbee': Settings,
  'service-calendar': Settings,
  'service-metrika': Settings,
  'service-github-actions': Settings,
  'product-overview': BookOpen,
  'product-pricing': BookOpen,
  'product-admin': Settings,
  'sales-scripts': MessagesSquare,
};

const FALLBACK_ICON = BookOpen;

/**
 * Тот же вид URL, что у `lib/admin/client.ts`: basePath + слэш на конце.
 * Без слэша Next ответит 308 и только потом выполнит POST.
 */
const FEEDBACK_URL = `${publicPath('/api/admin/education/feedback')}/`;

/** Индекс поиска: один haystack на раздел, собирается один раз на монтирование. */
interface SearchEntry {
  doc: EducationDoc;
  section: EducationSection;
  haystack: string;
}

/** Совпадение требует все слова запроса: «ключ telegram» не разбрасывает выдачу. */
function findMatches(
  index: SearchEntry[],
  terms: string[],
): { doc: EducationDoc; section: EducationSection }[] {
  if (terms.length === 0) return [];

  return index
    .filter((entry) => matchesEducationSection(entry.haystack, terms))
    .map(({ doc, section }) => ({ doc, section }));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Подсветка слов запроса в сниппете. `split` с capturing group кладёт
 * совпадения на нечётные индексы — второго regex не нужно.
 */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const cleaned = terms.filter((term) => term.length >= 3).map(escapeRegExp);
  if (cleaned.length === 0) return <>{text}</>;

  const parts = text.split(new RegExp(`(${cleaned.join('|')})`, 'gi'));

  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded-[3px] bg-agentos-soft px-0.5 text-agentos-ink">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

/** `#education-panel-<id>` → `<id>`; остальные хеши игнорируем. */
function sectionIdFromHash(hash: string): string {
  const cleaned = hash.replace(/^#/, '');
  return cleaned.startsWith('education-panel-') ? cleaned.slice('education-panel-'.length) : '';
}

export default function EducationPanel({ groups }: { groups: EducationGroup[] }) {
  const { t } = useAdminI18n();
  const copy = t.education;

  const docs = useMemo(() => groups.flatMap((group) => group.docs), [groups]);
  const firstDoc = docs[0];

  const [activeSlug, setActiveSlug] = useState(firstDoc?.slug ?? '');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<string[]>(() =>
    firstDoc?.sections[0] ? [firstDoc.sections[0].id] : [],
  );
  const [copiedId, setCopiedId] = useState('');
  const copyTimer = useRef<number | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'sending' | 'sent' | 'error'>>({});
  const [commentFor, setCommentFor] = useState('');
  const [comment, setComment] = useState('');

  const searchIndex = useMemo<SearchEntry[]>(
    () =>
      docs.flatMap((doc) =>
        doc.sections.map((section) => ({
          doc,
          section,
          haystack: normalizeEducationSearch(
            `${section.title} ${section.text} ${doc.groupTitle} ${doc.tags.join(' ')}`,
          ),
        })),
      ),
    [docs],
  );

  const terms = useMemo(() => educationSearchTerms(query), [query]);
  const rawTerms = useMemo(() => educationRawTerms(query), [query]);
  const searching = terms.length > 0;
  const results = useMemo(() => findMatches(searchIndex, terms), [searchIndex, terms]);

  const activeDoc = docs.find((doc) => doc.slug === activeSlug) ?? firstDoc;
  const totalSections = docs.reduce((sum, doc) => sum + doc.sections.length, 0);

  const visibleItems: { doc: EducationDoc; section: EducationSection }[] = activeDoc
    ? searching
      ? results
      : activeDoc.sections.map((section) => ({ doc: activeDoc, section }))
    : [];

  // Deep link: открываем материал и пункт из хеша. Обработчик же ловит переходы
  // по ссылкам вида `#education-panel-…` внутри инструкций. setState — внутри
  // setTimeout, чтобы не нарушать правило react-hooks/set-state-in-effect.
  useEffect(() => {
    function applyHash() {
      const sectionId = sectionIdFromHash(window.location.hash);
      if (!sectionId) return;

      const target = docs.find((doc) => doc.sections.some((section) => section.id === sectionId));
      if (!target) return;

      setActiveSlug(target.slug);
      setOpenIds([sectionId]);
      window.setTimeout(() => {
        document.getElementById(`education-panel-${sectionId}`)?.scrollIntoView({ block: 'start' });
      }, 60);
    }

    const timer = window.setTimeout(applyHash, 0);
    window.addEventListener('hashchange', applyHash);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', applyHash);
    };
  }, [docs]);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  function selectDoc(slug: string) {
    setActiveSlug(slug);
    setQuery('');
    const doc = docs.find((item) => item.slug === slug);
    setOpenIds(doc?.sections[0] ? [doc.sections[0].id] : []);
  }

  function changeQuery(value: string) {
    setQuery(value);
    const nextTerms = educationSearchTerms(value);
    if (nextTerms.length === 0) {
      // Поиск очистили — возвращаем привычное состояние: первый пункт открыт.
      setOpenIds(activeDoc?.sections[0] ? [activeDoc.sections[0].id] : []);
      return;
    }
    // Найденное раскрываем сразу: иначе поиск выдаёт список заголовков, и
    // пользователь кликает каждый, чтобы понять, туда ли он попал.
    setOpenIds(findMatches(searchIndex, nextTerms).map(({ section }) => section.id));
  }

  function toggleSection(id: string) {
    setOpenIds((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }

  async function copySectionLink(sectionId: string) {
    const url = `${window.location.origin}${window.location.pathname}#education-panel-${sectionId}`;

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return;
    }

    setCopiedId(sectionId);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedId(''), 2000);
  }

  /**
   * Оценка раздела. Ошибка сети или 404 на статическом хостинге — честное
   * сообщение, а не «спасибо»: иначе ощущение, что отзыв учли, было бы ложным.
   */
  async function sendFeedback(
    doc: EducationDoc,
    section: EducationSection,
    helpful: boolean,
    text = '',
  ) {
    setFeedback((previous) => ({ ...previous, [section.id]: 'sending' }));

    try {
      const response = await fetch(FEEDBACK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          docSlug: doc.slug,
          sectionId: section.id,
          helpful,
          comment: text.trim() || undefined,
        }),
      });

      if (!response.ok) throw new Error(String(response.status));

      setFeedback((previous) => ({ ...previous, [section.id]: 'sent' }));
      setCommentFor('');
      setComment('');
    } catch {
      setFeedback((previous) => ({ ...previous, [section.id]: 'error' }));
    }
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

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav
          aria-label={copy.docsLabel}
          className="hidden min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto"
        >
          <p className="px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
            {copy.docsLabel}
          </p>
          {groups.map((group) => (
            <div key={group.id} className="min-w-0">
              <p className="px-1 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                {group.title}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.docs.map((doc) => {
                  const Icon = DOC_ICONS[doc.slug] ?? FALLBACK_ICON;
                  const isActive = !searching && doc.slug === activeDoc.slug;

                  return (
                    <button
                      key={doc.slug}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => selectDoc(doc.slug)}
                      title={doc.title}
                      className={cn(
                        'group flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[12.5px] transition-colors duration-200',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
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
                          isActive
                            ? 'text-agentos-ink'
                            : 'text-agentos-subtle group-hover:text-agentos-ink',
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{doc.navTitle}</span>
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
            </div>
          ))}
          <p className="px-1 text-[11px] leading-[1.6] text-agentos-subtle">{copy.sourceNote}</p>
        </nav>

        <div className="lg:hidden">
          <label htmlFor="admin-education-doc" className="sr-only">
            {copy.docsLabel}
          </label>
          <select
            id="admin-education-doc"
            value={activeDoc.slug}
            onChange={(event) => selectDoc(event.target.value)}
            className="h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          >
            {groups.map((group) => (
              <optgroup key={group.id} label={group.title}>
                {group.docs.map((doc) => (
                  <option key={doc.slug} value={doc.slug} title={doc.title}>
                    {doc.navTitle}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="mt-2 px-1 text-[11px] leading-[1.6] text-agentos-subtle">{copy.sourceNote}</p>
        </div>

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

            {!searching && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-agentos-subtle">
                <span>{activeDoc.groupTitle}</span>
                <span aria-hidden="true">·</span>
                <span>{copy.ownerLine(activeDoc.owner)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      activeDoc.reviewDue ? 'bg-agentos-down' : 'bg-agentos-up',
                    )}
                    aria-hidden="true"
                  />
                  {activeDoc.reviewDue || !activeDoc.reviewedLabel
                    ? copy.reviewDue
                    : copy.reviewedOn(activeDoc.reviewedLabel)}
                </span>
                <a
                  href={activeDoc.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={copy.editOnGitHubTitle}
                  className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-control text-[11px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <Pencil size={12} strokeWidth={1.7} aria-hidden="true" />
                  {copy.editOnGitHub}
                </a>
              </div>
            )}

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
                  className="h-10 w-full rounded-control border border-agentos-line bg-agentos-bg pl-9 pr-10 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 [&::-webkit-search-cancel-button]:appearance-none"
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
                {searching ? copy.results(results.length) : copy.sectionsCount(activeDoc.sections.length)}
              </p>
            </div>
          </div>

          {!searching && activeDoc.introHtml && (
            <div
              className="break-words border-b border-agentos-line px-4 py-4 text-[13px] sm:px-5 [&_blockquote:first-child]:mt-0 [&_p:first-child]:mt-0"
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
                    <h4 className="flex items-center gap-0">
                      <button
                        type="button"
                        id={`${panelId}-button`}
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => toggleSection(section.id)}
                        className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 text-left transition-colors duration-200 hover:bg-agentos-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-inset sm:px-5"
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
                            <span className="mt-0.5 block">
                              <span className="block text-[11px] text-agentos-subtle">
                                {doc.groupTitle === doc.title
                                  ? doc.title
                                  : `${doc.groupTitle} · ${doc.title}`}
                              </span>
                              <span className="mt-0.5 block text-[11.5px] leading-[1.5] text-agentos-muted">
                                <Highlight
                                  text={educationSnippet(section.text, rawTerms)}
                                  terms={rawTerms}
                                />
                              </span>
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

                      {open && (
                        <button
                          type="button"
                          onClick={() => void copySectionLink(section.id)}
                          aria-label={copy.copyLink}
                          title={copy.copyLink}
                          className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                        >
                          <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      )}

                      <span className="sr-only" role="status" aria-live="polite">
                        {copiedId === section.id ? copy.linkCopied : ''}
                      </span>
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
                        className="max-w-[720px] break-words [&_blockquote:first-child]:mt-0 [&_div:first-child]:mt-0 [&_h3:first-child]:mt-0 [&_h4:first-child]:mt-0 [&_ol:first-child]:mt-0 [&_p:first-child]:mt-0 [&_pre:first-child]:mt-0 [&_ul:first-child]:mt-0"
                        // Тот же markdownToHtml, что у блога и /docs: HTML внутри уже экранирован.
                        dangerouslySetInnerHTML={{ __html: section.html }}
                      />

                      <div className="mt-4 max-w-[720px] border-t border-agentos-line pt-3">
                        {feedback[section.id] === 'sent' ? (
                          <p className="text-[11px] leading-[1.5] text-agentos-subtle" role="status">
                            {copy.feedbackThanks}
                          </p>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] text-agentos-subtle">
                              {copy.feedbackQuestion}
                            </span>
                            <button
                              type="button"
                              disabled={feedback[section.id] === 'sending'}
                              onClick={() => void sendFeedback(doc, section, true)}
                              className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                            >
                              {copy.feedbackHelpful}
                            </button>
                            <button
                              type="button"
                              disabled={feedback[section.id] === 'sending'}
                              aria-expanded={commentFor === section.id}
                              onClick={() => {
                                setComment('');
                                setCommentFor(commentFor === section.id ? '' : section.id);
                              }}
                              className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                            >
                              {copy.feedbackNotHelpful}
                            </button>
                            {feedback[section.id] === 'error' && (
                              <span role="alert" className="text-[11px] text-agentos-down">
                                {copy.feedbackError}
                              </span>
                            )}
                          </div>
                        )}

                        {commentFor === section.id && feedback[section.id] !== 'sent' && (
                          <form
                            className="mt-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void sendFeedback(doc, section, false, comment);
                            }}
                          >
                            <label htmlFor={`${panelId}-comment`} className="sr-only">
                              {copy.feedbackCommentLabel}
                            </label>
                            <textarea
                              id={`${panelId}-comment`}
                              value={comment}
                              onChange={(event) => setComment(event.target.value)}
                              rows={2}
                              maxLength={1000}
                              placeholder={copy.feedbackCommentPlaceholder}
                              className="w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[12px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                            />
                            <div className="mt-2 flex justify-end">
                              <button
                                type="submit"
                                disabled={feedback[section.id] === 'sending'}
                                className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                              >
                                {copy.feedbackSend}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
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
