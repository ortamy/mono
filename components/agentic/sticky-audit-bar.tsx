'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

/**
 * Mobile-only conversion bar. It appears after the hero and disappears when the
 * audit form is already on screen, so it never competes with the real form.
 * Desktop keeps the sticky header CTA instead.
 */
export default function StickyAuditBar({ label, note }: { label: string; note: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => {
      const audit = document.getElementById('audit');
      const auditVisible = audit ? audit.getBoundingClientRect().top < window.innerHeight : false;
      setVisible(window.scrollY > 600 && !auditVisible);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-agentos-line bg-agentos-bg px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:hidden"
      role="region"
      aria-label={label}
    >
      <a
        href="#audit"
        data-cta="sticky"
        className="flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
      >
        {label}
        <span className="text-[12px] font-normal text-agentos-inverseMuted">{note}</span>
        <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
      </a>
    </div>
  );
}
