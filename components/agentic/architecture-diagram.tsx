import { ArrowDown, Check, Database, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

type LaneTone = 'failure' | 'success';

/**
 * Status colors live on the lane, not on each node: only the lane badge and the
 * outcome box carry the red/green accent, everything else stays monochrome.
 */
const LANE: Record<LaneTone, { Icon: LucideIcon; badge: string; outcome: string; icon: string }> = {
  failure: {
    Icon: X,
    badge: 'bg-agentos-downSoft text-agentos-down',
    outcome: 'border-agentos-downLine bg-agentos-downSoft',
    icon: 'text-agentos-down',
  },
  success: {
    Icon: Check,
    badge: 'bg-agentos-upSoft text-agentos-up',
    outcome: 'border-agentos-upLine bg-agentos-upSoft',
    icon: 'text-agentos-up',
  },
};

/** Thin vertical connector: a hairline into a lucide arrow. Purely decorative. */
function FlowArrow() {
  return (
    <div className="flex flex-col items-center py-1" aria-hidden="true">
      <span className="h-3 w-px bg-agentos-line" />
      <ArrowDown size={14} strokeWidth={1.5} className="text-agentos-faint" />
    </div>
  );
}

/** "01"-style index. The ordered list carries the sequence for screen readers. */
function StepIndex({ value }: { value: number }) {
  return (
    <span className="shrink-0 text-[11px] font-medium tabular-nums text-agentos-faint" aria-hidden="true">
      {String(value).padStart(2, '0')}
    </span>
  );
}

/** Monochrome pipeline node shared by both lanes. */
function Step({ index, label }: { index: number; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-control border border-agentos-line bg-agentos-card px-4 py-3">
      <StepIndex value={index} />
      <span className="text-[14px] leading-snug text-agentos-ink">{label}</span>
    </div>
  );
}

/** Tinted terminal box: the failure outcome, or the deterministic guardrail. */
function Outcome({
  tone,
  index,
  title,
  note,
}: {
  tone: LaneTone;
  index: number;
  title: string;
  note: string;
}) {
  const { Icon, outcome, icon } = LANE[tone];

  return (
    <div className={cn('rounded-agentos border p-4', outcome)}>
      <div className="flex items-start gap-3">
        <Icon
          size={16}
          strokeWidth={1.8}
          className={cn('mt-0.5 shrink-0', icon)}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium leading-snug text-agentos-ink">{title}</p>
          <p className="mt-1 text-[13px] leading-snug text-agentos-muted">{note}</p>
        </div>
        <StepIndex value={index} />
      </div>
    </div>
  );
}

/** Success-only final node: the write that finishes the flow. */
function SafeWrite({ index, label }: { index: number; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-control border border-agentos-line bg-agentos-card px-4 py-3">
      <StepIndex value={index} />
      <span className="text-[14px] leading-snug text-agentos-ink">{label}</span>
      <Database
        size={15}
        strokeWidth={1.8}
        className="ml-auto shrink-0 text-agentos-faint"
        aria-hidden="true"
      />
    </div>
  );
}

function Lane({
  tone,
  title,
  steps,
  outcome,
  safeWrite,
}: {
  tone: LaneTone;
  title: string;
  steps: readonly string[];
  outcome: { title: string; note: string };
  /** Present only on the success lane — the flow that reaches a safe write. */
  safeWrite?: string;
}) {
  const { Icon, badge } = LANE[tone];

  return (
    <div>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
            badge,
          )}
          aria-hidden="true"
        >
          <Icon size={15} strokeWidth={1.8} />
        </span>
        <h3 className="text-[18px] font-semibold tracking-[-0.3px] text-agentos-ink">{title}</h3>
      </div>

      <ol className="mt-5">
        {steps.map((step, position) => (
          <li key={step}>
            {position > 0 ? <FlowArrow /> : null}
            <Step index={position + 1} label={step} />
          </li>
        ))}
        <li>
          <FlowArrow />
          <Outcome
            tone={tone}
            index={steps.length + 1}
            title={outcome.title}
            note={outcome.note}
          />
        </li>
        {safeWrite ? (
          <li>
            <FlowArrow />
            <SafeWrite index={steps.length + 2} label={safeWrite} />
          </li>
        ) : null}
      </ol>
    </div>
  );
}

/**
 * "The Architecture of Failure vs Success" — a pure-CSS flowchart that bridges
 * the Problem and Solution sections. Two lanes run the same request through
 * different architectures; only the success lane reaches a safe database write.
 */
export default function ArchitectureDiagram({ lang }: { lang: AgenticLang }) {
  const { architecture } = agenticCopy(lang);

  return (
    <section
      id="architecture"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-architecture-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-architecture-title"
          label={architecture.label}
          title={architecture.title}
          lead={architecture.subtitle}
        />

        <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-0">
          <div className="lg:border-r lg:border-agentos-line lg:pr-10">
            <Lane tone="failure" {...architecture.failure} />
          </div>
          <div className="lg:pl-10">
            <Lane tone="success" {...architecture.success} />
          </div>
        </div>
      </div>
    </section>
  );
}
