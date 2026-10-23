import { AGENT_CASES } from '@/data/agent-cases';
import { buildMetadata } from '@/lib/meta';

export const dynamic = 'force-static';

export function generateStaticParams() {
  return AGENT_CASES.map((c) => ({ slug: c.slug }));
}

export default async function KaAgentWorkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <main id="main-content">
      <h1>ka — кейс {slug} (заглушка)</h1>
    </main>
  );
}