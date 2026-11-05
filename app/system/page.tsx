import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * /system больше не отдельный лендинг: SMB-оффер «Система лидов» стал первым
 * уровнем единого хаба решений (/for-small-business), рядом с Agent OS и Enterprise.
 *
 * Почему страница-заглушка, а не только 301: серверный редирект объявлен в
 * next.config.mjs (301 на /for-small-business/), но статический экспорт на GitHub Pages
 * редиректов не умеет — блок redirects() там не собирается вовсе. Без этого
 * файла старая ссылка на /system/ отдавала бы 404. Такой же приём уже
 * используется в app/robots/page.tsx и app/en/ai-agents/pipeline/page.tsx:
 * meta refresh + noindex.
 *
 * canonical ведёт на новый адрес, чтобы краулер не считал заглушку отдельной
 * страницей, даже если увидит её до 301.
 */
export const metadata: Metadata = {
  title: 'Решения переехали',
  description: 'Лендинг «Система лидов» стал первым уровнем хаба решений: сайт с AI-консьержем, Agent OS и Enterprise.',
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/for-small-business') },
};

export default function SystemPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased">
      <meta httpEquiv="refresh" content="0;url=/for-small-business/" />
      <div className="max-w-[440px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">Раздел переехал</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Решения теперь в одном месте</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          Сайт с AI-консьержем, Agent OS для среднего бизнеса и Enterprise-архитектура — на одной странице.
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
