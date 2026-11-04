import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Текст-шиммер для акцентной части заголовка (паттерн Magic UI / Kokonut UI,
 * перенесён в проект как локальный код — без npm-зависимости).
 *
 * Сам эффект — CSS-класс `.text-shimmer` из `app/globals.css`: градиент по
 * тексту и медленный сдвиг фона. Здесь только обёртка, чтобы разметку не
 * собирали заново на каждой странице.
 *
 * Почему серверный компонент: JS не нужен. Под `prefers-reduced-motion` CSS
 * возвращает обычный цвет — тот же `--agentos-muted`, что был в макете, поэтому
 * для таких пользователей страница выглядит как раньше.
 */
export default function TextShimmer({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-shimmer', className)}>{children}</span>;
}
