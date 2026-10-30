'use client';

import { useEffect } from 'react';

import { GOALS, trackGoal } from '@/lib/metrika';
import type { AgenticLang } from './copy';

/**
 * One delegated click listener for every campaign CTA. The anchors carry a
 * `data-cta` location label, so the funnel can separate hero, mid-page bands,
 * the calculator, the sticky mobile bar, and the final form.
 */
export default function CtaTracking({ lang }: { lang: AgenticLang }) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = (event.target as Element | null)?.closest?.('[data-cta]');
      const location = target?.getAttribute('data-cta');
      if (!location) return;
      trackGoal(GOALS.ctaClick, { cta: location, page: 'agentic', lang });
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [lang]);

  return null;
}
