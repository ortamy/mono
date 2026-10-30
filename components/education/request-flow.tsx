import { ArrowRight } from 'lucide-react';

const STEPS = [
  { label: 'User Request', emphasized: false },
  { label: 'LLM', emphasized: false },
  { label: 'Deterministic Code', emphasized: true },
  { label: 'Database', emphasized: false },
] as const;

/**
 * The Golden Rule as a picture: the model reads the intent, but only
 * deterministic code is allowed to touch the database.
 *
 * Pure CSS boxes and lucide arrows — no image, no layout library. The row wraps
 * on narrow cards so it never forces horizontal scroll inside the card.
 */
export function RequestFlow() {
  return (
    <figure className="mt-4 rounded-control border border-agentos-line bg-agentos-bg p-3">
      <figcaption className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
        Request flow
      </figcaption>
      <ol className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
        {STEPS.map((step, index) => (
          <li key={step.label} className="flex items-center gap-1.5">
            <span
              className={
                step.emphasized
                  ? 'whitespace-nowrap rounded-[4px] bg-agentos-ink px-2 py-1 text-[10.5px] font-medium text-agentos-bg'
                  : 'whitespace-nowrap rounded-[4px] border border-agentos-line bg-agentos-card px-2 py-1 text-[10.5px] text-agentos-muted'
              }
            >
              {step.label}
            </span>
            {index < STEPS.length - 1 && (
              <ArrowRight size={11} strokeWidth={1.8} className="shrink-0 text-agentos-subtle" aria-hidden="true" />
            )}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[11px] leading-snug text-agentos-subtle">
        The model proposes; code commits.
      </p>
    </figure>
  );
}
