import type { Metadata } from 'next';

import AccountSettingsForm from '@/components/dashboard/account-settings-form';
import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';

/**
 * Настройки аккаунта клиента.
 *
 * Живой экран вернулся вместо редиректа: без домена запуск агента падает с
 * `no-domain`, поэтому клиенту нужна точка, где он задаёт сайт. Сессия и
 * снимок аккаунта — через `AuthGate` (как на обзоре Agent OS), сам домен
 * сохраняется через `PATCH /api/account/me`.
 *
 * Закрыта от индексации: внутренний экран клиента.
 */

export const metadata: Metadata = {
  title: 'Настройки',
  robots: { index: false, follow: false },
};

export default function DashboardSettingsPage() {
  return (
    <LanguageProvider>
      <AuthGate>
        <AccountSettingsForm />
      </AuthGate>
    </LanguageProvider>
  );
}
