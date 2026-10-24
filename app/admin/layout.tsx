import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * Общий каркас раздела /admin.
 *
 * Метаданные закрывают весь раздел от индексации: внутренние инструменты не
 * должны попадать в поиск, даже если кто-то оставит ссылку.
 *
 * Защита страниц живёт не здесь, а в `(panel)/layout.tsx`: /admin/login обязан
 * оставаться доступным без сессии, иначе получился бы цикл редиректов.
 */

export const metadata: Metadata = {
  title: {
    default: 'Админка mono',
    template: '%s · Админка mono',
  },
  description: 'Внутренняя панель mono: лиды, клиенты и аналитика.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
