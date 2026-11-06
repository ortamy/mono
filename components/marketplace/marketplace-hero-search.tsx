'use client';

import { useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Поле поиска первого экрана `/marketplace`.
 *
 * Клиентский остров внутри серверного hero: заголовок, лид, бейджи и дисклеймер
 * остаются в статическом HTML, а сюда приезжает только интерактив. Это важно
 * для SEO и LCP: если бы `useSearchParams` стоял в самом hero, Next перевёл бы
 * в CSR весь блок до ближайшей Suspense-границы вместе с `<h1>`.
 *
 * Поведение: submit обновляет URL (`?q=…`) через `router.push`, не перезагружая
 * страницу. `CatalogBrowser` читает тот же параметр и фильтрует карточки, так
 * что результат можно переслать ссылкой, а «назад/вперёд» возвращают прошлый
 * запрос. `scroll: false` обязателен: иначе App Router вернёт страницу наверх и
 * перетрёт плавный скролл к каталогу.
 *
 * `action`/`method="get"` — прогрессивное улучшение: без JS форма отправляется
 * обычным GET-запросом на тот же маршрут, а не остаётся мёртвой.
 *
 * Подписи — только из `copy.ts`: в компоненте нет ни одной видимой строки
 * (tests/marketplace-ui.test.mts проверяет отсутствие кириллицы вне комментов).
 */

const FORM_SHELL =
  'flex flex-col gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-2 transition-colors focus-within:border-[var(--mono-line-strong)] sm:flex-row sm:items-center';

const SUBMIT =
  'inline-flex h-12 w-full shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg sm:w-auto';

const INPUT_ID = 'marketplace-search';
const HINT_ID = 'marketplace-search-hint';

/**
 * Скролл к каталогу после отправки. `scrollIntoView` вызывается в следующем
 * кадре: к этому моменту `router.push` уже обновил URL, а секция `#catalog`
 * точно смонтирована (она живёт на этой же странице). Reduced motion — без
 * анимации, по правилу RULES §6.
 */
function scrollToCatalog() {
  if (typeof window === 'undefined') return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.requestAnimationFrame(() => {
    document.getElementById('catalog')?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  });
}

interface SearchFieldProps {
  lang: MarketplaceLang;
  /** Куда уйдёт обычный GET, если JS ещё не загрузился. */
  action: string;
  /** Контролируемое значение (интерактивная версия). */
  value?: string;
  /** Неконтролируемое значение (статичный Suspense-fallback). */
  defaultValue?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
}

/**
 * Одна разметка на интерактивную форму и на её SSR-копию в fallback: при
 * гидратации картинка не меняется, а статический HTML уже содержит поле.
 */
function SearchField({ lang, action, value, defaultValue, onChange, onSubmit }: SearchFieldProps) {
  const copy = marketplaceCopy(lang);

  return (
    <form role="search" action={action} method="get" onSubmit={onSubmit} className="w-full">
      <label htmlFor={INPUT_ID} className="sr-only">
        {copy.hero.search.label}
      </label>

      <div className={FORM_SHELL}>
        <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 px-3">
          <Search
            size={18}
            strokeWidth={1.8}
            className="shrink-0 text-agentos-faint"
            aria-hidden="true"
          />
          <input
            id={INPUT_ID}
            name="q"
            type="search"
            value={value}
            defaultValue={defaultValue}
            onChange={onChange}
            placeholder={copy.hero.search.placeholder}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={HINT_ID}
            className="h-full w-full min-w-0 bg-transparent text-body-lg text-agentos-ink outline-none placeholder:text-agentos-subtle"
          />
        </div>

        <button type="submit" className={SUBMIT}>
          {copy.hero.search.submit}
          <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

export function MarketplaceHeroSearch({ lang }: { lang: MarketplaceLang }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  /**
   * Синхронизация с URL без `useEffect`: React разрешает «подстроить» state во
   * время рендера, когда изменился пропс/внешнее значение. Эффект со
   * `setState` здесь дал бы каскадный рендер и запрещён правилом
   * `react-hooks/set-state-in-effect`. Набранный текст при этом не трогаем:
   * сброс происходит только когда меняется сам URL (переход по ссылке,
   * «назад/вперёд», submit).
   */
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    setQuery(urlQuery);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const next = new URLSearchParams(searchParams.toString());
    const trimmed = query.trim();
    if (trimmed) {
      next.set('q', trimmed);
    } else {
      next.delete('q');
    }

    const suffix = next.toString();
    router.push(suffix ? `${pathname}?${suffix}` : pathname, { scroll: false });
    scrollToCatalog();
  }

  return (
    <SearchField
      lang={lang}
      action={pathname}
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      onSubmit={handleSubmit}
    />
  );
}

/**
 * SSR-копия формы для Suspense: `useSearchParams` на статической странице
 * переводит поддерево в CSR, поэтому до гидратации вместо интерактива стоит
 * та же разметка без хуков. Без JS форма продолжает работать обычным GET.
 */
export function MarketplaceHeroSearchFallback({
  lang,
  action,
}: {
  lang: MarketplaceLang;
  action: string;
}) {
  return <SearchField lang={lang} action={action} defaultValue="" />;
}
