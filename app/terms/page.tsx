import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import { loadDataJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import type { PrivacyConfig } from '@/lib/data-types';

export const metadata: Metadata = buildMetadata({
  title: 'Условия использования',
  description: 'Условия использования сайта и услуг mono: оплата, подписка, данные и ответственность.',
  path: '/terms',
  // Английская копия — /en/terms: пара объявляет друг друга, иначе обе версии
  // конкурируют в выдаче как дубли.
  languages: { ru: '/terms', en: '/en/terms', 'x-default': '/terms' },
});

/**
 * Условия использования. Формат и вёрстка совпадают с /privacy: обе страницы
 * читают JSON из data/, поэтому юристу не нужно править JSX ради текста.
 */
export default function TermsPage() {
  const terms = loadDataJSON<PrivacyConfig>('terms.json');

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <article className="legal-page">
          <p className="eyebrow">/ LEGAL</p>
          <h1>{terms.title}</h1>
          <p className="page-sub">{terms.intro}</p>
          <p className="legal-updated">Обновлено: {terms.updated}</p>
          {terms.sections.map((section) => (
            <section key={section.heading}>
              <h2>{section.heading}</h2>
              <p>{section.body}</p>
            </section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
