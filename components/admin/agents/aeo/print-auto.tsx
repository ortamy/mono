'use client';

/**
 * Автопечать страницы PDF-отчёта.
 *
 * Отдельный клиентский компонент, а не `onLoad` в разметке: печатать нужно
 * после того, как React смонтировал SVG и подгрузился шрифт Inter. Иначе в PDF
 * попадают «прыгающие» подписи и пустые места вместо графиков.
 *
 * Тема принудительно светлая: админка может быть в тёмной теме, а документ на
 * бумаге обязан оставаться читаемым. Меняем `data-theme` на `<html>` — это тот
 * же источник истины, что у `lib/theme.ts`, поэтому токены `agentos.*`
 * пересчитываются сами, без единого хардкодного цвета.
 *
 * Тема НЕ восстанавливается при размонтировании: вкладка живёт ради печати, и
 * возвращать её в тёмный вид после диалога печати было бы странно.
 */

import { useEffect } from 'react';

const PRINT_DELAY_MS = 350;
const FONTS_TIMEOUT_MS = 1_500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export interface AeoPrintAutoProps {
  /** Заголовок вкладки = имя PDF-файла по умолчанию. */
  title?: string;
}

export default function AeoPrintAuto({ title }: AeoPrintAutoProps) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = 'light';

    const previousTitle = document.title;
    if (title) document.title = title;

    let cancelled = false;

    void (async () => {
      // Шрифт нужен до печати: с fallback-ом подписи радара разъезжаются.
      await Promise.race([document.fonts.ready.catch(() => undefined), sleep(FONTS_TIMEOUT_MS)]);
      await sleep(PRINT_DELAY_MS);
      if (!cancelled) window.print();
    })();

    return () => {
      cancelled = true;
      document.title = previousTitle;
    };
  }, [title]);

  return null;
}
