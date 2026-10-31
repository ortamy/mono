import type { Metadata } from 'next';
import EnterpriseLanding from '@/components/enterprise/enterprise-landing';
import { enterpriseCopy } from '@/components/enterprise/copy';
import { EnterpriseFooter } from '@/components/enterprise/ui';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия enterprise-лендинга.
 *
 * Пара живёт в app/en/enterprise: русская версия — канонический адрес
 * /enterprise, английская — /en/enterprise, как у /agent-os и /agentic.
 * Переключатель локали (lib/locale.ts) считает эту пару переведённой, а proxy
 * отдаёт `<html lang="ru">` уже в первом HTML.
 *
 * Общий `SiteHeader` рендерит сама страница, как /agent-os: бургер-меню,
 * переключатель языка и тема — часть хрома сайта, а не настройка кампании.
 * Подпись раздела берётся из lib/sections.ts, поэтому логотип читается
 * «mono. / enterprise» без пропсов.
 */
const copy = enterpriseCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/enterprise',
  languages: { ru: '/enterprise', en: '/en/enterprise', 'x-default': '/enterprise' },
});

export default function EnterprisePage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <EnterpriseLanding lang="ru" />
      </main>

      <EnterpriseFooter lang="ru" />
    </div>
  );
}
