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
const START: { slug: string; step: string; label: string; hint: string }[] = [
  {
    slug: 'api-reference',
    step: '01',
    label: 'Подключить API',
    hint: 'Роуты, ключи и лимиты',
  },
  {
    slug: 'aeo-guide',
    step: '02',
    label: 'Проверить видимость в AI-поиске',
    hint: '24 проверки и чтение балла',
  },
  {
    slug: 'b2a-guide',
    step: '03',
    label: 'Открыть продажи AI-агентам',
    hint: 'OpenAPI, оффер и x402',
  },
];

const CARD_CLASS =
  'group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function PublicDocsIndexPage() {
  const groups = getPublicDocs();

  return (
    <PublicDocsLayout groups={groups} activeSlug="">
      <div className="pb-4">
        <h1 className="max-w-[720px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
          Документация mono.
        </h1>
        <p className="mt-4 max-w-[620px] text-body leading-[1.65] text-agentos-muted">
          Публичные API, AEO и B2A/x402. Руководства и справочники для клиентов и разработчиков.
        </p>

        {/* auto-rows-fr + h-full: три карточки всегда одной высоты, даже если
            описание одной из них длиннее. Единый фон и бордер вместо hover-фона:
            серая карточка под курсором выбивалась из ряда. */}
        <div className="mt-10 grid auto-rows-fr gap-4 md:grid-cols-3">
          {PUBLIC_DOCS.map((doc) => (
            <Link key={doc.slug} href={publicDocHref(doc.slug)} className={CARD_CLASS}>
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

        {/* Стартовый блок — карточка с нумерованными шагами: он должен читаться
            как следующий шаг, а не как ещё один абзац мелким шрифтом. */}
        <section
          aria-labelledby="docs-start"
          className="mt-12 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8"
        >
          <h2 id="docs-start" className="text-h3 font-semibold text-agentos-ink">
            С чего начать
          </h2>
          <p className="mt-2 max-w-[520px] text-small leading-[1.55] text-agentos-muted">
            Три входа в документацию — выберите тот, который ближе к вашей задаче.
          </p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-3">
            {START.map((item) => (
              <li key={item.slug} className="min-w-0">
                <Link
                  href={publicDocHref(item.slug)}
                  className="flex h-full items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-bg p-4 transition-colors hover:border-agentos-graphite hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-soft font-mono text-meta tabular-nums text-agentos-ink"
                  >
                    {item.step}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-ui font-medium leading-snug text-agentos-ink">
                      {item.label}
                    </span>
                    <span className="mt-1 block text-small leading-[1.45] text-agentos-muted">
                      {item.hint}
                    </span>
                  </span>
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className="mt-1 shrink-0 text-agentos-subtle"
                  />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </PublicDocsLayout>
  );
}
