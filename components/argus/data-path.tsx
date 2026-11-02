import { ArrowDown, ArrowRight, LockKeyhole } from 'lucide-react';
import { cn } from '@/lib/utils';
import Reveal from '@/components/enterprise/motion';
import { SectionHeading } from '@/components/enterprise/ui';
import { ARGUS_ICONS } from './icons';
import type { ArgusCopy, ArgusFlowStep } from './copy';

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

function markerClass(tone: ArgusFlowStep['markerTone']): string {
  if (tone === 'up') return 'text-agentos-upText';
  if (tone === 'soft') return 'text-agentos-muted';
  return 'text-agentos-faint';
}

function FlowStep({ step }: { step: ArgusFlowStep }) {
  const Icon = ARGUS_ICONS[step.icon];

  return (
    <div className="flex h-full flex-col border-t border-agentos-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-['DM_Mono'] text-[9px] text-agentos-subtle">{step.code}</span>
        <span
          className={cn(
            'shrink-0 font-[\'DM_Mono\'] text-[8px] uppercase tracking-[0.08em]',
            markerClass(step.markerTone),
          )}
        >
          {step.marker}
        </span>
      </div>

      <Icon
        size={18}
        strokeWidth={1.6}
        aria-hidden="true"
        className="mt-4 shrink-0 text-agentos-muted"
      />

      <h3 className="mt-3 text-[15px] font-semibold leading-[1.25] tracking-[-0.2px] text-agentos-ink">
        {step.title}
      </h3>
      <p className="mt-2 text-pretty text-[12px] leading-[1.6] text-agentos-muted">{step.text}</p>
    </div>
  );
}

/** Section 03: the request path, plus the append-only evidence panel. */
export default function DataPath({ copy }: { copy: ArgusCopy['flow'] }) {
  return (
    <section
      id="data-path"
      aria-labelledby="argus-data-path-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="argus-data-path-title"
            index={copy.index}
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <ol className="mt-12 grid list-none grid-cols-1 gap-8 p-0 lg:grid-cols-5 lg:gap-6">
          {copy.steps.map((step, position) => (
            <li key={step.title} className="relative flex min-w-0">
              {position > 0 ? <Connector /> : null}
              <Reveal delay={0.05 + position * 0.06} className="h-full w-full">
                <FlowStep step={step} />
              </Reveal>
            </li>
          ))}
        </ol>

        <Reveal delay={0.16}>
          <p className="mt-8 max-w-[760px] border-l border-agentos-line pl-4 text-[12px] leading-[1.65] text-agentos-subtle">
            {copy.branch}
          </p>
        </Reveal>

        <Reveal delay={0.22}>
          <div className="mt-10 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <LockKeyhole
                  size={13}
                  strokeWidth={1.7}
                  aria-hidden="true"
                  className="shrink-0 text-agentos-muted"
                />
                <span className="font-['DM_Mono'] text-[10px] uppercase tracking-[0.1em] text-agentos-ink">
                  {copy.audit.title}
                </span>
                <span className="truncate font-['DM_Mono'] text-[9px] text-agentos-subtle">
                  {copy.audit.requestId}
                </span>
              </div>
              <span className="font-['DM_Mono'] text-[8px] uppercase tracking-[0.1em] text-agentos-subtle">
                {copy.audit.state}
              </span>
            </div>

            <div className="hidden grid-cols-[90px_minmax(0,1fr)_110px] gap-4 border-b border-agentos-line px-5 py-2 text-[8px] uppercase tracking-[0.1em] text-agentos-faint sm:grid">
              <span>{copy.audit.columns.time}</span>
              <span>{copy.audit.columns.event}</span>
              <span>{copy.audit.columns.hash}</span>
            </div>

            <ol className="list-none p-0">
              {copy.audit.rows.map((row) => (
                <li
                  key={`${row.time}-${row.event}`}
                  className="grid gap-1 border-b border-agentos-line px-4 py-3 font-['DM_Mono'] text-[10px] leading-[1.55] last:border-b-0 sm:grid-cols-[90px_minmax(0,1fr)_110px] sm:gap-4 sm:px-5"
                >
                  <span className="tabular-nums text-agentos-faint">{row.time}</span>
                  <span className="min-w-0 text-agentos-muted">
                    <span className="text-agentos-ink">{row.event}</span> {row.detail}
                  </span>
                  <span className="tabular-nums text-agentos-faint">{row.hash}</span>
                </li>
              ))}
            </ol>

            <p className="px-4 py-3 text-[11px] leading-[1.6] text-agentos-subtle sm:px-5">
              {copy.audit.footnote}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
