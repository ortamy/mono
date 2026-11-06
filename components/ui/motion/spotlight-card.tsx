import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Карточка-оболочка лендинга: ссылка или `<article>` с общей геометрией.
 *
 * Имя историческое: раньше компонент рисовал «прожектор» под курсором
 * (Aceternity Spotlight Card). Свечение удалено — белые и цветные гало в
 * обычном UI запрещены (docs/ui/RULES.md §2), а hover-глубину карточке дают
 * рамка и смена поверхности. Поэтому координаты курсора больше не
 * отслеживаются: ре-рендеров на `pointermove` нет.
 *
 * `href` делает карточку ссылкой (`<Link>`), без него — `<article>`. Оба
 * варианта нужны лендингам: на русской главной карточка — `<article>` с
 * растянутой ссылкой внутри, на английской — вся карточка является ссылкой.
 */
interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  /** Если задан, карточка становится внутренней ссылкой. */
  href?: string;
}

export default function SpotlightCard({ children, className, href }: SpotlightCardProps) {
  // `overflow-hidden` держит содержимое внутри скругления карточки.
  const cardClass = cn('group relative overflow-hidden', className);

  if (href) {
    return (
      <Link href={href} className={cardClass}>
        {children}
      </Link>
    );
  }

  return <article className={cardClass}>{children}</article>;
}
