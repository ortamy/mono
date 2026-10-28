import type { Metadata } from 'next';

import { AuthScreen, authMetadata } from '@/components/auth/auth-screen';

/**
 * Регистрация.
 *
 * Страница серверная (экспортирует метаданные), форма внутри — клиентская:
 * только там есть доступ к localStorage и запросам к /api/account/register.
 * Такой раскол нужен, чтобы страница собиралась статическим экспортом.
 */

export const metadata: Metadata = authMetadata(
  'Регистрация компании',
  'Создайте аккаунт AI-консьержа для бизнеса: ключ выдаётся сразу, 200 диалогов бесплатно, без карты.',
);

export default function RegisterPage() {
  return (
    <AuthScreen
      mode="register"
      title="Создать аккаунт"
      subtitle="Ключ и 200 бесплатных диалогов появятся сразу после регистрации."
    />
  );
}
