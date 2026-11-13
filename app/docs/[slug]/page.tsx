import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';

import { DocIcon } from '@/components/docs/DocIcon';
import { PublicDocsLayout } from '@/components/docs/PublicDocsLayout';
import { buildMetadata } from '@/lib/meta';
import { tableOfContents } from '@/lib/markdown';
import {
  getPublicDoc,
  getPublicDocDefinition,
  getPublicDocsNav,
  PUBLIC_DOCS,
  PUBLIC_DOC_SLUGS,
  publicDocHref,
} from '@/lib/public-docs';

/**
 * Страница публичного документа `/docs/<slug>/`.
 *
 * Набор slug'ов фиксирован белым списком в lib/public-docs.ts, а
 * `dynamicParams = false` превращает любой другой адрес в 404 ещё до рендера:
 * по URL нельзя прочитать произвольный markdown. HTML собран на сборке
 * (markdownToHtml экранирует сырой HTML и фильтрует опасные схемы ссылок),
 * поэтому `dangerouslySetInnerHTML` здесь безопасен.
 */
export const dynamic = 'force-static';

/** Любой slug вне generateStaticParams — 404, а не попытка прочитать файл. */
export const dynamicParams = false;

export function generateStaticParams() {
  return PUBLIC_DOC_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = getPublicDoc(slug);
  if (!doc) return {};

  const definition = PUBLIC_DOCS.find((item) => item.slug === slug);

  return buildMetadata({
    title: doc.title,
    description: definition?.description ?? `Документация mono.: ${doc.title}.`,
    path: `/docs/${slug}`,
  });
}

export default async function PublicDocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = getPublicDoc(slug);
  if (!doc) notFound();

  const definition = getPublicDocDefinition(slug);
  // «Читать также» — соседи по категории, а не случайные документы: читатель
  // остаётся в том же разделе и видит следующий логичный шаг.
  const related = definition
    ? PUBLIC_DOCS.filter(
        (item) => item.category === definition.category && item.slug !== definition.slug,
      ).slice(0, 2)
    : [];
  // Оглавление по H2 уже собранного HTML: те же якоря, что в тексте.
  const toc = tableOfContents(doc.html);

  return (
    <PublicDocsLayout groups={getPublicDocsNav()} activeSlug={slug} toc={toc}>
      <article className="min-w-0 max-w-[820px] pb-4">
        <p className="flex items-center gap-1.5 text-eyebrow uppercase text-agentos-subtle">
          {definition ? <DocIcon name={definition.icon} size={12} strokeWidth={1.8} /> : null}
          {doc.groupTitle}
        </p>
        <h1 className="mt-3 text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
          {doc.title}
        </h1>

        <div
          className="mt-8 [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24 [&_h4]:scroll-mt-24"
          dangerouslySetInnerHTML={{ __html: doc.html }}
        />

        {related.length > 0 ? (
          <div className="mt-16 border-t border-agentos-line pt-6">
            <p className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
              Читать также
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {related.map((item) => (
                <Link
                  key={item.slug}
                  href={publicDocHref(item.slug)}
                  className="group flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card p-4 transition-colors hover:border-agentos-graphite hover:bg-agentos-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <DocIcon name={item.icon} size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-ui font-medium leading-snug text-agentos-ink">
                      {item.title}
                    </span>
                    <span className="mt-1 block text-small leading-[1.45] text-agentos-muted">
                      {item.description}
                    </span>
                  </span>
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className="mt-1 shrink-0 text-agentos-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none"
                  />
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-10 border-t border-agentos-line pt-5">
          <Link
            href="/docs/"
            className="inline-flex items-center gap-1 text-ui font-medium text-agentos-muted underline decoration-agentos-line underline-offset-4 transition-colors hover:text-agentos-ink hover:decoration-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            ← Все документы
          </Link>
        </div>
      </article>
    </PublicDocsLayout>
  );
}
