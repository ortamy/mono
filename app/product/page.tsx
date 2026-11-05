import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * /product больше не страница: единственный оффер, который она продавала
 * (разработка сайтов и ИИ-агентов под ключ), стал основой хаба решений —
 * /for-small-business. Уникальные блоки оттуда переехали туда же: freemium и шаблон
 * базы знаний (components/solutions/freemium-block.tsx) и процесс запуска.
 *
 * Почему заглушка, а не только 301: редирект объявлен в next.config.mjs, но
 * статический экспорт (GitHub Pages) его не собирает, и без файла адрес отдавал
 * бы 404. Тот же приём — app/robots/page.tsx и app/en/ai-agents/pipeline/page.tsx.
 *
 * canonical уводит вес на хаб: даже если краулер увидит заглушку до 301, она не
 * станет отдельной страницей в индексе.
 */
export const metadata: Metadata = {
  title: 'Разработка переехала в «Решения»',
  description: 'Сайты и ИИ-агенты под ключ теперь на странице решений: три уровня автоматизации и единая смета.',
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/for-small-business') },
};

export default function ProductPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased">
      <meta httpEquiv="refresh" content="0;url=/for-small-business/" />
      <div className="max-w-[440px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">Раздел переехал</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Разработка под ключ — в «Решениях»</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          Сайт с AI-консьержем, Agent OS и Enterprise-архитектура теперь на одной странице, с одной сметой.
        </p>
        <Link
          href="/for-small-business"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
        >
          Открыть решения
        </Link>
      </div>
    </main>
  );
}
