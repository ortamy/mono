import type { Metadata } from 'next';
import DashboardShell from '@/components/dashboard/dashboard-shell';

/**
 * Кабинет клиента. Пока это демонстрация интерфейса на моковых данных из
 * lib/dashboard-mock.ts: ни авторизации, ни запросов в Supabase здесь ещё нет.
 *
 * Страница закрыта от индексации: это не публичный раздел сайта, а личный
 * кабинет, и в поиске ему делать нечего.
 *
 * Shell вынесен в клиентский компонент, а сама страница остаётся серверной —
 * так у неё есть собственные метаданные (title/description), которых не может
 * быть у файла с 'use client'.
 */
export const metadata: Metadata = {
  title: 'Кабинет клиента',
  description:
    'Демо-кабинет клиента mono.: статус подписки, база знаний AI-консьержа, последние диалоги и скрипт установки виджета.',
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return <DashboardShell />;
}
