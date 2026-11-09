'use client';

import {
  ChevronDown,
  CircleAlert,
  FileText,
  ListTodo,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchAdminBacklog } from '@/lib/admin/client';
import type { BacklogItemView, BacklogMeta, BacklogStatus } from '@/lib/backlog/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { BacklogDetail, BacklogDetailDialog } from './backlog/backlog-detail';
import {
  EMPTY_FILTERS,
  STATUS_ORDER,
  TAG_ORDER,
  TYPE_ORDER,
  countByStatus,
  countByTag,
  filterItems,
  formatDate,
  hasFilters,
  parseSearch,
  serializeSearch,
  type BacklogFilters,
} from './backlog/backlog-ui';

/**
 * «Бэклог»: master–detail по `docs/01-product/BACKLOG.md`.
 *
 * Данные приходят из `/api/admin/backlog`: массив пунктов с готовым `bodyHtml`,
 * `searchText` и метаданными. Клиент не парсит markdown и не переписывает
 * ссылки — это сделано на сервере. Здесь остаются только фильтры, URL и
 * компоновка.
 *
 * Состояние фильтров живёт в URL (`q`, `status`, `type`, `tag`, `item`).
 * `useSearchParams` сознательно не используется: админка статически
 * пререндерится, и хук потребовал бы Suspense-обёртку на всех вкладках.
 * Вместо него — `window.location` в эффекте и `history.replaceState`; для
 * админского экрана этого достаточно, а deep link и «назад» продолжают
 * работать.
 *
 * Загрузка ленивая: пока вкладка не открыта, запрос не уходит.
 */

type LoadMode = 'initial' | 'refresh';

const SKELETON_ROWS = Array.from({ length: 6 }, (_, index) => index);

function updatedLabel(value: string | undefined): string {
  return value ? formatDate(value) : '';
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export default function BacklogPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.backlog;

  const [items, setItems] = useState<BacklogItemView[]>([]);
  const [meta, setMeta] = useState<BacklogMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const loadedRef = useRef(false);

  const [filters, setFilters] = useState<BacklogFilters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<BacklogStatus, boolean>>({
    in_progress: false,
    todo: false,
    done: true,
    icebox: true,
  });
  const [isDesktop, setIsDesktop] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const autoSelectedRef = useRef(false);

  const load = useCallback(async (mode: LoadMode) => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');
    setUnavailable(false);

    const result = await fetchAdminBacklog();

    if (result.ok) {
      setItems(result.items);
      setMeta(result.meta);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setUnavailable(Boolean(result.unavailable));
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void load('initial');
  }, [active, load]);

  const writeUrl = useCallback(
    (next: BacklogFilters, nextItemId: string | null, mode: 'push' | 'replace' = 'replace') => {
      if (typeof window === 'undefined') return;
      const nextSearch = serializeSearch(window.location.search, next, nextItemId);
      const url = `${window.location.pathname}${nextSearch}`;
      if (mode === 'push') window.history.pushState(null, '', url);
      else window.history.replaceState(null, '', url);
    },
    [],
  );

  const applyFilters = useCallback(
    (next: BacklogFilters) => {
      setFilters(next);
      writeUrl(next, selectedId);
    },
    [selectedId, writeUrl],
  );

  const patchFilters = useCallback(
    (patch: Partial<BacklogFilters>) => {
      const next = { ...filters, ...patch };
      setFilters(next);
      writeUrl(next, selectedId);
    },
    [filters, selectedId, writeUrl],
  );

  const clearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    setSelectedId(null);
    writeUrl(EMPTY_FILTERS, null);
  }, [writeUrl]);

  const openItem = useCallback(
    (id: string) => {
      setSelectedId(id);
      writeUrl(filters, id, 'push');
    },
    [filters, writeUrl],
  );

  const closeItem = useCallback(() => {
    setSelectedId(null);
    writeUrl(filters, null, 'replace');
  }, [filters, writeUrl]);

  // URL → состояние на монтировании и при «назад/вперёд».
  useEffect(() => {
    const apply = () => {
      const parsed = parseSearch(window.location.search);
      setFilters(parsed.filters);
      setSelectedId(parsed.itemId);
    };

    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const filtered = useMemo(() => filterItems(items, filters), [items, filters]);
  const statusCounts = useMemo(() => countByStatus(items, filters), [items, filters]);
  const tagCounts = useMemo(() => countByTag(items, filters), [items, filters]);
  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );
  const grouped = useMemo(
    () =>
      STATUS_ORDER.map((status) => ({
        status,
        items: filtered.filter((item) => item.status === status),
      })).filter((group) => group.items.length > 0),
    [filtered],
  );

  const isFiltering = hasFilters(filters);

  // Если выбранный пункт выпал из фильтра, на десктопе показываем первый
  // результат, а на мобильном просто закрываем деталь. «Призрака» не оставляем.
  useEffect(() => {
    if (!selectedId || items.length === 0) return;
    if (filtered.some((item) => item.id === selectedId)) return;

    const first = isDesktop ? grouped[0]?.items[0] : null;
    const timer = setTimeout(() => {
      if (first) {
        setSelectedId(first.id);
        writeUrl(filters, first.id);
        return;
      }

      setSelectedId(null);
      writeUrl(filters, null);
    }, 0);
    return () => clearTimeout(timer);
  }, [filtered, filters, grouped, isDesktop, items.length, selectedId, writeUrl]);

  // На десктопе показываем первый пункт, чтобы правая колонка не пустовала.
  // Делаем это один раз, а не на каждый фильтр: иначе закрыть деталь нельзя.
  useEffect(() => {
    if (autoSelectedRef.current || !isDesktop || items.length === 0) return;
    if (selectedId) {
      autoSelectedRef.current = true;
      return;
    }

    const first = grouped[0]?.items[0];
    if (!first) return;

    const timer = setTimeout(() => {
      autoSelectedRef.current = true;
      setSelectedId(first.id);
      writeUrl(filters, first.id);
    }, 0);
    return () => clearTimeout(timer);
  }, [filters, grouped, isDesktop, items.length, selectedId, writeUrl]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === '/' && !isTypingTarget(event.target)) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (event.key !== 'Escape') return;

      if (document.activeElement === searchRef.current) {
        if (filters.q) patchFilters({ q: '' });
        else searchRef.current?.blur();
        return;
      }

      if (selectedId) closeItem();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeItem, filters.q, patchFilters, selectedId]);

  const toggleTag = (tag: (typeof TAG_ORDER)[number]) => {
    const nextTags = filters.tags.includes(tag)
      ? filters.tags.filter((item) => item !== tag)
      : [...filters.tags, tag];
    applyFilters({ ...filters, tags: nextTags });
  };

  const toggleGroup = (status: BacklogStatus) => {
    setCollapsed((current) => ({ ...current, [status]: !current[status] }));
  };

  const canReset = isFiltering;
  const updated = updatedLabel(meta?.updatedAt);

  return (
    <section aria-labelledby="admin-heading-backlog">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-backlog"
            className="text-lead font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-caption leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
          {meta && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-agentos-subtle">
              <span className="tabular-nums">{copy.totalCount(meta.total)}</span>
              {updated && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {copy.updated} {updated}
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href="/admin/docs#01-product/BACKLOG"
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <FileText size={13} strokeWidth={1.7} aria-hidden="true" />
            {copy.detail.source}
          </a>
          <button
            type="button"
            onClick={() => {
              loadedRef.current = true;
              void load('refresh');
            }}
            disabled={refreshing || loading}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-caption leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {unavailable ? copy.unavailable : copy.states.errorTitle}
          </span>
          <button
            type="button"
            onClick={() => void load('initial')}
            className="whitespace-nowrap rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {meta && meta.warnings.length > 0 && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-4 py-3 text-caption leading-[1.55] text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {copy.warning(meta.warnings.length)}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[360px]">
          <Search
            size={14}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            onChange={(event) => patchFilters({ q: event.target.value })}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchLabel}
            className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-8 pr-8 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          />
          {filters.q && (
            <button
              type="button"
              onClick={() => patchFilters({ q: '' })}
              aria-label={copy.clearSearch}
              className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <X size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="relative">
          <label htmlFor="backlog-type" className="sr-only">
            {copy.typeLabel}
          </label>
          <select
            id="backlog-type"
            value={filters.type}
            onChange={(event) => applyFilters({ ...filters, type: event.target.value as BacklogFilters['type'] })}
            className="h-9 appearance-none rounded-control border border-agentos-line bg-agentos-card pl-2.5 pr-8 text-small text-agentos-ink focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <option value="all">
              {copy.typeLabel}: {copy.all}
            </option>
            {TYPE_ORDER.map((type) => (
              <option key={type} value={type}>
                {copy.type[type]}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            strokeWidth={1.8}
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-agentos-subtle"
            aria-hidden="true"
          />
        </div>

        {isFiltering && (
          <p className="text-meta text-agentos-subtle" aria-live="polite">
            {copy.resultCount(filtered.length)}
          </p>
        )}

        {canReset && (
          <button
            type="button"
            onClick={clearFilters}
            className="ml-auto text-meta font-medium text-agentos-muted underline underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.states.reset}
          </button>
        )}
      </div>

      <div className="mb-3 flex items-center gap-4 overflow-x-auto border-b border-agentos-line">
        <button
          type="button"
          aria-pressed={filters.status === 'all'}
          onClick={() => applyFilters({ ...filters, status: 'all' })}
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
            filters.status === 'all'
              ? 'border-agentos-ink text-agentos-ink'
              : 'border-transparent text-agentos-muted hover:text-agentos-ink',
          )}
        >
          {copy.all}
          <span className="font-mono text-meta tabular-nums text-agentos-subtle">{statusCounts.all}</span>
        </button>
        {STATUS_ORDER.map((status) => {
          const count = statusCounts[status];
          const disabled = count === 0 && filters.status !== status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={filters.status === status}
              disabled={disabled}
              onClick={() => applyFilters({ ...filters, status })}
              className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                filters.status === status
                  ? 'border-agentos-ink text-agentos-ink'
                  : 'border-transparent text-agentos-muted hover:text-agentos-ink',
                disabled && 'cursor-default opacity-40',
              )}
            >
              {copy.status[status]}
              <span className="font-mono text-meta tabular-nums text-agentos-subtle">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="mb-5 flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          aria-pressed={filters.tags.length === 0}
          onClick={() => applyFilters({ ...filters, tags: [] })}
          className={cn(
            'inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 text-meta font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
            filters.tags.length === 0
              ? 'border-agentos-line bg-agentos-soft text-agentos-ink'
              : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
          )}
        >
          {copy.all}
        </button>
        {TAG_ORDER.map((tag) => {
          const count = tagCounts[tag];
          const selected = filters.tags.includes(tag);
          if (count === 0 && !selected) return null;
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleTag(tag)}
              className={cn(
                'inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-meta font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                selected
                  ? 'border-agentos-line bg-agentos-soft text-agentos-ink'
                  : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {copy.tags[tag]}
              <span className="font-mono text-meta tabular-nums text-agentos-subtle">{count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] xl:gap-8">
          <div className="space-y-2">
            {SKELETON_ROWS.map((row) => (
              <div
                key={row}
                className="h-16 rounded-control border border-agentos-line bg-agentos-card motion-safe:animate-pulse"
              />
            ))}
          </div>
          <div className="hidden h-64 rounded-agentos border border-agentos-line bg-agentos-card motion-safe:animate-pulse xl:block" />
        </div>
      ) : error ? (
        <div className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8">
          <CircleAlert size={17} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
          <p className="text-small leading-[1.6] text-agentos-muted">
            {unavailable ? copy.unavailable : copy.states.errorTitle}
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8">
          <ListTodo size={17} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-muted" aria-hidden="true" />
          <div>
            <p className="text-small leading-[1.6] text-agentos-muted">{copy.empty}</p>
            <p className="mt-1 text-meta text-agentos-subtle">{copy.states.emptyHint}</p>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8">
          <SearchX size={17} strokeWidth={1.7} className="text-agentos-muted" aria-hidden="true" />
          <p className="text-small leading-[1.6] text-agentos-muted">{copy.states.noResults}</p>
          <button
            type="button"
            onClick={clearFilters}
            className="text-meta font-medium text-agentos-muted underline underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.states.reset}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] xl:gap-8">
          <div className="min-w-0 xl:border-r xl:border-agentos-line xl:pr-6">
            {grouped.map((group) => {
              const expanded = isFiltering || !collapsed[group.status];
              return (
                <section key={group.status} className="mb-4 last:mb-0" aria-label={copy.status[group.status]}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => {
                      if (!isFiltering) toggleGroup(group.status);
                    }}
                    className="flex w-full items-center gap-2 border-b border-agentos-line py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    <span className="text-meta font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                      {copy.status[group.status]}
                    </span>
                    <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                      {group.items.length}
                    </span>
                    <ChevronDown
                      size={14}
                      strokeWidth={1.9}
                      aria-hidden="true"
                      className={cn(
                        'ml-auto text-agentos-subtle transition-transform duration-150',
                        expanded && 'rotate-180',
                      )}
                    />
                  </button>

                  {expanded && (
                    <ul className="mt-1">
                      {group.items.map((item) => {
                        const selected = item.id === selectedId;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-current={selected ? 'true' : undefined}
                              onClick={() => openItem(item.id)}
                              className={cn(
                                'group relative flex w-full flex-col gap-1 border-l-2 py-2.5 pl-3 pr-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                                selected
                                  ? 'border-agentos-ink bg-agentos-soft'
                                  : 'border-transparent hover:bg-agentos-soft',
                              )}
                            >
                              <span className="flex items-start gap-2">
                                <span
                                  className={cn(
                                    'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                                    item.status === 'done'
                                      ? 'bg-agentos-up'
                                      : item.status === 'in_progress'
                                        ? 'bg-agentos-warn'
                                        : item.status === 'icebox'
                                          ? 'border border-agentos-faint bg-agentos-bg'
                                          : 'bg-agentos-faint',
                                  )}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0">
                                  <span className="block text-ui font-semibold leading-[1.4] text-agentos-ink">
                                    {item.title}
                                  </span>
                                  <span className="mt-0.5 line-clamp-1 text-caption leading-[1.5] text-agentos-muted">
                                    {item.summary}
                                  </span>
                                </span>
                              </span>

                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-3.5 text-meta text-agentos-subtle">
                                <span>{copy.type[item.type]}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{item.priority}</span>
                                {item.tags.slice(0, 2).map((tag) => (
                                  <span key={tag} className="text-agentos-muted">
                                    {copy.tags[tag]}
                                  </span>
                                ))}
                                {item.tags.length > 2 && (
                                  <span className="text-agentos-subtle">+{item.tags.length - 2}</span>
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          <div className="hidden min-w-0 xl:block">
            {selectedItem ? (
              <BacklogDetail item={selectedItem} copy={copy} />
            ) : (
              <div className="flex min-h-72 flex-col items-center justify-center rounded-agentos border border-dashed border-agentos-line px-6 py-10 text-center">
                <ListTodo size={18} strokeWidth={1.7} className="text-agentos-muted" aria-hidden="true" />
                <p className="mt-3 text-small font-medium text-agentos-ink">{copy.detail.selectItem}</p>
                <p className="mt-1 text-meta text-agentos-muted">{copy.detail.selectHint}</p>
              </div>
            )}
          </div>
        </div>
      )}

      <BacklogDetailDialog item={isDesktop ? null : selectedItem} copy={copy} onClose={closeItem} />
    </section>
  );
}
