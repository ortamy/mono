import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Стеклянное поле — единственный «материал» бренда поверх монохромной бумаги.
 *
 * Панель показывает то, что лежит под ней: фон страницы, проходящий под
 * стеклом. Поэтому стекло ставится на поверхность, под которой есть что
 * размывать; на пустом белом фоне это спокойная карточка с живой кромкой.
 *
 * Цвет живёт только в 1 px спектральной обводке (`::after` в globals.css):
 * она медленно вращается вокруг блока и не подкрашивает ни заливку, ни текст,
 * ни кнопки. Движение отключается при `prefers-reduced-motion`, а без
 * `backdrop-filter` / при reduced transparency панель становится матовой.
 *
 * Бюджет (docs/ui/GLASS.md): одно поле на экран. В сетках карточек, админке,
 * демо и виджете стекло не используется.
 */
export interface GlassPanelProps {
  children: ReactNode;
  className?: string;
}

export function GlassPanel({ children, className }: GlassPanelProps) {
  return <div className={cn('glass-panel', className)}>{children}</div>;
}
