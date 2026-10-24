import type { Metadata } from 'next';

import { AuthScreen, authMetadata } from '@/components/auth/auth-screen';

/** Вход. Метаданные — на сервере, форма — клиентская (см. app/register/page.tsx). */

export const metadata: Metadata = authMetadata(
  'Вход в кабинет',
  'Войдите в кабинет AI-консьержа: база знаний, диалоги и ключ для виджета.',
);

export default function LoginPage() {
  return (
    <AuthScreen
      mode="login"
      title="Войти"
      subtitle="Введите email и пароль, которые указали при регистрации."
    />
  );
}
