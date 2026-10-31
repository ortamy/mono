import { ArrowDown, ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EnterpriseCopy, EnterpriseStep } from './copy';
import { ENTERPRISE_ICONS } from './icons';
import Reveal from './motion';
import { SectionHeading } from './ui';

/** Mobile: down; desktop: right. Centred in the 24 px grid gap. */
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
 * One architecture layer. The approval step is the single inverted card on the
 * page: governance is the accent, not decoration. All other steps stay on the
 * card surface.
 */
function StepCard({ step, index }: { step: EnterpriseStep; index: number }) {
  const Icon = ENTERPRISE_ICONS[step.icon];
  const featured = Boolean(step.badge);

  return (
    <div
      className={cn(
        'flex h-full min-h-[204px] flex-col rounded-agentos border p-4 sm:p-5',
        featured
          ? 'border-[var(--mono-inverse-line)] bg-agentos-inverse text-agentos-inverseInk'
          : 'border-agentos-line bg-agentos-card',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border',
            featured
              ? 'border-[var(--mono-inverse-line)] text-agentos-inverseInk'
              : 'border-agentos-line bg-agentos-bg text-agentos-ink',
          )}
          aria-hidden="true"
        >
          <Icon size={16} strokeWidth={1.7} />
        </span>
        <span
          className={cn(
            'text-[11px] font-medium tabular-nums',
            featured ? 'text-agentos-inverseMuted' : 'text-agentos-subtle',
          )}
          aria-hidden="true"
        >
          {String(index).padStart(2, '0')}
        </span>
      </div>

      <h3
        className={cn(
          'mt-4 min-h-[40px] text-[15px] font-semibold leading-[1.25] tracking-[-0.2px]',
          featured ? 'text-agentos-inverseInk' : 'text-agentos-ink',
        )}
      >
        {step.title}
      </h3>

      <div className="mt-2 flex min-h-[20px] items-center">
        {step.badge ? (
          <span className="inline-flex items-center rounded-full border border-[var(--mono-inverse-line)] px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-inverseMuted">
            {step.badge}
          </span>
        ) : null}
      </div>

      <p
        className={cn(
          'mt-2 text-pretty text-[13px] leading-[1.55]',
          featured ? 'text-agentos-inverseMuted' : 'text-agentos-muted',
        )}
      >
        {step.text}
      </p>
    </div>
  );
}

/** "Meet the Agentic Operating System." — five-step enterprise architecture. */
export default function SolutionSection({ copy }: { copy: EnterpriseCopy['solution'] }) {
  const solution = copy;

  return (
    <section
      id="solution"
      aria-labelledby="enterprise-solution-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="enterprise-solution-title"
            index={solution.index}
            label={solution.label}
            title={solution.title}
            lead={solution.lead}
          />
        </Reveal>

        <div id="architecture" className="mt-12 scroll-mt-24">
          <ol className="grid grid-cols-1 gap-8 lg:grid-cols-5 lg:gap-6">
            {solution.steps.map((step, position) => (
              <li key={step.title} className="relative flex min-w-0">
                {position > 0 ? <Connector /> : null}
                <Reveal delay={0.05 + position * 0.06} className="h-full w-full">
                  <StepCard step={step} index={position + 1} />
                </Reveal>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-12 grid gap-8 border-t border-agentos-line pt-8 sm:grid-cols-3">
          {solution.guarantees.map((guarantee, position) => (
            <Reveal key={guarantee.title} delay={0.08 + position * 0.06}>
              <div className="flex gap-3">
                <Check
                  size={15}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-agentos-ink"
                />
                <div>
                  <h3 className="text-[13px] font-medium leading-[1.4] text-agentos-ink">
                    {guarantee.title}
                  </h3>
                  <p className="mt-1 text-pretty text-[12px] leading-[1.6] text-agentos-muted">
                    {guarantee.text}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
