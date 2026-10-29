import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import CasesBody from '@/components/cases/cases-body';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({
  title: 'Кейсы — AI-консьерж, голосовой AI и внедрение под ключ',
  description:
    'Живые демо AI-консьержа для стоматологий и отелей, голосовой AI для клиник и внедрение под ключ. Без выдуманных клиентов — смотрите рабочие сценарии.',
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
