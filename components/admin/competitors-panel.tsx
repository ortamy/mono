'use client';

/**
 * Вкладка «Конкуренты»: сетка карточек, фильтры и добавление.
 *
 * Панель загружается один раз при первом открытии (как AEO-Агент в «Агентах»),
 * а дальше сама опрашивает список, пока есть активные прогоны. Опрос списка, а
 * не отдельных карточек: конкурентов до 50, один запрос дешевле N запросов.
 *
 * После добавления карточка сразу появляется в состоянии «В работе»: прогон
 * уже поставлен в `after()` на сервере, поэтому первый опрос начнётся через
 * две секунды, а не после ручного обновления.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Radar, Search } from 'lucide-react';

import { fetchAdminCompetitors, runAdminCompetitor } from '@/lib/admin/client';
import type { CompetitorCard as CompetitorCardData } from '@/lib/competitors/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from './i18n';
import CompetitorAddModal from './competitors/competitor-add-modal';
import CompetitorCard from './competitors/competitor-card';

const POLL_INTERVAL_MS = 3_000;

type FilterId = 'all' | 'active' | 'running' | 'archived';

function isBusy(card: CompetitorCardData): boolean {
  const status = card.latest?.status;
  return status === 'pending' || status === 'running';
}

export default function CompetitorsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const copy = t.competitors;

  const [cards, setCards] = useState<CompetitorCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const loadedRef = useRef(false);

  const load = useCallback(async (cancelled: () => boolean) => {
    const result = await fetchAdminCompetitors();
    if (cancelled()) return false;

    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      setLoadedOnce(true);
      return false;
    }

    setCards(result.competitors);
    setError('');
    setLoading(false);
    setLoadedOnce(true);
    loadedRef.current = true;
    return result.competitors.some(isBusy);
  }, []);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (!loadedRef.current) setLoading(true);

    async function tick() {
      const busy = await load(() => cancelled);
      if (!cancelled && busy) timer = setTimeout(tick, POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, load, reloadToken]);

  const counts = useMemo(() => {
    const running = cards.filter(isBusy).length;
    const archived = cards.filter((card) => card.competitor.status === 'archived').length;
    const active = cards.filter(
      (card) => card.competitor.status === 'active' && !isBusy(card),
    ).length;
    return { all: cards.length, active, running, archived };
  }, [cards]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return cards.filter((card) => {
      const status = card.competitor.status;
      const busy = isBusy(card);
      if (filter === 'running' && !busy) return false;
      if (filter === 'archived' && status !== 'archived') return false;
      if (filter === 'active' && (status !== 'active' || busy)) return false;

      if (!needle) return true;
      return (
        card.competitor.name.toLowerCase().includes(needle) ||
        card.competitor.origin.toLowerCase().includes(needle) ||
        card.competitor.segment.toLowerCase().includes(needle)
      );
    });
  }, [cards, filter, query]);

  const runNow = useCallback(
    async (competitorId: string) => {
      setLaunchingId(competitorId);
      setError('');
      try {
        const result = await runAdminCompetitor(competitorId, lang);
        if (result.ok) {
          setCards((previous) =>
            previous.map((card) =>
              card.competitor.id === competitorId
                ? {
                    ...card,
                    latest: {
                      id: result.runId,
                      competitorId,
                      status: 'pending',
                      reportLang: lang,
                      score: card.latest?.score ?? null,
                      band: card.latest?.band ?? null,
                      takeawaysCount: card.latest?.takeawaysCount ?? 0,
                      progress: { phase: 'fetch', done: 0, total: 2 },
                      attempts: 0,
                      startedAt: null,
                      createdAt: new Date().toISOString(),
                      completedAt: null,
                      errorCode: null,
                      errorMessage: null,
                    },
                  }
                : card,
            ),
          );
          setReloadToken((value) => value + 1);
        } else {
          // 409 «уже идёт» — не ошибка: просто перечитываем активную строку.
          if (result.code === 'RUN_IN_PROGRESS') setReloadToken((value) => value + 1);
          else setError(result.error);
        }
      } finally {
        setLaunchingId(null);
      }
    },
    [lang],
  );

  const filters: Array<{ id: FilterId; label: string; count: number }> = [
    { id: 'all', label: copy.filters.all, count: counts.all },
    { id: 'active', label: copy.filters.active, count: counts.active },
    { id: 'running', label: copy.filters.running, count: counts.running },
    { id: 'archived', label: copy.filters.archived, count: counts.archived },
  ];

  return (
    <section aria-labelledby="admin-heading-competitors">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-competitors"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
            {counts.all}
          </span>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
            {copy.add}
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={copy.heading}
          className="flex flex-wrap items-center gap-1.5"
        >
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-meta transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                filter === item.id
                  ? 'border-agentos-ink/20 bg-agentos-soft font-medium text-agentos-ink'
                  : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft',
              )}
            >
              {item.label}
              <span className="tabular-nums text-agentos-subtle">{item.count}</span>
            </button>
          ))}
        </div>

        <label className="relative ml-auto min-w-[180px] max-w-[260px] flex-1">
          <span className="sr-only">{copy.searchLabel}</span>
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={copy.searchPlaceholder}
            className="h-8 w-full rounded-control border border-agentos-line bg-agentos-card pl-8 pr-3 text-meta text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          />
        </label>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-small text-agentos-downText"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadToken((value) => value + 1)}
            className="rounded-control border border-agentos-downLine px-2 py-0.5 text-meta hover:bg-agentos-downText/10"
          >
            {copy.retry}
          </button>
        </div>
      ) : null}

      {loading && !loadedOnce ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="animate-pulse rounded-[8px] border border-agentos-line bg-agentos-card p-4"
            >
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-control bg-agentos-soft" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-3 w-1/2 rounded bg-agentos-soft" />
                  <div className="h-2.5 w-2/3 rounded bg-agentos-soft" />
                </div>
              </div>
              <div className="mt-4 h-2.5 w-full rounded bg-agentos-soft" />
              <div className="mt-2 h-2.5 w-3/4 rounded bg-agentos-soft" />
              <div className="mt-4 h-9 w-full rounded-control bg-agentos-soft" />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !error && cards.length === 0 ? (
        <div className="rounded-agentos border border-dashed border-agentos-line bg-agentos-card p-8 text-center">
          <span
            className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-agentos-muted"
            aria-hidden="true"
          >
            <Radar size={18} />
          </span>
          <p className="mt-3 text-small font-medium text-agentos-ink">{copy.empty}</p>
          <p className="mx-auto mt-1 max-w-[420px] text-meta text-agentos-muted">{copy.emptyHint}</p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
            {copy.add}
          </button>
        </div>
      ) : null}

      {!loading && !error && cards.length > 0 && filtered.length === 0 ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 text-center">
          <p className="text-small text-agentos-muted">{copy.emptyFiltered}</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
            className="mt-2 text-meta text-agentos-ink underline underline-offset-2"
          >
            {copy.filters.all}
          </button>
        </div>
      ) : null}

      {filtered.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((card) => (
            <CompetitorCard
              key={card.competitor.id}
              card={card}
              launching={launchingId === card.competitor.id}
              onRun={(id) => void runNow(id)}
            />
          ))}
        </div>
      ) : null}

      <CompetitorAddModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => {
          setFilter('all');
          setQuery('');
          setReloadToken((value) => value + 1);
        }}
      />
    </section>
  );
}
