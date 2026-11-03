import { Activity, Building2, Check, ShieldCheck, TrendingUp } from 'lucide-react';

import { cn } from '@/lib/utils';

import type { EnterpriseOsVisual } from './copy';

/**
 * Hero visual for /enterprise-os: an always-dark "board screen" mockup.
 *
 * It mirrors the Agent OS console (components/agent-os/dashboard.tsx): the same
 * `agentos-dark-scope` + `agent-os-mockup` frame keeps the surface near-black in
 * both page themes, and the whole frame is exposed to assistive tech as a single
 * labelled `role="img"` — every node inside is decor. Unlike `Dashboard` it is a
 * server component: nothing here needs client state, so the page ships no extra
 * JS for the screenshot. The pulse is CSS-only and respects reduced motion.
 *
 * Colour follows the design system: neutral `agentos-*` tokens everywhere, the
 * neon pair only inside this illustration (violet for the agent fleet, cyan for
 * live/SLA), and the semantic `up*` triple for the compliance and queue status.
 */
export default function EnterpriseVisual({ visual }: { visual: EnterpriseOsVisual }) {
  return (
    <div className="relative mx-auto w-full max-w-[540px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[28px] bg-[radial-gradient(circle_at_30%_0%,var(--agentos-neon-violet-soft),transparent_58%),radial-gradient(circle_at_82%_100%,var(--agentos-neon-cyan-soft),transparent_58%)] blur-2xl sm:-inset-8"
      />

      <div
        role="img"
        aria-label={visual.sr}
        data-theme="dark"
        className="agentos-dark-scope agent-os-mockup relative overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-bg text-agentos-ink shadow-2xl"
      >
        {/* Window chrome */}
        <div className="flex h-10 items-center justify-between gap-3 border-b border-agentos-line px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Building2 size={13} strokeWidth={1.7} aria-hidden="true" className="text-agentos-neon-violet" />
            <span className="truncate text-[11px] font-semibold tracking-[-0.3px] text-agentos-ink">
              {visual.product}
            </span>
            <span className="hidden rounded-control border border-agentos-line px-1.5 py-0.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted sm:inline">
              {visual.plane}
            </span>
          </div>
          <div className="flex flex-none items-center gap-1.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted">
            <span
              className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
              aria-hidden="true"
            />
            {visual.live}
            <span className="hidden tabular-nums text-agentos-subtle sm:inline">{visual.time}</span>
          </div>
        </div>

        <div className="grid gap-2 p-2 sm:p-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            {/* Global agent fleet: node map */}
            <article className="relative overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card p-2.5 sm:p-3">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(circle,var(--agentos-line)_1px,transparent_1px)] [background-size:14px_14px]"
              />

              <div className="relative">
                <div className="flex items-center justify-between gap-2 text-[8px] uppercase tracking-[0.12em]">
                  <span className="flex items-center gap-1.5 text-agentos-muted">
                    <span className="h-1 w-1 rounded-full bg-agentos-neon-violet" aria-hidden="true" />
                    {visual.fleet.label}
                  </span>
                  <span className="flex items-center gap-1 text-agentos-neon-cyan">
                    <span
                      className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
                      aria-hidden="true"
                    />
                    {visual.live}
                  </span>
                </div>

                <p className="mt-1.5 text-[19px] font-semibold leading-[1.1] tracking-[-0.6px] text-agentos-ink">
                  {visual.fleet.value}
                </p>
                <p className="mt-0.5 text-[8px] text-agentos-subtle">{visual.fleet.note}</p>

                <div aria-hidden="true" className="mt-2.5 grid grid-cols-8 gap-1">
                  {FLEET_NODES.map((tone, index) => (
                    <span
                      key={index}
                      className={cn(
                        'h-1.5 w-1.5 justify-self-center rounded-full',
                        tone === 'violet' && 'bg-agentos-neon-violet',
                        tone === 'cyan' && 'bg-agentos-neon-cyan',
                        tone === 'idle' && 'bg-agentos-line',
                      )}
                    />
                  ))}
                </div>
              </div>
            </article>

            {/* Security & audit: green compliance status */}
            <article className="rounded-agentos border border-agentos-upLine bg-agentos-upSoft p-2.5 sm:p-3">
              <div className="flex items-center gap-1.5">
                <ShieldCheck size={12} strokeWidth={1.7} aria-hidden="true" className="text-agentos-up" />
                <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">
                  {visual.security.label}
                </p>
              </div>

              <p className="mt-1.5 text-[15px] font-semibold leading-[1.15] tracking-[-0.4px] text-agentos-upText">
                {visual.security.value}
              </p>
              <p className="mt-0.5 text-[8px] text-agentos-subtle">{visual.security.note}</p>

              <ul className="mt-2 space-y-1">
                {visual.security.checks.map((check) => (
                  <li key={check} className="flex items-center gap-1.5 text-[8px] text-agentos-subtle">
                    <Check size={9} strokeWidth={2.2} aria-hidden="true" className="flex-none text-agentos-up" />
                    <span className="truncate">{check}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {/* Operational cost saved: growth chart */}
            <article className="rounded-agentos border border-agentos-line bg-agentos-card p-2.5 sm:p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[8px] uppercase leading-[1.3] tracking-[0.12em] text-agentos-muted">
                  {visual.cost.label}
                </p>
                <TrendingUp
                  size={11}
                  strokeWidth={1.7}
                  aria-hidden="true"
                  className="flex-none text-agentos-neon-violet"
                />
              </div>

              <p className="mt-1.5 text-[18px] font-semibold leading-[1.1] tracking-[-0.5px] text-agentos-ink tabular-nums">
                {visual.cost.value}
              </p>
              <p className="mt-0.5 text-[8px] text-agentos-subtle">{visual.cost.note}</p>

              <div aria-hidden="true" className="mt-2.5 flex h-12 items-end gap-1">
                {COST_BARS.map((height, index) => (
                  <span
                    key={index}
                    className={cn(
                      'flex-1 rounded-[1px]',
                      index >= COST_BARS.length - 2 ? 'bg-agentos-neon-violet' : 'bg-agentos-line',
                    )}
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </article>

            {/* SLA status: pulse + uptime ticks */}
            <article className="rounded-agentos border border-agentos-line bg-agentos-card p-2.5 sm:p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">{visual.sla.label}</p>
                <span className="flex items-center gap-1 text-[8px] uppercase tracking-[0.1em] text-agentos-neon-cyan">
                  <span
                    className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
                    aria-hidden="true"
                  />
                  {visual.live}
                </span>
              </div>

              <p className="mt-1.5 text-[18px] font-semibold leading-[1.1] tracking-[-0.5px] text-agentos-ink tabular-nums">
                {visual.sla.value}
              </p>
              <p className="mt-0.5 text-[8px] text-agentos-subtle">{visual.sla.note}</p>

              <div aria-hidden="true" className="mt-3 flex gap-0.5">
                {Array.from({ length: 14 }, (_, index) => (
                  <span
                    key={index}
                    className={cn('h-1.5 flex-1 rounded-full', index === 6 ? 'bg-agentos-line' : 'bg-agentos-neon-cyan')}
                  />
                ))}
              </div>
            </article>
          </div>

          {/* Action queue: zero blockers */}
          <article className="rounded-agentos border border-agentos-line bg-agentos-card px-2.5 py-2 sm:px-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">{visual.queue.label}</p>
              <span className="flex items-center gap-1 text-[9px] font-medium tabular-nums text-agentos-upText">
                <span className="h-1 w-1 rounded-full bg-agentos-up" aria-hidden="true" />
                {visual.queue.value}
              </span>
            </div>

            <div aria-hidden="true" className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-agentos-line">
              <span className="block h-full w-full bg-agentos-up" />
            </div>

            <p className="mt-1 text-[8px] text-agentos-subtle">{visual.queue.note}</p>
          </article>
        </div>

        {/* Board-level stats */}
        <div className="grid grid-cols-3 divide-x divide-agentos-line border-t border-agentos-line">
          {visual.stats.map((stat) => (
            <div key={stat.label} className="min-w-0 px-3 py-2 sm:px-4">
              <p className="truncate text-[8px] uppercase tracking-[0.12em] text-agentos-muted">{stat.label}</p>
              <p className="mt-0.5 truncate text-[12px] font-medium tabular-nums tracking-[-0.3px] text-agentos-ink">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-3 text-center text-pretty text-[11px] leading-[1.5] text-agentos-subtle">
        {visual.caption}
      </p>
    </div>
  );
}

/**
 * Decorative fleet map: 8×4 nodes, most idle, a few violet (running agents)
 * and three cyan (gateways). Fixed order keeps the illustration deterministic.
 */
const FLEET_NODES: readonly ('idle' | 'violet' | 'cyan')[] = Array.from({ length: 32 }, (_, index) => {
  if ([3, 6, 9, 13, 16, 20, 22, 26, 29].includes(index)) return 'violet';
  if ([7, 15, 23].includes(index)) return 'cyan';
  return 'idle';
});

/** Monthly savings trend: ascending bars, last two highlighted. */
const COST_BARS = [28, 36, 33, 45, 52, 61, 74, 88, 100] as const;
