import type { Metadata } from 'next';
import '../../design/design.css';
import DesignShell from '@/components/design/design-shell';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * Оболочка /en/agents: та же тема и шапка, что у русского /agents.
 * Canonical — английский путь; hreflang указывает на обе локали.
 */
export const metadata: Metadata = buildMetadata({
  title: 'AI agents built for business workflows',
  description:
    'Support, sales, content, and analytics AI agents: a 2-week pilot, production in a month. Cases, pricing, and implementation.',
  path: '/en/agents',
  languages: { ru: '/agents', en: '/en/agents' },
});

export default function EnAgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DesignShell section="agents" header={<SiteHeader />}>
      {children}
    </DesignShell>
  );
}
