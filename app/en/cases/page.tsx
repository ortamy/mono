import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import CasesBody from '@/components/cases/cases-body';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({
  title: 'Cases — AI concierge, voice AI and turnkey implementation',
  description:
    'Live demos of AI concierge for dental clinics and hotels, voice AI for clinics and turnkey implementation. No invented clients — see working scenarios.',
  path: '/en/cases',
  languages: { ru: '/cases', en: '/en/cases', 'x-default': '/cases' },
});

export default function EnCasesPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <CasesBody lang="en" />
      <SiteFooter lang="en" />
    </div>
  );
}
