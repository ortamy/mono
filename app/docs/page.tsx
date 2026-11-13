import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { DocIcon } from '@/components/docs/DocIcon';
import { PublicDocsLayout } from '@/components/docs/PublicDocsLayout';
import { buildMetadata } from '@/lib/meta';
import {
  getPublicDocsNav,
  PUBLIC_DOC_CATEGORIES,
  PUBLIC_DOCS,
  publicDocHref,
  type PublicDocDefinition,
} from '@/lib/public-docs';
import { cn } from '@/lib/utils';

/**
 * Публичный хаб документации `/docs`.
 *
 * Источник — только whitelist `PUBLIC_DOCS` из `lib/public-docs.ts`: папка
 * `public-docs/` читается на сборке, а незалистанные файлы невидимы. Четыре
 * категории задают и этот экран, и группы сайдбара — одной структурой.
 *
 * force-static обязателен: `getPublicDocs()` читает fs на этапе сборки, поэтому
 * статический экспорт получает готовый HTML без сервера.
 */
export const dynamic = 'force-static';

export const metadata: Metadata = buildMetadata({
  title: 'Документация и API',
  description:
    'Публичная документация mono.: быстрый старт, AEO и Web3-аудиты, B2A и x402, API, тарифы и оплата. Для клиентов и разработчиков.',
  path: '/docs',
});

/** Карточка документа в хабе: иконка, заголовок, описание и действие. */
function DocCard({ doc }: { doc: PublicDocDefinition }) {
  return (
    <Link
      href={publicDocHref(doc.slug)}
      className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition duration-200 ease-out hover:-translate-y-0.5 hover:border-agentos-graphite hover:bg-agentos-soft/40 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink transition-colors group-hover:border-agentos-graphite">
          <DocIcon name={doc.icon} size={17} />
        </span>
        <ArrowUpRight
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="mt-1 shrink-0 text-agentos-subtle transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none"
        />
      </div>

      <h3 className="mt-4 text-ui font-medium leading-snug text-agentos-ink">{doc.title}</h3>
      <p className="mt-1.5 text-small leading-[1.55] text-agentos-muted">{doc.description}</p>
      <span className="mt-auto pt-4 text-meta font-medium uppercase tracking-[0.08em] text-agentos-subtle">
        Открыть
      </span>
    </Link>
  );
}

export default function PublicDocsHubPage() {
  const groups = getPublicDocsNav();
  const byCategory = PUBLIC_DOC_CATEGORIES.map((category) => ({
    category,
    docs: PUBLIC_DOCS.filter((doc) => doc.category === category.id),
  })).filter((block) => block.docs.length > 0);

  return (
    <PublicDocsLayout groups={groups} activeSlug="">
      <div className="pb-4">
        <p className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
          {PUBLIC_DOCS.length} документов · {byCategory.length} раздела
        </p>
        <h1 className="mt-3 max-w-[720px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
          Документация mono.
        </h1>
        <p className="mt-4 max-w-[620px] text-body leading-[1.65] text-agentos-muted">
          Публичные API, AEO и B2A/x402. Руководства и справочники для клиентов и разработчиков.
        </p>

        {/* Быстрый переход по разделам: якоря работают без JavaScript и не
            дублируют ссылки карточек. */}
        <nav aria-label="Разделы документации" className="mt-6 flex flex-wrap gap-2">
          {byCategory.map(({ category }) => (
            <a
              key={category.id}
              href={`#${category.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-small text-agentos-muted transition-colors hover:border-agentos-graphite hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <DocIcon name={category.icon} size={13} strokeWidth={1.8} />
              {category.title}
            </a>
          ))}
        </nav>

        {byCategory.map(({ category, docs }) => (
          <section
            key={category.id}
            id={category.id}
            aria-labelledby={`docs-${category.id}`}
            className="mt-12 scroll-mt-24 border-t border-agentos-line pt-8 first-of-type:mt-10"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-card text-agentos-ink">
                <DocIcon name={category.icon} size={18} />
              </span>
              <div className="min-w-0">
                <h2
                  id={`docs-${category.id}`}
                  className="text-h3 font-semibold text-agentos-ink"
                >
                  {category.title}
                </h2>
                <p className="mt-1 max-w-[620px] text-small leading-[1.55] text-agentos-muted">
                  {category.description}
                </p>
              </div>
            </div>

            <div
              className={cn(
                'mt-5 grid auto-rows-fr gap-4 sm:grid-cols-2',
                docs.length >= 3 && 'xl:grid-cols-3',
              )}
            >
              {docs.map((doc) => (
                <DocCard key={doc.slug} doc={doc} />
              ))}
            </div>
          </section>
        ))}

        <div className="mt-12 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h2 className="text-ui font-medium text-agentos-ink">Нужен разбор под ваш случай?</h2>
            <p className="mt-1 max-w-[540px] text-small leading-[1.55] text-agentos-muted">
              Проверьте сайт бесплатно на /ai-search или напишите нам — поможем выбрать аудит и
              тариф.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 sm:mt-0 sm:shrink-0">
            <Link
              href="/ai-search/"
              className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-bg transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Проверить сайт
            </Link>
            <Link
              href="/contact/"
              className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Написать
            </Link>
          </div>
        </div>
      </div>
    </PublicDocsLayout>
  );
}
