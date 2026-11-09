import { redirect } from 'next/navigation';

/**
 * Старая панель настроек виджета.
 *
 * После Большого взрыва кабинет — это Agent OS: подписка, кредиты и агенты.
 * Настройки базы знаний/виджета относятся к снесённому контуру AI-Консьержа
 * старой модели, поэтому маршрут больше не рендерит `DashboardShell`.
 */
export default function DashboardSettingsPage() {
  redirect('/dashboard');
}
