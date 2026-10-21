import { AGENT_CASES } from '@/data/agent-cases';
import { buildMetadata } from '@/lib/meta';

export const dynamic = 'force-static';

export function generateStaticParams() {
  return AGENT_CASES.map((c) => ({ slug: c.slug }));
}

export default function KaAgentWorkPage({ params }: { params: { slug: string } }) {
  return (
    <main id="main-content">
      <h1>ka — кейс {params.slug} (заглушка)</h1>
    </main>
  );
}