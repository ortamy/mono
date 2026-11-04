import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Стеклянное поле — единственный «материал» бренда поверх монохромной бумаги.
 *
 * Панель показывает то, что лежит под ней: в hero это гало `PrismAura`, в
 * продукте — фон страницы, проходящий под стеклом. Поэтому стекло ставится
 * только на поверхность, под которой есть что размывать; на пустом белом фоне
 * это просто бледная карточка.
 *
 * Бюджет (docs/ui/GLASS.md): одно поле на экран. Текст, кнопки и обычные
 * карточки остаются нейтральными — цвет живёт в кромке, а не в заливке.
 * Класс `.glass-panel` в `app/globals.css` включает blur, блик и спектральный
 * шов; при `prefers-reduced-transparency` или без `backdrop-filter` он
 * деградирует до матовой поверхности.
 */
export interface GlassPanelProps {
  children: ReactNode;
  className?: string;
}

export function GlassPanel({ children, className }: GlassPanelProps) {
  return <div className={cn('glass-panel', className)}>{children}</div>;
}

/**
 * Гало за стеклом: холодный циан слева, фиолетовое отражение справа — свет,
 * который стекло преломляет. Ставится только перед `GlassPanel` в общем
 * `relative isolate`-контейнере; сам по себе декора не несёт.
 */
export function PrismAura({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('prism-aura', className)} />;
}
