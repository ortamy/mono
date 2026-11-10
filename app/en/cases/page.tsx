import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import CasesBody from '@/components/cases/cases-body';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({
  title: 'Usage scenarios — AI agents in real business processes',
  description:
    'See how AI agents work in real business scenarios: dental clinics, hotels, clinics and turnkey implementation. Every demo is an interactive automation example.',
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
