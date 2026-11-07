import type { Metadata } from 'next';

import AgentOsOverview from '@/components/dashboard/agent-os-overview';
import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';

/**
 * Agent OS — обзор кабинета.
 *
 * После Большого взрыва это не виджет-кабинет с базой знаний и диалогами, а
 * подписка Agent OS: статус, общий пул кредитов и купленные агенты. Данные
 * приходят из `/api/marketplace/access` и `/api/marketplace/entitlements`
 * (subscriptions/entitlements), а не из `accounts.plan`.
 *
 * Старые панели (`/dashboard/settings`, `/dashboard/integrations`) остаются на
 * своих адресах до Шага 4; здесь — единственная точка входа в OS.
 */

export const metadata: Metadata = {
  title: 'Agent OS — кабинет',
  description:
    'Подписка Agent OS, купленные AI-агенты и остаток кредитов: запуск, доступ и сроки в одном кабинете.',
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <AgentOsOverview />
      </AuthGate>
    </LanguageProvider>
  );
}
