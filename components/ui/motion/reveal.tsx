'use client';

import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

/**
 * Канонический scroll-reveal лендингов: элемент появляется один раз, когда
 * входит во вьюпорт.
 *
 * Раньше эта же реализация лежала двумя копиями — `components/enterprise/motion.tsx`
 * и `components/agent-os/motion.tsx`. Теперь источник правды один, а те два файла
 * реэкспортируют его, поэтому новые страницы не добавляют третью копию
 * (docs/ui/COMPONENTS.md, § 3.3: «Reveal — новых копий нет»).
 *
 * Два правила, которые нельзя нарушать:
 *
 * - `initial` одинаков на сервере и на клиенте (всегда скрыт). Ветвить его по
 *   `useReducedMotion` нельзя: хук до гидратации возвращает null, разметка
 *   разойдётся и React ругнётся на hydration mismatch.
 * - `prefers-reduced-motion` обнуляет только длительность и задержку, поэтому
 *   контент появляется без движения, а не исчезает.
 */
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Задержка каскада между соседями: 0.06–0.08 на шаг, дальше выглядит вяло. */
  delay?: number;
  /** Насколько элемент «подъезжает» вверх, px. */
  y?: number;
}

export default function Reveal({ children, className, delay = 0, y = 18 }: RevealProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{
        duration: reduceMotion ? 0 : 0.6,
        delay: reduceMotion ? 0 : delay,
        ease: EASE,
      }}
    >
      {children}
    </motion.div>
  );
}
