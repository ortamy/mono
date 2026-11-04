'use client';

import Link from 'next/link';
import type { PointerEvent, ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';

import { cn } from '@/lib/utils';

/**
 * Карточка с «прожектором» под курсором (паттерн Aceternity Spotlight Card,
 * перенесён как локальный код).
 *
 * Подсветка — это `::before` самой карточки (`.spotlight-card` в globals.css):
 * `z-index: -1` при `isolation: isolate` на карточке даёт порядок «фон карточки
 * → подсветка → контент». Отдельным `span` внутри разметки так не сделать:
 * позиционированный элемент рисуется выше обычного текста и вымывает его, даже
 * если стоит в DOM первым (проверено скриншотом — текст «серел» под пятном).
 *
 * Позиция задаётся CSS-переменными `--spot-x/--spot-y` прямо на элементе:
 * ре-рендера на каждый `pointermove` нет, React-состояние не участвует.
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
  const reduceMotion = useReducedMotion();

  const track = (event: PointerEvent<HTMLElement>) => {
    // На тач-устройствах «курсора» нет: подсветка либо прилипает к точке тапа,
    // либо дёргается при скролле. Оставляем карточке только hover-состояния.
    if (reduceMotion || event.pointerType === 'touch') return;

    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };

  const cardClass = cn(
    // `spotlight-card` включает ::before-подсветку, `overflow-hidden` держит её
    // внутри скругления. На focus-ring карточки overflow не влияет: ring — это
    // box-shadow самого элемента, а не потомка.
    'spotlight-card group relative overflow-hidden',
    className,
  );

  if (href) {
    return (
      <Link href={href} onPointerMove={track} className={cardClass}>
        {children}
      </Link>
    );
  }

  return (
    <article onPointerMove={track} className={cardClass}>
      {children}
    </article>
  );
}
