import { ArrowRight, Check, Database, MessageCircle, QrCode, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

import { cn } from '@/lib/utils';
import { agenticCopy, type AgenticLang } from './copy';

const STEP_ICONS = [MessageCircle, Database, ShieldCheck, QrCode] as const;

/**
 * Honest hero proof: the booking flow replaces the old fake "production"
 * dashboard. It shows the human approval step and the deterministic write
 * without inventing client metrics.
 */
export default function BookingStoryboard({ lang }: { lang: AgenticLang }) {
  const { storyboard } = agenticCopy(lang);

  return (
    <div
      role="group"
      aria-label={storyboard.ariaLabel}
      className="rounded-agentos border border-agentos-line bg-agentos-card p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
            {storyboard.note}
          </p>
          <p className="mt-1 text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">
            {storyboard.title}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-agentos-line px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          Demo
        </span>
      </div>

      <ol className="mt-4 space-y-2.5">
        {storyboard.steps.map((step, index) => {
          const Icon = STEP_ICONS[index] ?? MessageCircle;
          const isApproval = index === 2;

          return (
            <li
              key={step.label}
              className={cn(
                'flex items-start gap-3 rounded-control border p-3',
                isApproval
                  ? 'border-agentos-upLine bg-agentos-upSoft'
                  : 'border-agentos-line bg-agentos-bg',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border',
                  isApproval
                    ? 'border-agentos-upLine bg-agentos-card text-agentos-upText'
                    : 'border-agentos-line bg-agentos-card text-agentos-ink',
                )}
                aria-hidden="true"
              >
                <Icon size={16} strokeWidth={1.6} />
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium leading-snug text-agentos-ink">{step.label}</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-agentos-muted">{step.detail}</p>
              </div>

              <span className="shrink-0 text-[10px] font-medium tabular-nums text-agentos-subtle">
                {String(index + 1).padStart(2, '0')}
              </span>

              {isApproval ? (
                <Check
                  size={15}
                  strokeWidth={2}
                  className="mt-1 shrink-0 text-agentos-upText"
                  aria-hidden="true"
                />
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line pt-4">
        <p className="text-[11px] leading-snug text-agentos-subtle">
          HITL · deterministic write · audit log
        </p>
        <Link
          href={storyboard.demoHref}
          data-cta="storyboard-demo"
          className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line px-3 text-[12.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          {storyboard.demoLink}
          <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
