import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PublicDocsLayout } from '@/components/docs/PublicDocsLayout';
import { buildMetadata } from '@/lib/meta';
import {
  getPublicDoc,
  getPublicDocs,
  PUBLIC_DOCS,
  PUBLIC_DOC_SLUGS,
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

  return (
    <PublicDocsLayout groups={getPublicDocs()} activeSlug={slug}>
      <article className="min-w-0 max-w-[820px] pb-4">
        <p className="text-eyebrow uppercase text-agentos-subtle">{doc.groupTitle}</p>
        <h1 className="mt-3 text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
          {doc.title}
        </h1>

        <div className="mt-8" dangerouslySetInnerHTML={{ __html: doc.html }} />

        <div className="mt-16 border-t border-agentos-line pt-5">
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
