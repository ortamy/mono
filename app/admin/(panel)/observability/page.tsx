import type { Metadata } from 'next';

import ObservabilitySurface from '@/components/admin/observability-surface';

/**
 * /admin/observability — стоимость прогонов и шаги трейса.
 *
 * Внутри три подтаба: «Трейсы» — журнал прогонов, «FinOps» — агрегат
 * `GET /api/admin/finops`, «Ops» — LLM/токены, ошибки API и warnings из
 * `/api/admin/metrics`. Подтабы держит клиентский `observability-surface.tsx`,
 * поэтому страница остаётся серверной.
 *
 * Отдельная страница, а не вкладка в `admin-dashboard.tsx`: таймлайн — журнал
 * для разбора инцидентов и маржи, а не ежедневный рабочий раздел; ему не нужны
 * 22 вкладки, общий polling и состояние SPA. Layout `(panel)` уже закрывает
 * страницу админ-сессией и монтирует Developer Mode, поэтому доступ тот же.
 */

export const metadata: Metadata = {
  title: 'Наблюдаемость',
  description: 'Стоимость прогонов агентов, шаги трейса, FinOps и Ops-метрики.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminObservabilityPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <main className="mx-auto w-full max-w-[1100px] px-3 py-4 sm:px-4">
        <ObservabilitySurface />
      </main>
    </div>
  );
}
