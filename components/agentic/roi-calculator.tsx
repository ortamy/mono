'use client';

import { useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { calculateAgenticRoi, formatMonths, formatUsd } from '@/lib/agentic-roi';
import { GOALS, trackGoal } from '@/lib/metrika';
import SectionHeading from './section-heading';
import type { AgenticCopy, AgenticLang } from './copy';

const DEFAULTS = {
  missedPerWeek: 20,
  averageBookingValue: 120,
  closeRate: 35,
};

function numberFrom(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Missed-revenue calculator for the /ai-agents/clinics-hotels page.
 *
 * The visitor controls the volume and the assumptions; the only fixed inputs
 * are the 60% capture rate and the $400/mo pilot cost. The footnote makes the
 * estimate boundary explicit so the number reads as a planning tool, not a
 * guarantee.
 */
export default function RoiCalculator({
  copy,
  lang,
}: {
  copy: AgenticCopy['roi'];
  lang: AgenticLang;
}) {
  const [missedPerWeek, setMissedPerWeek] = useState(DEFAULTS.missedPerWeek);
  const [averageBookingValue, setAverageBookingValue] = useState(DEFAULTS.averageBookingValue);
  const [closeRate, setCloseRate] = useState(DEFAULTS.closeRate);
  const calculatorTracked = useRef(false);

  const trackCalculator = () => {
    if (calculatorTracked.current) return;
    calculatorTracked.current = true;
    trackGoal(GOALS.calculatorUsed, { page: 'agentic' });
  };

  const result = useMemo(
    () => calculateAgenticRoi({ missedPerWeek, averageBookingValue, closeRate }),
    [missedPerWeek, averageBookingValue, closeRate],
  );

  return (
    <section id="roi" className="scroll-mt-20 border-b border-agentos-line" aria-labelledby="agentic-roi-title">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="agentic-roi-title" label={copy.label} title={copy.title} lead={copy.lead} />

        <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="roi-missed" className="text-[13px] font-medium text-agentos-ink">
                  {copy.missedLabel}
                </label>
                <span className="text-[15px] font-semibold tabular-nums text-agentos-ink" aria-live="polite">
                  {missedPerWeek}
                </span>
              </div>
              <input
                id="roi-missed"
                type="range"
                min={0}
                max={200}
                step={1}
                value={missedPerWeek}
                onChange={(event) => {
                  trackCalculator();
                  setMissedPerWeek(numberFrom(event.target.value, DEFAULTS.missedPerWeek));
                }}
                className="mt-3 h-11 w-full accent-agentos-ink"
              />
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-agentos-subtle">
                <span>0</span>
                <span>200</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-subtle">{copy.missedHint}</p>
            </div>

            <div className="mt-6">
              <label htmlFor="roi-value" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
                {copy.valueLabel}
              </label>
              <input
                id="roi-value"
                type="number"
                min={10}
                max={5000}
                step={10}
                inputMode="numeric"
                value={averageBookingValue}
                onChange={(event) => {
                  trackCalculator();
                  setAverageBookingValue(numberFrom(event.target.value, DEFAULTS.averageBookingValue));
                }}
                className="h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-[14px] tabular-nums text-agentos-ink focus:border-agentos-ink focus:outline-none"
              />
              <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-subtle">{copy.valueHint}</p>
            </div>

            <div className="mt-6">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="roi-close" className="text-[13px] font-medium text-agentos-ink">
                  {copy.closeLabel}
                </label>
                <span className="text-[15px] font-semibold tabular-nums text-agentos-ink" aria-live="polite">
                  {closeRate}%
                </span>
              </div>
              <input
                id="roi-close"
                type="range"
                min={5}
                max={100}
                step={1}
                value={closeRate}
                onChange={(event) => {
                  trackCalculator();
                  setCloseRate(numberFrom(event.target.value, DEFAULTS.closeRate));
                }}
                className="mt-3 h-11 w-full accent-agentos-ink"
              />
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-agentos-subtle">
                <span>5%</span>
                <span>100%</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-subtle">{copy.closeHint}</p>
            </div>

            <p className="mt-6 border-t border-agentos-line pt-4 text-[11.5px] leading-[1.55] text-agentos-subtle">
              {copy.captureNote}
            </p>
          </div>

          <div className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
            <div aria-live="polite">
              <dl className="divide-y divide-agentos-line">
                <div className="pb-4">
                  <dt className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                    {copy.riskLabel}
                  </dt>
                  <dd className="mt-1 text-[32px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink sm:text-[36px]">
                    {formatUsd(result.revenueAtRisk, lang)}
                    <span className="ml-1 text-[13px] font-medium tracking-normal text-agentos-muted">
                      {copy.perMonth}
                    </span>
                  </dd>
                </div>

                <div className="py-4">
                  <dt className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                    {copy.recoveredLabel}
                  </dt>
                  <dd className="mt-1 text-[32px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-upText sm:text-[36px]">
                    {formatUsd(result.recoveredRevenue, lang)}
                    <span className="ml-1 text-[13px] font-medium tracking-normal text-agentos-muted">
                      {copy.perMonth}
                    </span>
                  </dd>
                </div>

                <div className="pt-4">
                  <dt className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                    {copy.paybackLabel}
                  </dt>
                  <dd className="mt-1 text-[28px] font-semibold leading-none tracking-[-1px] tabular-nums text-agentos-ink sm:text-[32px]">
                    {formatMonths(result.paybackMonths, copy.months, copy.lessThanMonth, lang)}
                  </dd>
                </div>
              </dl>
            </div>

            <p className="mt-4 text-[11.5px] leading-[1.55] text-agentos-subtle">{copy.note}</p>

            <a
              href="#audit"
              data-cta="roi"
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {copy.cta}
              <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
