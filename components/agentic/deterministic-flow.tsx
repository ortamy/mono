import {
  ArrowDown,
  ArrowRight,
  Brain,
  Database,
  MessageSquare,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

type StepIcon = 'message' | 'brain' | 'shield' | 'user' | 'database';
type StepTone = 'neutral' | 'llm' | 'guardrail';

interface Step {
  icon: StepIcon;
  title: string;
  badge?: string;
  text: string;
}

/** Lucide glyph per layer, keyed from the copy dictionary. */
const ICONS: Record<StepIcon, LucideIcon> = {
  message: MessageSquare,
  brain: Brain,
  shield: ShieldCheck,
  user: UserCheck,
  database: Database,
};

/**
 * Tone is derived from the layer, not the list position: the LLM is the one
 * probabilistic node (subtle violet), guardrails are the one safety node
 * (subtle green), everything else stays monochrome.
 */
function toneFor(icon: StepIcon): StepTone {
  if (icon === 'brain') return 'llm';
  if (icon === 'shield') return 'guardrail';
  return 'neutral';
}

const TONE: Record<StepTone, { box: string; icon: string; badge: string }> = {
  neutral: {
    box: 'border-agentos-line bg-agentos-card',
    icon: 'border-agentos-line bg-agentos-bg text-agentos-ink',
    badge: 'border-agentos-line bg-agentos-bg text-agentos-muted',
  },
  llm: {
    box: 'border-agentos-llmLine bg-agentos-llmSoft',
    icon: 'border-agentos-llmLine bg-agentos-card text-agentos-llmText',
    badge: 'border-agentos-llmLine bg-agentos-card text-agentos-llmText',
  },
  guardrail: {
    box: 'border-agentos-upLine bg-agentos-upSoft',
    icon: 'border-agentos-upLine bg-agentos-card text-agentos-upText',
    badge: 'border-agentos-upLine bg-agentos-card text-agentos-upText',
  },
};

/**
 * One layer box. The fixed-height title and badge rows keep the five nodes
 * aligned even when a badge is absent or a title wraps on a narrow column.
 */
function StepCard({ index, step }: { index: number; step: Step }) {
  const Icon = ICONS[step.icon];
  const tone = TONE[toneFor(step.icon)];

  return (
    <div className={cn('flex h-full min-w-0 flex-1 flex-col rounded-agentos border p-4 sm:p-5', tone.box)}>
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border',
            tone.icon,
          )}
          aria-hidden="true"
        >
          <Icon size={16} strokeWidth={1.8} />
        </span>
        <span
          className="text-[11px] font-medium tabular-nums text-agentos-faint"
          aria-hidden="true"
        >
          {String(index).padStart(2, '0')}
        </span>
      </div>

      <h3 className="mt-4 min-h-[38px] text-[15px] font-semibold leading-[1.25] tracking-[-0.2px] text-agentos-ink">
        {step.title}
      </h3>

      <div className="mt-2 flex min-h-[20px] items-center">
        {step.badge ? (
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em]',
              tone.badge,
            )}
          >
            {step.badge}
          </span>
        ) : null}
      </div>

      <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">{step.text}</p>
    </div>
  );
}

/**
 * Decorative connector. Direction follows the layout: down on the stacked
 * mobile flow, right on the horizontal desktop flow.
 */
function Connector() {
  return (
    <>
      <ArrowDown
        size={16}
        strokeWidth={1.5}
        aria-hidden="true"
        className="absolute -top-6 left-1/2 -translate-x-1/2 text-agentos-faint lg:hidden"
      />
      <ArrowRight
        size={16}
        strokeWidth={1.5}
        aria-hidden="true"
        className="absolute -left-5 top-1/2 hidden -translate-y-1/2 text-agentos-faint lg:block"
      />
    </>
  );
}

/**
 * "The Architecture of Control" — the deterministic five-step pipeline between
 * the failure/success diagram and HITL. A CTO can follow one request: the LLM
 * only translates it to JSON, code validates and locks the slot, a human
 * approves, and only then is the database written.
 */
export default function DeterministicFlow({ lang }: { lang: AgenticLang }) {
  const { deterministic } = agenticCopy(lang);

  return (
    <section
      id="deterministic-flow"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-deterministic-flow-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-deterministic-flow-title"
          label={deterministic.label}
          title={deterministic.title}
          lead={deterministic.subtitle}
        />

        <ol className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-5 lg:gap-6">
          {deterministic.steps.map((step, position) => (
            <li key={step.title} className="relative flex min-w-0">
              {position > 0 ? <Connector /> : null}
              <StepCard index={position + 1} step={step} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
