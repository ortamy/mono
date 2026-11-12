import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { PublicDocsLayout } from '@/components/docs/PublicDocsLayout';
import { buildMetadata } from '@/lib/meta';
import { getPublicDocs, PUBLIC_DOCS, publicDocHref } from '@/lib/public-docs';

/**
 * Публичный индекс документации. Источник — только whitelist PUBLIC_DOCS из
 * lib/public-docs.ts: папка public-docs/ читается на сборке, а незалистанные
 * файлы невидимы. Внутренние документы команды живут в админке и сюда не
 * попадают.
 *
 * force-static обязателен: getPublicDocs() читает fs на этапе сборки, поэтому
 * статический экспорт получает готовый HTML без сервера.
 */
export const dynamic = 'force-static';

export const metadata: Metadata = buildMetadata({
  title: 'Документация и API',
  description:
    'Публичная документация mono.: API, AEO и B2A/x402 для клиентов и разработчиков. Внутренние документы сюда не попадают.',
  path: '/docs',
});

/** Три входа для тех, кто открыл раздел впервые. */
const START: { slug: string; label: string }[] = [
  { slug: 'api-reference', label: 'Подключить API' },
  { slug: 'aeo-guide', label: 'Проверить видимость в AI-поиске' },
  { slug: 'b2a-guide', label: 'Открыть продажи AI-агентам' },
];

export default function PublicDocsIndexPage() {
  const groups = getPublicDocs();

  return (
    <PublicDocsLayout groups={groups} activeSlug="">
      <div className="pb-4">
        <p className="text-eyebrow uppercase text-agentos-subtle">Документация</p>
        <h1 className="mt-3 max-w-[720px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
          Документация mono.
        </h1>
        <p className="mt-4 max-w-[620px] text-body leading-[1.65] text-agentos-muted">
          Публичные API, AEO и B2A/x402 — для клиентов и разработчиков. Здесь только то, что можно
          показать гостю: внутренние документы команды в этот раздел не попадают.
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {PUBLIC_DOCS.map((doc) => (
            <Link
              key={doc.slug}
              href={publicDocHref(doc.slug)}
              className="group flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-graphite hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <p className="text-eyebrow uppercase text-agentos-subtle">{doc.groupTitle}</p>
              <h2 className="mt-3 text-balance text-h3 font-semibold text-agentos-ink">
                {doc.title}
              </h2>
              <p className="mt-2 text-small leading-[1.55] text-agentos-muted">{doc.description}</p>
              <span className="mt-auto flex items-center gap-1 pt-6 text-ui font-medium text-agentos-ink">
                Открыть
                <ArrowUpRight
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none"
                />
              </span>
            </Link>
          ))}
        </div>

        <section aria-labelledby="docs-start" className="mt-12 border-t border-agentos-line pt-8">
          <h2 id="docs-start" className="text-h3 font-semibold text-agentos-ink">
            С чего начать
          </h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-body text-agentos-muted">
            {START.map((item) => (
              <li key={item.slug}>
                <Link
                  href={publicDocHref(item.slug)}
                  className="font-medium text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:text-agentos-graphite hover:decoration-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </PublicDocsLayout>
  );
}
