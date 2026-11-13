import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';

import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header';
import type { DocGroup } from '@/lib/docs-types';

import { Sidebar } from './Sidebar';

interface PublicDocsTocItem {
  id: string;
  text: string;
}

interface PublicDocsLayoutProps {
  groups: DocGroup[];
  /** Slug открытого документа; пустая строка — индекс раздела. */
  activeSlug?: string;
  /** Оглавление открытого документа — для секции «На этой странице». */
  toc?: readonly PublicDocsTocItem[];
  children: ReactNode;
}

/**
 * Каркас публичной документации `/docs`.
 *
 * Шапка — клиентский `SiteHeader`, а не серверная обёртка: страницы помечены
 * `force-static`, а серверная шапка читает cookies() и запретила бы статический
 * рендер (и статический экспорт). Гость видит обычный публичный хром, без
 * админского сайдбара и кнопок редактирования.
 *
 * Слева — то же оглавление, что у внутренней документации (`Sidebar`), но
 * пункты ведут на отдельные URL через `hrefFor`: у публичного раздела один
 * документ — один адрес, а не hash внутри одной страницы. На мобильном меню
 * свёрнуто в `<details>`: раскрытие работает без JavaScript, и ссылки остаются
 * в серверном HTML.
 */
export function PublicDocsLayout({
  groups,
  activeSlug = '',
  toc,
  children,
}: PublicDocsLayoutProps) {
  const activeDoc = activeSlug
    ? groups.flatMap((group) => group.docs).find((doc) => doc.slug === activeSlug)
    : undefined;

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1100px] px-5 pb-20 pt-10 sm:px-8 lg:pt-14"
      >
        {/* На индексе хлебные крошки не нужны: «Главная / Документация» над H1
            дублирует заголовок и сайдбар. На страницах документов они
            сохраняются — это навигация назад к разделу. */}
        {activeDoc ? (
          <nav
            aria-label="Хлебные крошки"
            className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle"
          >
            <Link
              href="/"
              className="rounded-control transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              Главная
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href="/docs/"
              className="rounded-control transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              Документация
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-agentos-ink">{activeDoc.title}</span>
          </nav>
        ) : null}

        <div className="mt-8 grid gap-8 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-10">
          <div>
            {/* Мобильное содержание: нативный <details>, без клиентского JS и
                без второго экземпляра ссылок в разметке. */}
            <details className="group rounded-agentos border border-agentos-line bg-agentos-card lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-agentos px-4 py-3 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg [&::-webkit-details-marker]:hidden">
                Содержание
                <ChevronDown
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-180"
                />
              </summary>
              <div className="border-t border-agentos-line">
                <Sidebar
                  groups={groups}
                  activeSlug={activeSlug}
                  toc={toc}
                  hrefBase="/docs"
                  className="w-full border-r-0 bg-transparent"
                />
              </div>
            </details>

            {/* Десктоп: постоянная колонка. h-full тянется на высоту строки
                грида, max-h ограничивает её вьюпортом — прокручивается только
                список, как у внутренней документации. */}
            <Sidebar
              groups={groups}
              activeSlug={activeSlug}
              toc={toc}
              hrefBase="/docs"
              className="hidden rounded-agentos border border-agentos-line lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100dvh-8rem)] lg:w-full"
            />
          </div>

          <div className="min-w-0">{children}</div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
