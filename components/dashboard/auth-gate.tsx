'use client';

/**
 * Защита маршрута «Кабинет клиента».
 *
 * Экран проверяется целиком на клиенте намеренно:
 *  - статический экспорт не имеет API-слой на GitHub Pages, поэтому проверять
 *    токен/сесию можно только клиентскими функциями (`lib/accounts/browser`);
 *  - middleware в Next 16 (proxy.ts) для этой фичи не нужен: нет серверных
 *    страниц с реальной авторизацией, есть только клиентский session layer.
 *
 * Пока нет аккаунта — редирект на `/login` с возвратом после входа.
 */

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { currentSnapshot, signOut } from '@/lib/accounts/browser';
import type { AuthSnapshot } from '@/lib/accounts/browser';
import { DashboardSessionProvider } from './dashboard-session';
import { useDashboardI18n } from './i18n';
import { LoadingState } from '@/components/ui/loading-state';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useDashboardI18n();
  const [snapshot, setSnapshot] = useState<AuthSnapshot | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      const result = await currentSnapshot();
      if (cancelled) return;

      if (!result?.account) {
        // Невалидный токен — чистим, чтобы не оставляли «висячую» сессию.
        try {
          await signOut();
        } catch {
          // ignore
        }
        /*
         * Возврат строго на текущий экран: ссылка из письма
         * `/dashboard/aeo/<id>` не должна после входа превращаться в обзор.
         * Только локальный путь — открытый редирект здесь не нужен.
         */
        const next = `${pathname}${window.location.search}`;
        router.replace(`/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setSnapshot(result);
      setChecking(false);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (checking) {
    // Один экран-заглушка: без него флоу перехода по вкладкам может стартовать
    // раньше, чем согласие на авторизацию загрузилось и попало в localStorage.
    return (
      <div className="flex min-h-screen items-center justify-center bg-agentos-bg font-agentos text-agentos-ink">
        <p className="text-[14px] text-agentos-muted"><LoadingState label={t.auth.loading} /></p>
      </div>
    );
  }

  if (!snapshot?.account) {
    return null;
  }

  // Снимок уходит детям контекстом: кабинет узнаёт тариф на первом рендере и
  // не показывает SMB-интерфейс перед Enterprise.
  return <DashboardSessionProvider snapshot={snapshot}>{children}</DashboardSessionProvider>;
}
