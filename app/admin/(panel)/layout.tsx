import type { ReactNode } from 'react';

import AdminGate from '@/components/admin/admin-gate';

/**
 * Защищённая часть админки (/admin, /admin/leads).
 *
 * Страницы внутри группы `(panel)` не попадают в URL — группа нужна только
 * для того, чтобы AdminGate не накрыл /admin/login и не создал цикл редиректов.
 */

export default function AdminPanelLayout({ children }: { children: ReactNode }) {
  return <AdminGate>{children}</AdminGate>;
}
