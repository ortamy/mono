import { redirect } from 'next/navigation';

/**
 * Старая панель интеграций виджета.
 *
 * Интеграции принадлежали прежнему кабинету; Agent OS-обзор их не показывает.
 * Маршрут сохранён как редирект, чтобы старые ссылки не падали в 404.
 */
export default function DashboardIntegrationsPage() {
  redirect('/dashboard');
}
