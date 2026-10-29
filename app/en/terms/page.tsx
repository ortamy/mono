import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import { loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import type { PrivacyConfig } from '@/lib/data-types';

/**
 * /en/terms — английские условия использования.
 *
 * Текст лежит в content/en/terms.json (полный перевод data/terms.json) — так же,
 * как /en/privacy читает content/en/privacy.json. Английская версия нужна в том
 * числе потому, что в подвале EN-страниц ссылка «Terms of use» не может вести на
 * русский /terms: клиент с запада попадал бы в текст, которого не понимает.
 *
 * Разметка — тот же .legal-page, что у /terms и /en/privacy.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Terms of Use',
  description: 'Terms of use of the mono. website and services: payment, subscription, data and liability.',
  path: '/en/terms',
  languages: { ru: '/terms', en: '/en/terms', 'x-default': '/terms' },
});

export default function EnTermsPage() {
  const terms = loadJSON<PrivacyConfig>('en/terms.json');

  return (
    <div lang="en">
      {/* Шапка вне контейнера: внутри max-w она уже вьюпорта и ломала
          мобильную ширину страницы — та же причина, что на /terms. */}
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <article className="legal-page">
          <p className="eyebrow">/ LEGAL</p>
          <h1>{terms.title}</h1>
          <p className="page-sub">{terms.intro}</p>
          <p className="legal-updated">Last updated: {terms.updated}</p>
          {terms.sections.map((section) => (
            <section key={section.heading}>
              <h2>{section.heading}</h2>
              <p>{section.body}</p>
            </section>
          ))}
        </article>
      </main>
      <SiteFooter lang="en" />
    </div>
  );
}
