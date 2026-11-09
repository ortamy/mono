import type { Metadata } from 'next';

import { AgentOsPricing } from '@/components/pricing/agent-os-pricing';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /pricing — Agent OS и агенты.
 *
 * После Большого взрыва страница больше не продаёт три уровня студийного
 * внедрения: основной продукт — подписка Agent OS $29/мес с 1000 кредитов.
 * Внедрение осталось одной строкой для Enterprise.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Agent OS — $29/мес: кабинет, 1000 кредитов и агенты',
  description:
    'Agent OS за $29/мес: кабинет, 1000 общих кредитов и покупка готовых AI-агентов от $49/мес. Оплата картой или криптой, доступ сразу после подтверждения.',
  path: '/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/pricing' },
});

export default function PricingPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <AgentOsPricing lang="ru" />
      <SiteFooter lang="ru" />
    </div>
  );
}
