import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AGENT_CASES, getAgentCase } from '@/data/agent-cases';
import { canonicalPageUrl } from '@/lib/site';

/**
 * Снятый адрес кейса: /en/agents/work/[slug] → /en/ai-agents/work/[slug]
 * (реструктуризация 2026-11-05).
 *
 * Серверный 301 объявлен в lib/agents-redirects.mjs (правило /en/agents/:path*
 * покрывает и кейсы) и подключается через next.config.mjs. Заглушка нужна
 * статическому экспорту: GitHub Pages не собирает redirects() вовсе, и без неё
 * каждая старая ссылка на кейс отдавала бы 404.
 *
 * `generateStaticParams` перечисляет слаги из AGENT_CASES — тот же источник, что
 * у настоящих страниц, поэтому список заглушек не разъедется с данными.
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
  return {
    title: item ? `${item.title} — AI agent` : 'Case not found',
    description: 'This case page moved to the AI agents section.',
    robots: { index: false, follow: false },
    alternates: { canonical: canonicalPageUrl(`/en/ai-agents/work/${slug}`) },
  };
}

export default async function EnAgentCaseRedirectStub({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const item = getAgentCase(slug);
  if (!item) notFound();

  const target = `/en/ai-agents/work/${slug}/`;

  return (
    <main
      lang="en"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content={`0;url=${target}`} />
      <div className="max-w-[440px] text-center">
        <p className="text-eyebrow uppercase text-agentos-faint">This page has moved</p>
        <h1 className="mt-3 text-h3-lg">The case moved to AI agents</h1>
        <p className="mt-3 text-small text-agentos-muted">
          Agent development is now the “AI agents for business” section: the case lives at a new address.
        </p>
        <Link
          href={`/en/ai-agents/work/${slug}`}
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Open
        </Link>
      </div>
    </main>
  );
}
