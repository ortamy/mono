import type { Metadata } from 'next';
import AgentOsLanding from '@/components/agent-os/agent-os-landing';
import { agentOsCopy } from '@/components/agent-os/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия флагманской страницы Agent OS.
 *
 * Пара живёт в app/en/agent-os: английская версия — канонический оффер для
 * международных CTO, русская — та же структура с переведённым словарём.
 * Страница следует общей теме сайта, как остальные маркетинговые лендинги:
 * обёртка не ставит `data-theme`. Тёмным в обеих темах остаётся только мокап
 * консоли в hero — он сам включает тёмный скоуп на своей рамке.
 */
const copy = agentOsCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/agent-os',
  languages: { ru: '/agent-os', en: '/en/agent-os', 'x-default': '/agent-os' },
});

export default function AgentOsPage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <AgentOsLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
