import type { Metadata } from 'next';
import DashboardShell from '@/components/dashboard/dashboard-shell';
import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';

/**
 * Отдельный адрес «Настроек» внутри кабинета.
 *
 * Кабинет — SPA-экран с вкладками, но настройки получили собственный URL:
 * на них ссылается меню профиля в шапке (/dashboard/settings), так что ссылку
 * можно дать в переписке с клиентом и открыть сразу нужный раздел. Сайдбар
 * остаётся вкладками — переключение не перезагружает страницу и не теряет
 * несохранённые поля.
 */

export const metadata: Metadata = {
  title: 'Настройки — кабинет клиента',
  description:
    'Название компании, домен виджета, выключатель бота и настройки интеграций в кабинете mono.',
  robots: { index: false, follow: false },
};

export default function DashboardSettingsPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <DashboardShell initialTab="settings" />
      </AuthGate>
    </LanguageProvider>
  );
}
