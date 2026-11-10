import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import CasesBody from '@/components/cases/cases-body';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({
  title: 'Сценарии использования — AI-агенты в реальных бизнес-процессах',
  description:
    'Посмотрите, как AI-агенты работают в реальных бизнес-сценариях: стоматологии, отели, клиники и внедрение под ключ. Каждое демо — интерактивный пример автоматизации.',
  path: '/cases',
  languages: { ru: '/cases', en: '/en/cases', 'x-default': '/cases' },
});

export default function CasesPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <CasesBody lang="ru" />
      <SiteFooter />
    </div>
  );
}
