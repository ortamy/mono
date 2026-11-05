import type { Metadata } from 'next';

import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';
import MyAgentsPage from '@/components/marketplace/my-agents';

/**
 * «Мои агенты» — купленные и подключённые агенты Marketplace.
 *
 * Отдельный адрес внутри кабинета: список живёт в API
 * (`GET /api/marketplace/entitlements`), а кабинет — клиентский SPA с вкладками,
 * поэтому ссылку на этот экран можно дать в переписке и открыть сразу нужный
 * раздел. Глубокие ссылки кабинета уже работают так же (`/dashboard/settings`).
 *
 * Сессия — через `AuthGate` (как у остальных страниц кабинета): без аккаунта
 * пользователь уходит на /login. Тексты — из словаря Marketplace, поэтому
 * страница живая в обеих локалях без дублирования дерева маршрутов.
 *
 * Закрыта от индексации: внутренний экран клиента.
 */

export const metadata: Metadata = {
  title: 'Мои агенты — кабинет клиента',
  description:
    'Купленные AI-агенты: тариф, срок доступа, остаток лимита и запуск агента в кабинете mono.',
  robots: { index: false, follow: false },
};

export default function DashboardAgentsPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <MyAgentsPage />
      </AuthGate>
    </LanguageProvider>
  );
}
