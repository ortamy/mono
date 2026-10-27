import type { Metadata } from 'next';
import DashboardShell from '@/components/dashboard/dashboard-shell';
import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';

/**
 * Отдельный адрес панели интеграций внутри кабинета.
 *
 * Кабинет — SPA-экран с вкладками, но интеграции получили собственный URL:
 * так на них можно дать ссылку в переписке с клиентом и открыть сразу нужный
 * раздел. Сам сайдбар остаётся вкладками — переключение не перезагружает
 * страницу и не теряет несохранённые поля.
 */

export const metadata: Metadata = {
  title: 'Интеграции — кабинет клиента',
  description:
    'Вебхук для заявок, чтение занятости из ICS-календаря и подключение сложных систем по запросу.',
  robots: { index: false, follow: false },
};

export default function DashboardIntegrationsPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <DashboardShell initialTab="integrations" />
      </AuthGate>
    </LanguageProvider>
  );
}
