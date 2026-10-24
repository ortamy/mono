import type { Metadata } from 'next';

import AdminLoginForm from '@/components/admin/admin-login-form';

/**
 * Вход в админку. Страница публичная (иначе до формы было бы не добраться),
 * но не содержит никаких данных: всё, что видит неавторизованный посетитель,
 * это форма. Проверка кредов — на сервере, в /api/admin/login.
 */

export const metadata: Metadata = {
  title: 'Вход в админку',
  description: 'Вход в панель управления mono.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLoginPage() {
  return <AdminLoginForm />;
}
