import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AGENT_CASES, getAgentCase } from '@/data/agent-cases';
import AgentCaseView from '@/components/agents/agent-case-view';
import { buildMetadata } from '@/lib/meta';

/**
 * Английская страница кейса: /en/ai-agents/work/[slug].
 * Те же секции, что у русской, с lang="en" и локализованными текстами кейса.
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return AGENT_CASES.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const item = getAgentCase(slug, 'en');
  if (!item) return { title: 'Case not found' };
  return buildMetadata({
    title: `${item.title} — AI agent`,
    description: `${item.agentType}. ${item.subtitle}`,
    path: `/en/ai-agents/work/${slug}`,
    languages: { ru: `/ai-agents/work/${slug}`, en: `/en/ai-agents/work/${slug}` },
  });
}

export default async function EnAgentCasePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = getAgentCase(slug, 'en');
  if (!item) notFound();
  return <AgentCaseView item={item} lang="en" />;
}
