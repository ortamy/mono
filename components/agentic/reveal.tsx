'use client';

import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Stagger offset in seconds — used to sequence cards in a grid. */
  delay?: number;
}

/**
 * Scroll-triggered fade-up used by every section.
 *
 * `once` keeps the page calm on re-scroll. Reduced motion is handled in CSS
 * (`agentic.css` forces `[data-ag-reveal]` visible with `!important`) instead
 * of `useReducedMotion`: that hook resolves differently on server and client
 * and would produce a hydration mismatch for users who disabled animations.
 */
export default function Reveal({ children, className, delay = 0 }: RevealProps) {
  return (
    <motion.div
      data-ag-reveal=""
      className={className}
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.62, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
