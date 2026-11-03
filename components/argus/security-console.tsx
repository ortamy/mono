'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { LockKeyhole, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ArgusHeroConsole } from './copy';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const TONE = {
  up: 'text-agentos-upText',
  down: 'text-agentos-down',
  neutral: 'text-agentos-muted',
} as const;

/**
 * The hero visual: an always-dark security-plane console.
 *
 * The page follows the site theme, but this frame pins `data-theme="dark"` and
 * `agentos-dark-scope`, like a product screenshot. It is exposed to assistive
 * tech as one labelled `role="img"`; the caption outside states that the
 * request is illustrative, so the numbers are never read as customer telemetry.
 *
 * Colour is limited to status: red for the detected attack, green for the
 * blocked decision and the append-only event. Everything else is neutral.
 */
export default function SecurityConsole({ console: data }: { console: ArgusHeroConsole }) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="relative mx-auto w-full max-w-[460px]">
      <motion.div
        role="img"
        aria-label={data.visualSr}
        data-theme="dark"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE }}
        className="agentos-dark-scope overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-bg text-agentos-ink"
      >
        <div className="flex h-10 items-center justify-between gap-2 border-b border-agentos-line px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Terminal
              size={13}
              strokeWidth={1.7}
              aria-hidden="true"
              className="shrink-0 text-agentos-muted"
            />
            <span className="truncate text-[11px] font-semibold tracking-[-0.3px] text-agentos-ink">
              {data.product}
            </span>
            <span className="hidden shrink-0 rounded-control border border-agentos-line px-1.5 py-0.5 text-[8px] uppercase tracking-[0.12em] text-agentos-muted sm:inline">
              {data.plane}
            </span>
          </div>
          <div className="flex flex-none items-center gap-1.5 text-[8px] uppercase tracking-[0.12em] text-agentos-muted">
            <span
              className="h-1 w-1 rounded-full bg-agentos-up motion-safe:animate-pulse"
              aria-hidden="true"
            />
            {data.live}
            <span className="hidden tabular-nums text-agentos-faint sm:inline">{data.time}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-1.5 text-[8px] uppercase tracking-[0.1em] text-agentos-muted sm:px-4">
          <span className="truncate">{data.policy}</span>
          <span className="flex flex-none items-center gap-1 text-agentos-ink">
            <LockKeyhole size={9} strokeWidth={1.8} aria-hidden="true" />
            {data.mode}
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-hidden border-b border-agentos-line px-2 py-1.5 sm:px-3">
          {data.pipeline.map((step, index) => (
            <div key={step} className="flex min-w-0 items-center gap-1">
              {index > 0 ? (
                <span className="h-px w-1.5 shrink-0 bg-agentos-line" aria-hidden="true" />
              ) : null}
              <span
                className={cn(
                  'truncate text-[7px] uppercase tracking-[0.06em]',
                  index === 2 ? 'text-agentos-ink' : 'text-agentos-muted',
                )}
              >
                {step}
              </span>
            </div>
          ))}
        </div>

        <div className="p-2 sm:p-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_132px]">
            <div className="min-w-0 space-y-2">
              <div className="rounded-control border border-agentos-line bg-agentos-card p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[8px] uppercase tracking-[0.1em] text-agentos-muted">
                    {data.request.label}
                  </span>
                  <span className="truncate font-['DM_Mono'] text-[7px] text-agentos-faint">
                    {data.request.meta}
                  </span>
                </div>
                <div className="mt-2 space-y-1 font-['DM_Mono'] text-[9px] leading-[1.5]">
                  {data.request.lines.map((line, index) => (
                    <p
                      key={line}
                      className={cn(
                        'break-words',
                        index === 2 ? 'text-agentos-muted' : 'text-agentos-ink',
                      )}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-control border border-agentos-line font-['DM_Mono']">
                {data.transforms.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 border-b border-agentos-line px-2.5 py-1.5 last:border-b-0"
                  >
                    <span className="shrink-0 text-[8px] text-agentos-muted">
                      {row.label}
                    </span>
                    <span className="flex min-w-0 items-center justify-end gap-1.5">
                      <span className={cn('truncate text-[8px]', TONE[row.tone])}>
                        {row.value}
                      </span>
                      <span className="hidden text-[7px] uppercase tracking-[0.06em] text-agentos-faint sm:inline">
                        {row.status}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-control border border-agentos-upLine bg-agentos-upSoft p-2.5">
              <p className="text-[7px] uppercase tracking-[0.1em] text-agentos-muted">
                {data.decision.label}
              </p>
              <p className="mt-1 text-[14px] font-semibold leading-none tracking-[-0.3px] text-agentos-upText">
                {data.decision.status}
              </p>
              <div className="mt-2 space-y-1 font-['DM_Mono'] text-[7px] leading-[1.5] text-agentos-muted">
                <p>{data.decision.risk}</p>
                <p>{data.decision.policy}</p>
                <p className="text-agentos-ink">{data.decision.model}</p>
                <p>{data.decision.audit}</p>
              </div>
            </div>
          </div>

          <div className="mt-2 rounded-control border border-agentos-line bg-agentos-card px-2.5 py-2">
            <p className="text-[7px] uppercase tracking-[0.1em] text-agentos-muted">
              {data.terminal.label}
            </p>
            <div className="mt-2 space-y-1.5 font-['DM_Mono'] text-[8px] leading-[1.6]">
              {data.terminal.lines.map((line) => (
                <div key={`${line.time}-${line.text}`} className="flex items-start gap-2">
                  <span className="shrink-0 tabular-nums text-agentos-faint">{line.time}</span>
                  <span className={cn('min-w-0 flex-1 whitespace-pre-wrap break-words', TONE[line.tone])}>
                    {line.text}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {data.metrics.map((metric) => (
              <div
                key={metric.label}
                className="flex min-w-0 flex-col gap-1 rounded-control border border-agentos-line bg-agentos-card px-2.5 py-2"
              >
                <p className="min-w-0 break-words text-[7px] uppercase leading-[1.3] tracking-[0.08em] text-agentos-muted">
                  {metric.label}
                </p>
                <p className="truncate font-['DM_Mono'] text-[9px] tabular-nums text-agentos-ink">
                  {metric.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      <p className="mt-3 text-[11px] leading-[1.6] text-agentos-subtle">{data.caption}</p>
    </div>
  );
}
