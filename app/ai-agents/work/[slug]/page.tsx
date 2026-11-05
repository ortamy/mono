import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AGENT_CASES, getAgentCase } from '@/data/agent-cases';
import AgentCaseView from '@/components/agents/agent-case-view';
import { buildMetadata } from '@/lib/meta';

/**
 * Страница кейса AI-агента: /ai-agents/work/[slug].
 * Общие секции вынесены в AgentCaseView — английская копия живёт в /en/ai-agents.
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
  const item = getAgentCase(slug);
  if (!item) return { title: 'Кейс не найден' };
  return buildMetadata({
    title: `${item.title} — AI-агент`,
    description: `${item.agentType}. ${item.subtitle}`,
    path: `/ai-agents/work/${slug}`,
    languages: { ru: `/ai-agents/work/${slug}`, en: `/en/ai-agents/work/${slug}` },
  });
}

export default async function AgentCasePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = getAgentCase(slug);
  if (!item) notFound();
  return <AgentCaseView item={item} lang="ru" />;
}
