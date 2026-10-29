import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import { loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import type { PrivacyConfig } from '@/lib/data-types';

/**
 * /en/privacy — английская политика конфиденциальности.
 *
 * Текст лежит в content/en/privacy.json (перевод data/policy.json) — так же,
 * как русская версия читает data/policy.json, поэтому правка формулировок не
 * требует сборки страницы. Разметка — тот же .legal-page, что у /privacy.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Privacy Policy',
  description: 'How mono collects, uses and deletes personal data.',
  path: '/en/privacy',
  languages: { ru: '/privacy', en: '/en/privacy', 'x-default': '/en/privacy' },
});

export default function EnPrivacyPage() {
  const policy = loadJSON<PrivacyConfig>('en/privacy.json');

  return (
    <div lang="en">
      {/* Шапка вне контейнера: внутри max-w она уже вьюпорта и ломала
          мобильную ширину страницы — та же причина, что на /privacy. */}
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <article className="legal-page">
          <p className="eyebrow">/ LEGAL</p>
          <h1>{policy.title}</h1>
          <p className="page-sub">{policy.intro}</p>
          <p className="legal-updated">Last updated: {policy.updated}</p>
          {policy.sections.map((section) => (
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
