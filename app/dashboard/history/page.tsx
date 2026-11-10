import type { Metadata } from 'next';

import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';
import AgentHistoryPage from '@/components/marketplace/agent-history';

/**
 * `/dashboard/history` — история прогонов купленных агентов.
 *
 * Отдельный маршрут, а не вкладка внутри `/dashboard`: вкладки кабинета
 * выбираются по сегменту аккаунта (`lib/dashboard-tabs.ts`), а история нужна
 * любому клиенту Marketplace независимо от сегмента. Сессию проверяет
 * `AuthGate`, данные — tenant-scoped `/api/dashboard/agent-runs`.
 *
 * Закрыт от индексации: внутренний экран клиента.
 */

export const metadata: Metadata = {
  title: 'История прогонов — кабинет',
  description: 'Отчёты, которые сгенерировали купленные AI-агенты: дата, роль и текст результата.',
  robots: { index: false, follow: false },
};

export default function DashboardHistoryPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <AgentHistoryPage />
      </AuthGate>
    </LanguageProvider>
  );
}
