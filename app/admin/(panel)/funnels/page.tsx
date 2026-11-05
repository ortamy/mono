import type { Metadata } from 'next';

import FunnelsPanel from '@/components/admin/funnels-panel';

/**
 * /admin/funnels — путь клиента от входа до продукта.
 *
 * Отдельный адрес, как у `/admin/analytics`: вкладка живёт в SPA, а прямая
 * ссылка нужна для закладок и для перехода из сигналов. Панель клиентская:
 * серверный рендер данных в админке запрещён — RSC-запросы `proxy.ts`
 * пропускает без проверки куки, поэтому цифры читаются только через
 * защищённый `/api/admin/funnels`.
 */

export const metadata: Metadata = {
  title: 'Воронки',
  description: 'Путь клиента: этапы, конверсия, узкие места и здоровье платёжного контура.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminFunnelsPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <main className="mx-auto w-full max-w-[1100px] px-3 py-4 sm:px-4">
        <FunnelsPanel />
      </main>
    </div>
  );
}
