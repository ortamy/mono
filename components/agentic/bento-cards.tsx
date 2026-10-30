import { Check, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SplitLead } from './typography';

type BentoEdge = 'problem' | 'solution';

const EDGE: Record<BentoEdge, { Icon: LucideIcon; iconClassName: string }> = {
  // The only non-monochrome accent on the page: a very low-opacity red/green
  // wash behind the status icon. /10 stays subtle on both themes, unlike a
  // solid red-50 fill that would glow on the dark surface.
  problem: { Icon: X, iconClassName: 'bg-red-500/10 text-red-500' },
  solution: { Icon: Check, iconClassName: 'bg-green-500/10 text-green-500' },
};

/**
 * Asymmetric bento grid used by both Problem and Solution: the first item is
 * the wide card, the other two are quarter-width on desktop. Only the icon
 * carries the semantic red/green accent — card surfaces stay monochrome.
 */
export default function BentoCards({
  items,
  tone,
}: {
  items: readonly string[];
  tone: BentoEdge;
}) {
  const { Icon, iconClassName } = EDGE[tone];

  return (
    <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {items.map((item, index) => (
        <article
          key={item}
          className={cn(
            'group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-agentos-ink hover:shadow-lg sm:p-7',
            index === 0 && 'md:col-span-2 lg:col-span-2',
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <span
              className={cn(
                'inline-flex items-center justify-center rounded-full p-2',
                iconClassName,
              )}
              aria-hidden="true"
            >
              <Icon size={18} strokeWidth={1.8} />
            </span>
            <span className="text-[12px] font-medium tabular-nums text-agentos-faint">
              {String(index + 1).padStart(2, '0')}
            </span>
          </div>

          <p
            className={cn(
              'mt-6 text-agentos-muted',
              index === 0
                ? 'max-w-[540px] text-[15px] leading-[1.7] sm:text-[16px]'
                : 'text-[14px] leading-[1.65]',
            )}
          >
            <SplitLead text={item} />
          </p>

          <div className="mt-auto pt-8" aria-hidden="true">
            <div className="h-px w-full bg-agentos-line" />
          </div>
        </article>
      ))}
    </div>
  );
}
