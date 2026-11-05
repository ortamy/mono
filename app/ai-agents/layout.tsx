import type { Metadata } from 'next';
import '../design/design.css';
import DesignShell from '@/components/design/design-shell';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * Оболочка /ai-agents: та же тема, что у /design (DesignShell — две темы
 * интерфейса), но шапка своя: якорная навигация по блокам лендинга,
 * а не ссылки на портфолио. Стили темы — из app/design/design.css.
 *
 * Страница в sitemap с 10.10.2026 (см. app/sitemap.ts), поэтому метаданные
 * собираются обычным buildMetadata с canonical, а не absolute-заголовком.
 */
export const metadata: Metadata = buildMetadata({
  title: 'AI-агенты: сборка под задачи бизнеса',
  description:
    'AI-агенты поддержки, продаж, контента и аналитики: пилот за 2 недели, продакшен за месяц. Кейсы, тарифы и процесс внедрения.',
  path: '/ai-agents',
  languages: { ru: '/ai-agents', en: '/en/ai-agents' },
});

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DesignShell section="agents" header={<SiteHeader />}>
      {children}
    </DesignShell>
  );
}
