import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import Reveal from '@/components/enterprise/motion';
import { SectionHeading } from '@/components/enterprise/ui';
import { ARGUS_ICONS } from './icons';
import type { ArgusCopy, ArgusPillar, ArgusPillarVisual } from './copy';

const SPAN = [
  'lg:col-span-7',
  'lg:col-span-5',
  'lg:col-span-5',
  'lg:col-span-7',
] as const;

function PillarVisual({ visual }: { visual: ArgusPillarVisual }) {
  if (visual.kind === 'mask') {
    return (
      <div className="rounded-control border border-agentos-line bg-agentos-bg p-3">
        <div className="space-y-1.5 font-['DM_Mono'] text-[9px] leading-[1.5]">
          {visual.rows.map((row) => (
            <div key={row.from} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-agentos-muted">{row.from}</span>
              <ArrowRight
                size={10}
                strokeWidth={1.8}
                aria-hidden="true"
                className="shrink-0 text-agentos-faint"
              />
              <span className="shrink-0 text-agentos-ink">{row.to}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 flex items-center gap-1.5 border-t border-agentos-line pt-2 text-[8px] uppercase tracking-[0.08em] text-agentos-upText">
          <Check size={10} strokeWidth={2} aria-hidden="true" />
          {visual.status}
        </p>
      </div>
    );
  }

  if (visual.kind === 'schema') {
    return (
      <div className="rounded-control border border-agentos-line bg-agentos-bg p-3">
        <div className="space-y-1.5 font-['DM_Mono'] text-[9px] leading-[1.5]">
          {visual.rows.map((row) => (
            <div key={row.field} className="flex items-baseline justify-between gap-3">
              <span className="text-agentos-ink">{row.field}</span>
              <span className="truncate text-agentos-muted">{row.rule}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-2 font-['DM_Mono'] text-[8px]">
          <span className="text-agentos-upText">{visual.result}</span>
          <span className="text-agentos-subtle">{visual.gate}</span>
        </div>
      </div>
    );
  }

  if (visual.kind === 'audit') {
    return (
      <div className="rounded-control border border-agentos-line bg-agentos-bg p-3">
        <div className="space-y-1.5 font-['DM_Mono'] text-[9px] leading-[1.5]">
          {visual.rows.map((row) => (
            <div key={`${row.time}-${row.event}`} className="flex items-center gap-2">
              <span className="shrink-0 tabular-nums text-agentos-faint">{row.time}</span>
              <span className="min-w-0 flex-1 truncate text-agentos-muted">{row.event}</span>
              <span className="shrink-0 tabular-nums text-agentos-subtle">{row.hash}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 border-t border-agentos-line pt-2 text-[8px] uppercase tracking-[0.08em] text-agentos-subtle">
          {visual.status}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-control border border-agentos-line bg-agentos-bg p-3">
      <div className="space-y-1.5 font-['DM_Mono'] text-[9px] leading-[1.5]">
        {visual.rows.map((row) => (
          <div key={row.attack} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-agentos-muted">{row.attack}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span
                className={cn(
                  'h-1 w-1 rounded-full',
                  row.tone === 'up' ? 'bg-agentos-up' : 'bg-agentos-faint',
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  'text-[8px]',
                  row.tone === 'up' ? 'text-agentos-upText' : 'text-agentos-subtle',
                )}
              >
                {row.result}
              </span>
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 border-t border-agentos-line pt-2 text-[8px] uppercase tracking-[0.08em] text-agentos-subtle">
        {visual.status}
      </p>
    </div>
  );
}

function PillarCard({ card }: { card: ArgusPillar }) {
  const Icon = ARGUS_ICONS[card.icon];

  return (
    <article className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {card.eyebrow}
        </span>
        <Icon size={18} strokeWidth={1.6} aria-hidden="true" className="shrink-0 text-agentos-muted" />
      </div>

      <h3 className="mt-5 text-[20px] font-semibold leading-[1.2] tracking-[-0.4px] text-agentos-ink">
        {card.title}
      </h3>
      <p className="mt-3 max-w-[430px] text-pretty text-[13px] leading-[1.65] text-agentos-muted">
        {card.text}
      </p>

      <div className="mt-auto pt-6">
        <PillarVisual visual={card.visual} />
      </div>
    </article>
  );
}

/** Section 02: four controls rendered as an asymmetric bento, not four cards. */
export default function ControlPillars({ copy }: { copy: ArgusCopy['pillars'] }) {
  return (
    <section
      id="platform"
      aria-labelledby="argus-platform-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="argus-platform-title"
            index={copy.index}
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-12">
          {copy.cards.map((card, position) => (
            <Reveal
              key={card.title}
              delay={0.06 + position * 0.06}
              className={cn('h-full md:col-span-1', SPAN[position])}
            >
              <PillarCard card={card} />
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.3}>
          <p className="mt-8 text-[12px] leading-[1.6] text-agentos-subtle">{copy.footnote}</p>
        </Reveal>
      </div>
    </section>
  );
}
