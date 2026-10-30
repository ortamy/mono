'use client';

import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

/**
 * Shared scroll reveal for the enterprise page.
 *
 * - One element fades/slides in once it enters the viewport; `delay` creates
 *   the stagger between siblings without wrapping them in a parent variant.
 * - `prefers-reduced-motion` drops the transition to zero duration. The initial
 *   style stays identical on the server and the client (always hidden), so a
 *   reduced-motion visitor does not trigger a hydration mismatch; the content
 *   simply appears without travel when the observer fires.
 */
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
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
