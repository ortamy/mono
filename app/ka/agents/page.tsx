import { AGENT_CASES } from '@/data/agent-cases';
import { buildMetadata } from '@/lib/meta';

export const metadata = buildMetadata({
  title: 'AI-агенты — ka',
  description: 'AI-агенты для e-commerce и SaaS.',
  path: '/ka/agents',
  languages: { ru: '/agents', en: '/en/agents', ka: '/ka/agents' },
});

export function generateStaticParams() {
  return AGENT_CASES.map((c) => ({ slug: c.slug }));
}

export default function KaAgentsPage() {
  return (
    <main id="main-content">
      <h1>ka — агенты (заглушка)</h1>
    </main>
  );
}