import type { Metadata } from 'next';
import EnterpriseOsLanding from '@/components/enterprise-os/landing';
import { enterpriseOsCopy } from '@/components/enterprise-os/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия лендинга Enterprise OS.
 *
 * Пара живёт в app/en/enterprise-os: канонический адрес продукта — /enterprise-os,
 * английская копия — /en/enterprise-os, как у /agent-os и /enterprise.
 * Переключатель локали (lib/locale.ts) считает эту пару переведённой, а proxy
 * отдаёт `<html lang="ru">` уже в первом HTML.
 *
 * Раздел в логотипе подписан «enterprise-os» (lib/sections.ts), а общий
 * `SiteHeader` рендерит сама страница — бургер, язык и тема остаются частью
 * хрома сайта, как на /agent-os и /enterprise.
 */
const copy = enterpriseOsCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/enterprise-os',
  languages: { ru: '/enterprise-os', en: '/en/enterprise-os', 'x-default': '/enterprise-os' },
});

export default function EnterpriseOsPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <EnterpriseOsLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
