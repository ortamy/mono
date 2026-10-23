import Link from 'next/link';

import RedirectToRussian from './redirect-to-ru';
import { buildMetadata } from '@/lib/meta';

/**
 * Временная заглушка грузинской главной.
 *
 * Раньше страница рендерила данные из data/site-ka.json как есть: там
 * транслитерация, остатки русских фраз и классы (.badges, .cta-section,
 * .ai-services, .audit-steps), которых нет ни в globals.css, ни в Tailwind, —
 * поэтому вёрстка рассыпалась в голый список. Пока грузинская копия не
 * переведена и не свёрстана, честнее показать одну экранную заглушку и увести
 * посетителя на русскую версию, чем отдавать сломанную страницу.
 *
 * robots: noindex — это не контент, а заглушка. hreflang при этом остаётся:
 * /ka ещё вернётся, а пока альтернативой грузинской главной служит сама /ka.
 */
export const metadata = {
  ...buildMetadata({
    title: 'გვერდი მალე დაემატება',
    description: 'This page is under construction. Redirecting to Russian version...',
    path: '/ka',
    languages: { ru: '/', en: '/en/agents', ka: '/ka' },
  }),
  robots: { index: false, follow: true },
};

export default function KaPlaceholderPage() {
  return (
    <main
      id="main-content"
      className="flex min-h-[calc(100vh-3.5rem)] items-center bg-agentos-bg text-agentos-ink"
    >
      <div className="mx-auto w-full max-w-[680px] px-5 py-16 sm:px-8 sm:py-24">
        <p className="mb-5 font-mono text-[11px] uppercase tracking-[0.08em] text-agentos-faint">
          / ka — under construction
        </p>

        <h1
          lang="ka"
          // Inter не содержит грузинских глифов: без явного фолбэка Windows
          // подставляет системный шрифт с квадратами вместо букв.
          style={{ fontFamily: 'Inter, "Noto Sans Georgian", Sylfaen, Arial, sans-serif' }}
          className="text-[clamp(28px,5vw,42px)] font-semibold leading-[1.15] tracking-[-1px]"
        >
          გვერდი მალე დაემატება
        </h1>

        <p className="mt-4 max-w-[460px] text-[15px] leading-[1.6] text-agentos-muted">
          This page is under construction. Redirecting to Russian version...
        </p>

        <div className="mt-8">
          <Link
            href="/"
            className="inline-flex min-h-[46px] items-center gap-2 rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-opacity hover:opacity-85"
          >
            Перейти на русскую версию
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <p className="mt-6 text-[12px] text-agentos-faint">
          Автоматический переход на русскую версию через несколько секунд.
        </p>

        <RedirectToRussian to="/" />
      </div>
    </main>
  );
}
