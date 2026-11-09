'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search } from 'lucide-react';

import ProductIcon from '@/components/marketplace/product-icon';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { CatalogProductDto, CatalogResponse } from '@/lib/marketplace/api-types';
import { filterProducts, formatUsd, lowestPrice, normalizeQuery } from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Поиск по агентам в hero главной.
 *
 * Главное действие первого экрана: пока человек печатает, под полем
 * раскрывается дропдаун с подходящими агентами из публичного каталога. Клик по
 * подсказке ведёт на карточку агента, Enter и кнопка «Найти» — в каталог с
 * `?q=`: `/agents?q=аудит` (`/en/agents?q=audit`). Так поиск из первого экрана
 * продолжается на странице каталога, а не остаётся декоративным полем.
 *
 * Данные — `GET /api/marketplace/catalog/`: витрина не импортирует seed и не
 * показывает товар, который сервер уже не продаёт. Запрос идёт один раз на
 * монтирование; фильтрация локальная — каталог это десятки карточек, и
 * серверный round-trip на каждое нажатие клавиши был бы лишним.
 *
 * Доступность: поле — `combobox` с `aria-expanded`/`aria-controls`/
 * `aria-activedescendant`, список — `listbox`, стрелки двигают подсветку,
 * Escape закрывает. Ссылки в списке остаются обычными `<Link>`: по ним можно
 * пройти табом, а Enter в поле без подсветки отправляет запрос в каталог.
 *
 * Без JS форма остаётся обычным GET-запросом на каталог (`action` + `name="q"`),
 * поэтому поиск не превращается в мёртвую кнопку. Подписи — только из
 * `copy.ts`: в EN-версии страницы нет русского текста.
 */

const MAX_RESULTS = 6;

/** Сколько ждать каталог, прежде чем показать «ничего не найдено». */
const CATALOG_TIMEOUT_MS = 4000;

function catalogPath(lang: MarketplaceLang): string {
  return lang === 'en' ? '/en/agents' : '/agents';
}

function detailHref(lang: MarketplaceLang, product: CatalogProductDto): string {
  const base = lang === 'en' ? '/en' : '';
  if (product.kind === 'bundle') return `${base}/bundles/${product.slug}`;
  if (product.kind === 'subscription') return `${base}/pricing`;
  return `${base}/agents/${product.slug}`;
}

function kindLabel(product: CatalogProductDto, copy: ReturnType<typeof marketplaceCopy>): string {
  if (product.kind === 'subscription') return copy.card.subscription;
  if (product.kind === 'bundle') return copy.card.badgeBundle;
  return copy.catalog.categories[product.category] ?? product.category;
}

function priceLabel(product: CatalogProductDto, copy: ReturnType<typeof marketplaceCopy>): string {
  const price = lowestPrice(product);
  if (price === null) return copy.card.onRequest;
  if (product.kind === 'subscription') return `${formatUsd(price)}${copy.card.perMonth}`;
  return `${copy.card.from} ${formatUsd(price)}`;
}

export default function AgentSearch({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const submitIntent = useRef<'search' | null>(null);

  const [products, setProducts] = useState<CatalogProductDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const inputId = useId();
  const listId = useId();
  const hintId = useId();

  const matches = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];

    // `filterProducts` ищет по названию, описанию и слогу категории (`audit`),
    // но не по её локализованной подписи. Без второго прохода запрос «аудит» не
    // находил AX-дизайнера, хотя карточка подписана «Аудит». Дедуп по id
    // сохраняет порядок каталога: прямые совпадения идут первыми.
    const normalized = normalizeQuery(trimmed);
    const direct = filterProducts(products, { query: trimmed, category: null });
    const byCategory = products.filter((product) => {
      const label = copy.catalog.categories[product.category] ?? product.category;
      return normalizeQuery(label).includes(normalized);
    });

    const seen = new Set<string>();
    return [...direct, ...byCategory]
      .filter((product) => {
        if (seen.has(product.id)) return false;
        seen.add(product.id);
        return true;
      })
      .slice(0, MAX_RESULTS);
  }, [products, query, copy]);

  const showPanel = open && query.trim().length > 0;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
    let alive = true;

    fetch('/api/marketplace/catalog/', {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
      .then((response) => (response.ok ? (response.json() as Promise<CatalogResponse>) : null))
      .then((payload) => {
        if (!alive) return;
        if (!payload?.ok || !Array.isArray(payload.products)) {
          setStatus('error');
          return;
        }
        setProducts(payload.products);
        setStatus('ready');
      })
      .catch((error) => {
        // Abort на размонтировании — не ошибка каталога; abort по таймауту — ошибка.
        if (!alive) return;
        if (error instanceof DOMException && error.name === 'AbortError') {
          setStatus('error');
          return;
        }
        setStatus('error');
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const root = rootRef.current;
      if (!root || !(event.target instanceof Node) || root.contains(event.target)) return;
      setOpen(false);
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  function goToSearch() {
    const trimmed = query.trim();
    const path = catalogPath(lang);
    router.push(trimmed ? `${path}?q=${encodeURIComponent(trimmed)}` : path);
    setOpen(false);
  }

  function goToProduct(product: CatalogProductDto) {
    router.push(detailHref(lang, product));
    setOpen(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Кнопка «Найти» всегда открывает выдачу в каталоге; Enter выбирает
    // подсвеченную стрелками подсказку, а без подсветки — тоже ищет по каталогу.
    const fromButton = submitIntent.current === 'search';
    submitIntent.current = null;

    const selected = !fromButton && active >= 0 ? matches[active] : null;
    if (selected) {
      goToProduct(selected);
      return;
    }
    goToSearch();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (matches.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((current) => {
        const next = event.key === 'ArrowDown' ? current + 1 : current - 1;
        if (next < 0) return matches.length - 1;
        return next >= matches.length ? 0 : next;
      });
      return;
    }

    if (event.key === 'Enter' && active >= 0 && matches[active]) {
      event.preventDefault();
      goToProduct(matches[active]);
    }
  }

  const activeOptionId =
    active >= 0 && matches[active] ? `${listId}-${matches[active].slug}` : undefined;

  return (
    <div
      ref={rootRef}
      className="relative w-full max-w-[760px]"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form
        role="search"
        action={catalogPath(lang)}
        method="get"
        onSubmit={handleSubmit}
        aria-label={copy.hero.search.label}
        className="w-full"
      >
        <label htmlFor={inputId} className="sr-only">
          {copy.hero.search.label}
        </label>

        <div className="flex flex-col gap-1.5 rounded-agentos border border-agentos-line bg-agentos-card p-1.5 transition-colors focus-within:border-agentos-ink sm:flex-row sm:items-center sm:p-2">
          <div className="flex h-12 min-w-0 flex-1 items-center gap-3 px-3 sm:h-14">
            <Search size={20} strokeWidth={1.8} className="shrink-0 text-agentos-subtle" aria-hidden="true" />
            <input
              id={inputId}
              name="q"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setActive(-1);
              }}
              onFocus={() => {
                if (query.trim()) setOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder={copy.hero.search.placeholder}
              autoComplete="off"
              enterKeyHint="search"
              spellCheck={false}
              role="combobox"
              aria-expanded={showPanel}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeOptionId}
              aria-describedby={hintId}
              className="h-full w-full min-w-0 bg-transparent text-body-lg text-agentos-ink outline-none placeholder:text-agentos-subtle [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none sm:text-lead"
            />
          </div>

          <button
            type="submit"
            onClick={() => {
              submitIntent.current = 'search';
            }}
            className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-ui font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg sm:h-14 sm:w-auto sm:px-7 sm:text-body"
          >
            {copy.hero.search.submit}
            <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>
      </form>

      {/* Экранный счётчик: число подсказок озвучивается, а не только рисуется. */}
      <p className="sr-only" aria-live="polite">
        {showPanel && status === 'ready' ? copy.catalog.resultCount(matches.length, products.length) : ''}
      </p>

      {showPanel && (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-3 py-2">
            <span className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
              {copy.hero.search.suggestions}
            </span>
            <span className="text-meta tabular-nums text-agentos-subtle">
              {status === 'ready' ? copy.catalog.resultCount(matches.length, products.length) : ''}
            </span>
          </div>

          <ul id={listId} role="listbox" aria-label={copy.hero.search.suggestions} className="max-h-[360px] overflow-y-auto p-1">
            {status === 'loading' && (
              <li className="px-3 py-3 text-small text-agentos-muted">{copy.catalog.loading}</li>
            )}

            {status !== 'loading' && matches.length === 0 && (
              <li className="px-3 py-3 text-small text-agentos-muted">{copy.hero.search.empty}</li>
            )}

            {matches.map((product, index) => {
              const text = product.copy[lang] ?? product.copy.ru;
              const selected = index === active;

              return (
                <li key={product.id} role="none">
                  <Link
                    id={`${listId}-${product.slug}`}
                    href={detailHref(lang, product)}
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => setOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-control px-2.5 py-2.5 transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                      selected ? 'bg-agentos-soft' : 'hover:bg-agentos-soft',
                    )}
                  >
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                      <ProductIcon icon={product.icon} category={product.category} size={16} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-ui font-medium text-agentos-ink">{text.name}</span>
                        <span className="flex-none text-meta uppercase tracking-[0.06em] text-agentos-subtle">
                          {kindLabel(product, copy)}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-caption text-agentos-muted">{text.summary}</span>
                    </span>

                    <span className="flex-none text-caption font-medium tabular-nums text-agentos-ink">
                      {priceLabel(product, copy)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <Link
            href={query.trim() ? `${catalogPath(lang)}?q=${encodeURIComponent(query.trim())}` : catalogPath(lang)}
            onClick={() => setOpen(false)}
            className="flex items-center justify-between gap-3 border-t border-agentos-line px-3 py-2.5 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
          >
            {copy.hero.search.all}
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-caption text-agentos-subtle">
        <span>{copy.hero.search.quickLabel}:</span>
        {copy.hero.search.quick.map((item) => (
          <Link
            key={item}
            href={`${catalogPath(lang)}?q=${encodeURIComponent(item)}`}
            className="rounded-[2px] text-agentos-muted underline decoration-agentos-line underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
          >
            {item}
          </Link>
        ))}
      </div>

      <p id={hintId} className="mt-2 text-center text-caption text-agentos-subtle">
        {copy.hero.search.hint}
      </p>
    </div>
  );
}
