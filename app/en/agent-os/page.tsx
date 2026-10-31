import type { Metadata } from 'next';
import AgentOsLanding from '@/components/agent-os/agent-os-landing';
import { agentOsCopy } from '@/components/agent-os/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN version of the flagship Agent OS landing page.
 *
 * The English offer is the primary one for founders and CTOs; /agent-os keeps
 * the Russian twin. Both routes follow the site theme: the wrapper sets no
 * `data-theme`. Only the hero console mockup is pinned dark, so it reads as a
 * product screenshot on the light page. hreflang is declared by both routes so
 * the pair is discoverable without relying on the locale switch.
 */
const copy = agentOsCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/agent-os',
  languages: { ru: '/agent-os', en: '/en/agent-os', 'x-default': '/agent-os' },
});

export default function EnAgentOsPage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <AgentOsLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
