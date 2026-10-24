import type { Metadata } from 'next';
import DashboardShell from '@/components/dashboard/dashboard-shell';
import AuthGate from '@/components/dashboard/auth-gate';

/**
 * Кабинет клиента.
 *
 * Теперь закрыт AuthGate: если пользователя нет в сессии — редирект на /login.
 * Если есть — lands on dashboard сразу с его аккаунтом.
 */

export const metadata: Metadata = {
  title: 'Кабинет клиента',
  description:
    'Демо-кабинет клиента mono.: статус подписки, база знаний AI-консьержа, последние диалоги и скрипт установки виджета.',
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return (
    <AuthGate>
      <DashboardShell />
    </AuthGate>
  );
}