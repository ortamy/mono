import { Suspense } from 'react';
import { Check } from 'lucide-react';

import {
  MarketplaceHeroSearch,
  MarketplaceHeroSearchFallback,
} from '@/components/marketplace/marketplace-hero-search';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import { formatUsd } from '@/lib/marketplace/catalog-ui';

/**
 * Первый экран `/marketplace` и его EN-двойника.
 *
 * Визуал повторяет hero `/ai-search`: центрированный заголовок → лид → пилюли
 * доверия → широкое поле поиска → мелкий дисклеймер. Раньше здесь был двухколоночный
 * блок «слева текст и кнопка, справа стеклянный макет каталога»; он показывал, а
 * не давал действие. Теперь главное действие первого экрана — поиск: поле
 * отправляет запрос в существующий каталог, а не листает страницу вниз.
 *
 * Серверный компонент: числа для пилюль («9+ агентов», «от $49») считаются из
 * того же каталога, что и JSON-LD, и приходят пропсами. Отдельного запроса к API
 * hero не делает — иначе на статической странице появлялся бы второй источник
 * правды и мигание. Клиентский только `MarketplaceHeroSearch`; он обёрнут в
 * Suspense, потому что `useSearchParams` на статическом маршруте требует границы
 * и без неё уводит в CSR весь блок до неё, включая `<h1>`.
 *
 * Цвета — только токены `agentos.*`; сетка на фоне — волосяная `--mono-grid` с
 * радиальной маской, как на `/ai-search` (docs/ui/TOKENS.md §6). Стекло не
 * используется: бюджет стекла на странице не тратится на декоративный макет.
 */
export function MarketplaceHero({
  lang,
  catalogCount,
  fromPriceUsd,
}: {
  lang: MarketplaceLang;
  /** Сколько агентов реально опубликовано в каталоге. */
  catalogCount: number;
  /** Минимальная назначенная цена каталога; null — платных тарифов нет. */
  fromPriceUsd: number | null;
}) {
  const copy = marketplaceCopy(lang);
  const action = lang === 'en' ? '/en/marketplace' : '/marketplace';

  const badges = [
    copy.hero.trust.noSignup,
    catalogCount > 0 ? copy.hero.trust.agents(catalogCount) : null,
    fromPriceUsd !== null ? copy.hero.trust.fromPrice(formatUsd(fromPriceUsd)) : null,
  ].filter((badge): badge is string => Boolean(badge));

  return (
    <section className="relative isolate overflow-hidden border-b border-agentos-line">
      {/* Свет композиции — та же волосяная сетка, что у hero /ai-search:
          гаснет к краям радиальной маской, цвет формы не добавляет. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
      />

      <div className="mx-auto flex max-w-[1100px] flex-col items-center px-5 pb-20 pt-24 text-center sm:px-8 sm:pb-24 sm:pt-28 lg:pb-28 lg:pt-32">
        <h1 className="max-w-[880px] text-balance text-h2-lg font-semibold text-agentos-ink sm:text-h1 lg:text-display">
          {copy.hero.title}{' '}
          <span className="block text-agentos-muted">{copy.hero.titleMuted}</span>
        </h1>

        <p className="mt-5 max-w-[620px] text-balance text-body-lg text-agentos-muted sm:text-lead">
          {copy.hero.subtext}
        </p>

        <ul className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {badges.map((badge) => (
            <li
              key={badge}
              className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-soft px-3 py-1.5 text-small text-agentos-muted"
            >
              <Check
                size={14}
                strokeWidth={2}
                className="shrink-0 text-agentos-ink"
                aria-hidden="true"
              />
              {badge}
            </li>
          ))}
        </ul>

        {/* Широкое поле поиска — единственное действие первого экрана. */}
        <div className="mt-10 w-full max-w-2xl">
          <Suspense fallback={<MarketplaceHeroSearchFallback lang={lang} action={action} />}>
            <MarketplaceHeroSearch lang={lang} />
          </Suspense>
        </div>

        <p id="marketplace-search-hint" className="mt-3 text-center text-caption text-agentos-subtle">
          {copy.hero.search.hint}
        </p>
        <p className="mt-1 text-center text-meta text-agentos-subtle">
          {copy.hero.search.disclaimer}
        </p>
      </div>
    </section>
  );
}
