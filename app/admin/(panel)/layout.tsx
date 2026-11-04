import type { ReactNode } from 'react';

import AdminGate from '@/components/admin/admin-gate';
import DevModeProvider from '@/components/admin/dev-mode-provider';

/**
 * Защищённая часть админки (/admin, /admin/leads).
 *
 * Страницы внутри группы `(panel)` не попадают в URL — группа нужна только
 * для того, чтобы AdminGate не накрыл /admin/login и не создал цикл редиректов.
 *
 * Developer Mode стоит здесь, а не внутри `admin-dashboard.tsx`: layout
 * сохраняется при переходах между вкладками, поэтому SSE-поток и журнал не
 * пересоздаются на каждом `/admin/<tab>`. Провайдер внутри `AdminGate`, значит
 * монтируется только после проверки сессии.
 */

export default function AdminPanelLayout({ children }: { children: ReactNode }) {
  return (
    <AdminGate>
      <DevModeProvider>{children}</DevModeProvider>
    </AdminGate>
  );
}
