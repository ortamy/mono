import { ArrowDown, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

/** Position of the human approval node in the four-step flow (zero-based). */
const APPROVE_STEP = 2;

/** Thin vertical connector: a hairline into a lucide arrow. Purely decorative. */
function FlowArrow() {
  return (
    <div className="flex flex-col items-center py-1" aria-hidden="true">
      <span className="h-3 w-px bg-agentos-line" />
      <ArrowDown size={14} strokeWidth={1.5} className="text-agentos-faint" />
    </div>
  );
}

/**
 * Pipeline node. Neutral steps stay monochrome; the approval node is the one
 * green accent of the section — a soft status box built from the up/upSoft/
 * upLine tokens, never a hardcoded green — so the eye lands on the moment the
 * human decides.
 */
function Step({
  index,
  label,
  approved = false,
}: {
  index: number;
  label: string;
  approved?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-control border px-4 py-3',
        approved
          ? 'border-agentos-upLine bg-agentos-upSoft'
          : 'border-agentos-line bg-agentos-card',
      )}
    >
      <span
        className="shrink-0 text-[11px] font-medium tabular-nums text-agentos-faint"
        aria-hidden="true"
      >
        {String(index).padStart(2, '0')}
      </span>
      <span className="text-[14px] leading-snug text-agentos-ink">{label}</span>
      {approved ? (
        <Check
          size={15}
          strokeWidth={2}
          className="ml-auto shrink-0 text-agentos-up"
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}

/** One enterprise guarantee: monotone check marker, promise, and proof. */
function Guarantee({ title, note }: { title: string; note: string }) {
  return (
    <li className="flex gap-4 rounded-agentos border border-agentos-line bg-agentos-card p-5">
      <span
        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-agentos-ink"
        aria-hidden="true"
      >
        <Check size={13} strokeWidth={2} />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug text-agentos-ink">{title}</p>
        <p className="mt-1 text-[13px] leading-[1.6] text-agentos-muted">{note}</p>
      </div>
    </li>
  );
}

/**
 * "Safe Agentic Workflows" — the HITL answer to enterprise hallucination fear.
 * Left column shows the controlled path (agent prepares, human approves), right
 * column names the guarantees. Only the approval step carries a green accent.
 */
export default function HitlSection({ lang }: { lang: AgenticLang }) {
  const { hitl } = agenticCopy(lang);

  return (
    <section
      id="hitl"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-hitl-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-hitl-title"
          label={hitl.label}
          title={hitl.title}
          lead={hitl.subtitle}
        />

        <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-0">
          <div className="lg:border-r lg:border-agentos-line lg:pr-12">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-muted">
              {hitl.processLabel}
            </h3>
            <ol className="mt-5">
              {hitl.steps.map((step, position) => (
                <li key={step}>
                  {position > 0 ? <FlowArrow /> : null}
                  <Step index={position + 1} label={step} approved={position === APPROVE_STEP} />
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:pl-12">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-muted">
              {hitl.guaranteesLabel}
            </h3>
            <ul className="mt-5 space-y-3">
              {hitl.guarantees.map((item) => (
                <Guarantee key={item.title} title={item.title} note={item.note} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
