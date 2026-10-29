'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * Route-level error boundary (P1 из аудита).
 *
 * Раньше при исключении в серверном компоненте пользователь видел дефолтный
 * экран Next без навигации, а 5xx в кабинете трактовался клиентом как разлогин.
 * Теперь ошибка остаётся внутри страницы: кнопка «Попробовать снова» вызывает
 * reset(), рядом — выход на главную.
 *
 * Текст ошибки наружу не показываем: в нём бывают id запросов и детали
 * реализации. Полная ошибка уходит в console и в логи Render.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app] route error', error);
  }, [error]);

  return (
    <main id="main-content" className="flex min-h-[60vh] items-center bg-agentos-bg text-agentos-ink">
      <div className="mx-auto w-full max-w-[560px] px-5 py-16 sm:px-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-agentos-faint">/ Ошибка</p>
        <h1 className="mt-4 text-[clamp(26px,4vw,36px)] font-semibold leading-[1.15] tracking-[-1px]">
          Страница не загрузилась
        </h1>
        <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">
          Это сбой на нашей стороне, а не ваша ошибка. Попробуйте обновить блок — данные не потеряны.
        </p>
        {error.digest ? (
          <p className="mt-2 font-mono text-[11px] text-agentos-faint">digest: {error.digest}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite"
          >
            Попробовать снова
          </button>
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-control border border-agentos-line bg-agentos-card px-4 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            На главную
          </Link>
          <a
            href="https://t.me/mono_supporty"
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-agentos-muted underline underline-offset-4 hover:text-agentos-ink"
          >
            Написать в Telegram
          </a>
        </div>
      </div>
    </main>
  );
}
