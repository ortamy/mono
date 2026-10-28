'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { langFromPathname } from '@/lib/locale';

/**
 * Приводит <html lang> и тексты вне страницы к языку текущего маршрута.
 *
 * Рулинг задаётся один раз в корневом layout, а локаль зависит от pathname
 * (`/en/*` — английский, `/ka/*` — грузинский, остальное — русский). В Next
 * атрибуты <html> можно задать только в корневом layout, который общий для всех
 * локалей, поэтому язык выставляется на клиенте — до него статический HTML
 * отдаётся с lang="ru".
 *
 * Кроме lang здесь переключается skip-link: его текст живёт в app/layout.tsx и
 * тоже общий. Без этого на английских страницах первый же Tab показывал бы
 * «Перейти к содержанию» — единственный русский текст на /en.
 */
export default function HtmlLangSync() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const lang = langFromPathname(pathname ?? '/');
    document.documentElement.lang = lang;

    const ru = document.querySelector<HTMLElement>('[data-skip-lang="ru"]');
    const en = document.querySelector<HTMLElement>('[data-skip-lang="en"]');
    if (ru) ru.hidden = lang === 'en';
    if (en) en.hidden = lang !== 'en';
  }, [pathname]);

  return null;
}
