'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { MarketplaceProductCard } from '@/components/marketplace/product-card';
import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type {
  CatalogProductDto,
  CatalogResponse,
  CheckoutMethodsDto,
} from '@/lib/marketplace/api-types';
import {
  CATALOG_SORTS,
  categoryOptions,
  filterAndSort,
  type CatalogSort,
} from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Каталог агентов: поиск, категории, сортировка и сетка карточек.
 *
 * Данные приходят ТОЛЬКО из `GET /api/marketplace/catalog`: витрина не читает
 * БД и не импортирует seed, иначе показывала бы товары, которые сервер уже не
 * продаёт (draft/архив). Пока ответ не пришёл — скелетоны, при ошибке — текст и
 * кнопка «Повторить», при пустом каталоге — лист ожидания: пустой магазин не
 * должен выглядеть сломанным.
 *
 * Состояния объявлены через `aria-live`: число результатов и «ничего не
 * найдено» озвучиваются, а не только рисуются (RULES §6).
 *
 * Запрос фильтруется на клиенте: каталог — десятки товаров, и серверный поиск
 * дал бы лишний round-trip на каждое нажатие клавиши.
 *
 * `?q=` — общий контракт с hero: `MarketplaceHeroSearch` кладёт запрос в URL,
 * этот компонент читает его и подставляет в поле. Так поиск из первого экрана
 * фильтрует карточки ниже, ссылка на выдачу пересылается, а «назад/вперёд»
 * возвращают прошлый запрос. Набранный в самой панели текст остаётся локальным
 * (иначе URL менялся бы на каждое нажатие клавиши и тянул RSC-навигацию).
 *
 * Каталог — одна сетка: «рекомендуемые» больше не выносятся отдельной полкой,
 * а поднимаются в начало сортировкой «Популярные». Бейджи «ХИТ»/«NEW» на
 * карточке достаточно выделяют их в общем ряду, а между полкой и каталогом не
 * возникает разрыва ритма (32 px против 16 px внутри сетки); на планшете при
 * этом нет раскладки 2 + 1 из трёх карточек полки.
 */
export default function CatalogBrowser({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  /** Запрос из адресной строки; пустая строка — показываем весь каталог. */
  const urlQuery = searchParams.get('q') ?? '';
  const [products, setProducts] = useState<CatalogProductDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState(urlQuery);
  /**
   * URL — источник запроса для hero: если `?q=` изменился (переход по ссылке,
   * «назад/вперёд» или submit из первого экрана), поле панели догоняет его.
   * Подстройка state во время рендера, а не в `useEffect`: эффект со `setState`
   * дал бы каскадный рендер (правило `react-hooks/set-state-in-effect`).
   * Текст, набранный в самой панели, URL не меняет — иначе каждое нажатие
   * клавиши тянуло бы RSC-навигацию; см. докблок компонента.
   */
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    setQuery(urlQuery);
  }
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<CatalogSort>('popular');
  const [selected, setSelected] = useState<CatalogProductDto | null>(null);
  /**
   * Доступность методов оплаты приходит с сервера вместе с каталогом: без неё
   * модалка показала бы «крипту» на инстансе без ключа BlockBee.
   */
  const [methods, setMethods] = useState<CheckoutMethodsDto | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch('/api/marketplace/catalog/', {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        });
        if (!response.ok) {
          setStatus('error');
          return;
        }
        const payload = (await response.json()) as CatalogResponse;
        if (!payload.ok || !Array.isArray(payload.products)) {
          setStatus('error');
          return;
        }
        setProducts(payload.products);
        setMethods(payload.methods);
        setStatus('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      }
    }

    load();
    return () => controller.abort();
  }, [reloadKey]);

  const categories = useMemo(() => categoryOptions(products), [products]);
  const visible = useMemo(() => filterAndSort(products, { query, category }, sort), [products, query, category, sort]);
  /*
   * Одна сетка на весь каталог. «Рекомендуемые» не выносятся отдельной полкой:
   * их поднимает в начало сортировка «Популярные» (`sortProducts`), а бейдж
   * «ХИТ» на карточке показывает, почему товар первый. Так нет ни разрыва
   * ритма на стыке полки и каталога, ни раскладки 2 + 1 на планшете.
   */

  /**
   * Сброс возвращает не только поля панели, но и URL: если запрос пришёл из
   * hero (`?q=…`), оставлять его в адресе нельзя — перезагрузка вернула бы
   * фильтр, который человек только что сбросил. Остальные параметры (utm/ref)
   * сохраняем, они не про фильтр.
   */
  const resetFilters = useCallback(() => {
    setQuery('');
    setCategory(null);

    if (!searchParams.has('q')) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    const suffix = params.toString();
    router.replace(suffix ? `${pathname}?${suffix}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const openProduct = useCallback((product: CatalogProductDto) => setSelected(product), []);
  const closeProduct = useCallback(() => setSelected(null), []);

  return (
    <section id="catalog" className="scroll-mt-24 border-b border-agentos-line">
      <div className="mx-auto max-w-[1160px] px-5 py-14 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-eyebrow uppercase text-agentos-faint">{copy.catalog.eyebrow}</p>
            <h2 className="mt-3 text-h2 text-agentos-ink">{copy.catalog.sectionTitle}</h2>
          </div>
          <p className="max-w-[380px] text-small text-agentos-muted">{copy.catalog.sectionLead}</p>
        </div>

        {/* Панель управления: солидная поверхность с бликом, без стекла —
            стекло на экране одно (панель в hero). */}
        <div className="mt-8 rounded-agentos border border-agentos-line bg-agentos-card p-4 sm:p-5">
          <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
            <label className="block">
              <span className="mb-1.5 block text-meta uppercase text-agentos-subtle">
                {copy.catalog.searchLabel}
              </span>
              <span className="flex h-11 items-center gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 focus-within:ring-2 focus-within:ring-agentos-ink/30">
                <Search size={15} strokeWidth={1.8} aria-hidden="true" className="text-agentos-faint" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={copy.catalog.searchPlaceholder}
                  className="h-full w-full bg-transparent text-ui text-agentos-ink outline-none placeholder:text-agentos-faint"
                />
              </span>
            </label>

            <label className="block lg:w-[220px]">
              <span className="mb-1.5 flex items-center gap-1.5 text-meta uppercase text-agentos-subtle">
                <SlidersHorizontal size={12} strokeWidth={1.8} aria-hidden="true" />
                {copy.catalog.sortLabel}
              </span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as CatalogSort)}
                className="h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-ui text-agentos-ink outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {CATALOG_SORTS.map((option) => (
                  <option key={option} value={option}>
                    {copy.catalog.sorts[option]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-meta uppercase text-agentos-subtle">
              {copy.catalog.categoryLabel}
            </span>
            <CategoryChip
              active={category === null}
              label={copy.catalog.allCategories}
              onClick={() => setCategory(null)}
            />
            {categories.map((item) => (
              <CategoryChip
                key={item}
                active={category === item}
                label={copy.catalog.categories[item] ?? item}
                onClick={() => setCategory(category === item ? null : item)}
              />
            ))}

            <span className="ml-auto text-meta tabular-nums text-agentos-subtle" aria-live="polite">
              {status === 'ready' ? copy.catalog.resultCount(visible.length, products.length) : ''}
            </span>
          </div>
        </div>

        <div className="mt-8">
          {status === 'loading' ? <CatalogSkeleton label={copy.catalog.loading} /> : null}

          {status === 'error' ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
              <h3 className="text-h3 text-agentos-ink">{copy.catalog.errorTitle}</h3>
              <p className="mx-auto mt-2 max-w-[440px] text-small text-agentos-muted">
                {copy.catalog.errorText}
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatus('loading');
                  setReloadKey((key) => key + 1);
                }}
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.catalog.retry}
              </button>
            </div>
          ) : null}

          {status === 'ready' && products.length === 0 ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
              <h3 className="text-h3 text-agentos-ink">{copy.catalog.emptyTitle}</h3>
              <p className="mx-auto mt-2 max-w-[520px] text-small text-agentos-muted">
                {copy.catalog.emptyText}
              </p>
              <a
                href="#waitlist"
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {copy.catalog.emptyCta}
              </a>
            </div>
          ) : null}

          {status === 'ready' && products.length > 0 && visible.length === 0 ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center" aria-live="polite">
              <h3 className="text-h3 text-agentos-ink">{copy.catalog.filterEmptyTitle}</h3>
              <p className="mx-auto mt-2 max-w-[440px] text-small text-agentos-muted">
                {copy.catalog.filterEmptyText}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {copy.catalog.resetFilters}
              </button>
            </div>
          ) : null}

          {status === 'ready' && visible.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((product, index) => (
                <MarketplaceProductCard
                  key={product.id}
                  product={product}
                  index={index}
                  copy={copy}
                  lang={lang}
                  onOpen={openProduct}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/*
        key по slug: смена товара должна начинать checkout с чистого листа
        (тариф, промокод, шаг). Без ключа состояние прошлого агента осталось бы
        в модалке — React переиспользует компонент между двумя товарами.
      */}
      <MarketplaceCheckoutModal
        key={selected?.id ?? 'closed'}
        product={selected}
        copy={copy}
        lang={lang}
        methods={methods}
        onClose={closeProduct}
      />
    </section>
  );
}

function CategoryChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 items-center whitespace-nowrap rounded-control border px-2.5 text-meta transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
        active
          ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
          : 'border-agentos-line bg-agentos-bg text-agentos-muted hover:text-agentos-ink',
      )}
    >
      {label}
    </button>
  );
}

/** Скелетоны повторяют сетку карточек: нет «прыжка» после загрузки. */
function CatalogSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div
            key={index}
            className="animate-pulse rounded-agentos border border-agentos-line bg-agentos-card p-5"
            aria-hidden="true"
          >
            <div className="h-10 w-10 rounded-control bg-agentos-soft" />
            <div className="mt-5 h-3 w-24 rounded-control bg-agentos-soft" />
            <div className="mt-3 h-5 w-40 rounded-control bg-agentos-soft" />
            <div className="mt-3 h-3 w-full rounded-control bg-agentos-soft" />
            <div className="mt-2 h-3 w-2/3 rounded-control bg-agentos-soft" />
            <div className="mt-6 h-4 w-20 rounded-control bg-agentos-soft" />
          </div>
        ))}
      </div>
    </div>
  );
}
