'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { adminSession } from '@/lib/admin/client';
import { useAdminI18n } from './i18n';
import { ThinkingOrb } from './ThinkingOrb';

/**
 * Защита страниц админки.
 *
 * Решение принимает сервер: клиент спрашивает `/api/admin/session`, а тот
 * проверяет подписанную HttpOnly-куку. Пока ответа нет — показываем только
 * заглушку, поэтому данные клиентов не мелькают перед неавторизованным
 * посетителем.
 *
 * Без сессии — редирект на /admin/login: обычный клиент видит ровно форму
 * входа, а не экран с внутренними инструментами. Если API на хосте нет
 * (статический экспорт), редирект тоже срабатывает — форма сама объяснит,
 * что вход доступен только на серверной версии.
 */

type GateState = 'checking' | 'redirecting' | 'ok';

export default function AdminGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useAdminI18n();
  const [state, setState] = useState<GateState>('checking');

  useEffect(() => {
    let cancelled = false;

    function redirectToLogin() {
      setState('redirecting');
      // Возврат после входа: из /admin/settings, /admin/analytics, /admin/leads,
      // /admin/tasks, /admin/agents, /admin/roadmap, /admin/backlog, /admin/content
      // и /admin/education — на тот же раздел, иначе на обзор.
      const next = pathname?.startsWith('/admin/settings')
        ? '/admin/settings'
        : pathname?.startsWith('/admin/analytics')
          ? '/admin/analytics'
          : pathname?.startsWith('/admin/leads')
            ? '/admin/leads'
            : pathname?.startsWith('/admin/tasks')
              ? '/admin/tasks'
              : pathname?.startsWith('/admin/agents')
                ? '/admin/agents'
                : pathname?.startsWith('/admin/roadmap')
                  ? '/admin/roadmap'
                  : pathname?.startsWith('/admin/backlog')
                    ? '/admin/backlog'
                    : pathname?.startsWith('/admin/competitors')
                      ? '/admin/competitors'
                      : pathname?.startsWith('/admin/blog')
                        ? '/admin/content'
                        : pathname?.startsWith('/admin/content')
                          ? '/admin/content'
                          : pathname?.startsWith('/admin/education')
                        ? '/admin/education'
                        : '/admin';
      // Вкладка на /admin живёт в query, а deep link бэклога — в search:
      // без этого повторный вход вернул бы на обзор/чистый экран.
      const nextWithTab =
        (next === '/admin' ||
          next.startsWith('/admin/backlog') ||
          next.startsWith('/admin/competitors')) &&
        typeof window !== 'undefined'
          ? `${next}${window.location.search}`
          : next;
      router.replace(`/admin/login?next=${encodeURIComponent(nextWithTab)}`);
    }

    adminSession()
      .then((session) => {
        if (cancelled) return;
        if (!session.authenticated) {
          redirectToLogin();
          return;
        }
        setState('ok');
      })
      .catch(() => {
        if (!cancelled) redirectToLogin();
      });

    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (state === 'ok') {
    return <>{children}</>;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div
        className="flex flex-col items-center gap-3"
        role="status"
        aria-live="polite"
      >
        {/*
          Вход в админку — единственный экран, где орб крупный: 64 px читается
          как «панель собирается», а не как микро-спиннер в строке. Подпись
          рядом, поэтому сам canvas скрыт от скринридеров.
        */}
        <ThinkingOrb
          state="working"
          size={64}
          label={t.gate.checking}
          decorative
        />
        <p className="text-[13px] text-agentos-muted">{t.gate.checking}</p>
      </div>
    </main>
  );
}
