import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AGENT_CASES, getAgentCase } from '@/data/agent-cases';
import { canonicalPageUrl } from '@/lib/site';

/**
 * Снятый адрес кейса: /ka/agents/work/[slug] → /ka/ai-agents/work/[slug]
 * (реструктуризация 2026-11-05).
 *
 * Серверный 301 объявлен в lib/agents-redirects.mjs (правило /ka/agents/:path*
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
    title: item ? `${item.title} — AI-агент` : 'Кейс не найден',
    description: 'Страница кейса переехала в раздел AI-агентов.',
    robots: { index: false, follow: false },
    alternates: { canonical: canonicalPageUrl(`/ka/ai-agents/work/${slug}`) },
  };
}

export default async function AgentCaseRedirectStub({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const item = getAgentCase(slug);
  if (!item) notFound();

  const target = `/ka/ai-agents/work/${slug}/`;

  return (
    <main
      lang="ru"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content={`0;url=${target}`} />
      <div className="max-w-[440px] text-center">
        <p className="text-eyebrow uppercase text-agentos-faint">Раздел переехал</p>
        <h1 className="mt-3 text-h3-lg">Кейс переехал в AI-агенты</h1>
        <p className="mt-3 text-small text-agentos-muted">
          Разработка агентов стала разделом «AI-агенты для бизнеса»: кейс доступен по новому адресу.
        </p>
        <Link
          href={`/ka/ai-agents/work/${slug}`}
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Перейти
        </Link>
      </div>
    </main>
  );
}
