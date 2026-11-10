import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import { CatalogJsonLd } from '@/components/seo/catalog-json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';
import { listCatalog } from '@/lib/marketplace/catalog';

/**
 * `/agents` — каталог готовых AI-агентов.
 *
 * Раньше полная витрина жила на главной под якорем `#catalog`: страница
 * растягивалась на десятки карточек и переставала читаться как лендинг студии.
 * Теперь главная показывает короткую полку «Топовые агенты», а весь каталог,
 * поиск, фильтры и сортировка живут здесь — по паттерну e-commerce каталога
 * (как раздел магазина, а не блок посреди презентации).
 *
 * Данные для JSON-LD читаются на сервере: ItemList с ценами должен быть в
 * сыром HTML, иначе answer engine видит только заголовок и ждёт JS. Сама сетка
 * остаётся в `CatalogBrowser`: он тянет товары из публичного API и показывает
 * скелетоны, ошибку и пустое состояние.
 *
 * `/agents/[slug]` — детальные страницы агентов; этот роут — их оглавление,
 * поэтому хлебные крошки ведут на главную, а не создают второй корень сайта.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Каталог AI-агентов',
  description:
    'Каталог AI-агентов: сканер находит проблему на сайте, агент её исправляет. Аудит, маркетинг, поддержка, продажи и HR — цена, тарифы и лимиты видны до покупки.',
  path: '/agents',
  languages: { ru: '/agents', en: '/en/agents', 'x-default': '/agents' },
});

export default async function AgentsCatalogPage() {
  // Тот же loader, что у витрины и API: JSON-LD не должен расходиться с
  // карточками. Если БД на билде недоступна, каталог падает в файловый seed —
  // страница не валит сборку.
  const catalog = await listCatalog().catch(() => []);
  const total = catalog.length;

  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* Шапка каталога: крошки, H1 и лид — единственный текст до фильтров.
            Никаких героев и стекла: на странице магазина первый экран должен
            показывать товар, а не продавать студию. */}
        <section aria-labelledby="catalog-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 pb-10 pt-8 sm:px-8 sm:pb-12 sm:pt-10">
            <nav aria-label="Хлебные крошки" className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
              <Link
                href="/"
                className="rounded-[2px] transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                Главная
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-agentos-ink">Каталог агентов</span>
            </nav>

            <p className="mt-8 text-eyebrow uppercase text-agentos-subtle">/ Магазин агентов</p>
            <h1
              id="catalog-title"
              className="mt-3 max-w-[820px] text-h2 font-semibold text-balance text-agentos-ink sm:text-h1"
            >
              Каталог AI-агентов
            </h1>
            <p className="mt-4 max-w-[640px] text-body leading-[1.65] text-agentos-muted">
              Сканер находит проблему — агент её исправляет: готовые цифровые сотрудники для аудита, маркетинга,
              поддержки, продаж и HR. Цена, тарифы и лимиты видны до покупки, подключение занимает один рабочий день.
            </p>

            <ul className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-caption text-agentos-muted">
              <li className="whitespace-nowrap">{total > 0 ? `${total} агентов` : 'Агенты в каталоге'}</li>
              <li className="whitespace-nowrap">Без регистрации</li>
              <li className="whitespace-nowrap">Оплата картой или криптой</li>
              <li className="whitespace-nowrap">Доступ в кабинете</li>
            </ul>
          </div>
        </section>

        {/* Поиск, категории, сортировка и сетка карточек — общий компонент с
            детальными страницами. Suspense нужен из-за `useSearchParams`:
            без него статическая часть страницы ждала бы клиентскую навигацию. */}
        <Suspense fallback={<div className="border-b border-agentos-line py-20" />}>
          <CatalogBrowser lang="ru" />
        </Suspense>

        {/* ItemList в сыром HTML: названия, цены и ссылки на карточки видны
            краулеру без выполнения JS. */}
        <CatalogJsonLd products={catalog} lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
