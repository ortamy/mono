import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { LanguageProvider } from '@/components/i18n/language-provider';

/**
 * Общий каркас раздела /admin.
 *
 * Метаданные закрывают весь раздел от индексации: внутренние инструменты не
 * должны попадать в поиск, даже если кто-то оставит ссылку.
 *
 * Защита страниц живёт не здесь, а в `(panel)/layout.tsx`: /admin/login обязан
 * оставаться доступным без сессии, иначе получился бы цикл редиректов.
 *
 * LanguageProvider стоит на весь раздел, а не на отдельные страницы: язык —
 * клиентское состояние (lib/i18n.ts), и при переходе из /admin/login в панель
 * он не должен сбрасываться. Метаданные при этом остаются серверными.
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
  return <LanguageProvider>{children}</LanguageProvider>;
}
