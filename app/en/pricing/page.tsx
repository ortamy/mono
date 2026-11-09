import type { Metadata } from 'next';

import { AgentOsPricing } from '@/components/pricing/agent-os-pricing';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/pricing — английский двойник страницы Agent OS.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Agent OS — $29/mo: dashboard, 1000 credits and agents',
  description:
    'Agent OS for $29/mo: the dashboard, 1000 shared credits and ready-made AI agents from $49/mo. Pay by card or crypto; access is granted after confirmation.',
  path: '/en/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/pricing' },
});

export default function EnPricingPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <AgentOsPricing lang="en" />
      <SiteFooter lang="en" />
    </div>
  );
}
