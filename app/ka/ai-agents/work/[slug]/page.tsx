import type { Metadata } from 'next';
import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';
import { AGENT_CASES } from '@/data/agent-cases';

/**
 * /ka/ai-agents/work/[slug] раньше отдавал заглушку на русском («ka — кейс slug
 * (заглушка)») без метаданных и noindex. Теперь это та же честная грузинская
 * плашка, что и остальные непереведённые страницы: перевода нет, кнопка ведёт
 * на русскую версию того же кейса.
 *
 * generateStaticParams оставлен: маршрут собирается статически, а slug нужен
 * для ссылки на русскую страницу кейса.
 */
export const dynamic = 'force-static';

export function generateStaticParams() {
  return AGENT_CASES.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return {
    ...buildMetadata({
      title: 'ქართული თარგმანი ჯერ არ არის',
      description: 'ამ გვერდის ქართული ვერსია ჯერ არ არსებობს. რუსული ვერსია იგივე გვერდია.',
      path: `/ka/ai-agents/work/${slug}`,
    }),
    robots: { index: false, follow: true },
  };
}

export default async function KaAgentWorkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <UnderConstruction lang="ka" fallbackHref={`/ai-agents/work/${slug}/`} />;
}
