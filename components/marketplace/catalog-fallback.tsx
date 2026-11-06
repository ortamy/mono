import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * SSR-заглушка каталога для Suspense.
 *
 * `CatalogBrowser` читает `?q=` через `useSearchParams`, а на статическом
 * маршруте (`app/marketplace/page.tsx` → `force-static`) такой хук требует
 * Suspense-границы: до гидратации Next отдаёт fallback вместо клиентского
 * поддерева. Заглушка повторяет шапку секции и скелетон сетки, поэтому в сыром
 * HTML остаются `#catalog` (якорь плавного скролла из hero) и осмысленный
 * заголовок секции, а после гидратации её сменяет настоящий `CatalogBrowser`.
 *
 * Зачем `id="catalog"` здесь, а не только в браузере: hero скроллит к якорю
 * сразу после `router.push`. Если бы якоря не было в разметке до монтирования
 * каталога, скролл молча ничего не делал бы на медленном соединении.
 *
 * Высота карточки-заглушки — `h-[228px]`, а не `h-56` (224 px): это измеренная
 * высота живой карточки на десктопе (227.58 px). Разница в 4 px давала заметный
 * сдвиг сетки при гидратации, то есть лишний CLS ровно на первом экране.
 */
export default function CatalogFallback({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);

  return (
    <section id="catalog" className="scroll-mt-24 border-b border-agentos-line">
      <div className="mx-auto max-w-[1160px] px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-eyebrow uppercase text-agentos-faint">{copy.catalog.eyebrow}</p>
        <h2 className="mt-3 text-h2 text-agentos-ink">{copy.catalog.sectionTitle}</h2>
        <p className="mt-3 max-w-[380px] text-small text-agentos-muted">{copy.catalog.sectionLead}</p>

        <div
          className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          aria-hidden="true"
        >
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div
              key={index}
              className="h-[228px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card p-5"
            >
              <div className="h-10 w-10 rounded-control bg-agentos-soft" />
              <div className="mt-5 h-3 w-24 rounded-control bg-agentos-soft" />
              <div className="mt-3 h-5 w-40 rounded-control bg-agentos-soft" />
              <div className="mt-3 h-3 w-full rounded-control bg-agentos-soft" />
              <div className="mt-2 h-3 w-2/3 rounded-control bg-agentos-soft" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
