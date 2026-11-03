'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ShieldCheck, Terminal as TerminalIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentOsCopy } from './copy';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const TONE: Record<'muted' | 'violet' | 'cyan', string> = {
  muted: 'text-agentos-muted',
  violet: 'text-agentos-neon-violet',
  cyan: 'text-agentos-neon-cyan',
};

type DashboardCopy = AgentOsCopy['hero']['dashboard'];

/**
 * The hero visual: a deliberately always-dark control-plane mockup.
 *
 * It is a product screenshot built from CSS, not a real dashboard: every node
 * is decor and the whole frame is exposed to assistive tech as one labelled
 * `role="img"`. The frame pins `data-theme="dark"` and `agentos-dark-scope` so
 * it stays dark on the light page; `agent-os-mockup` fixes the surface to the
 * console near-black (#0a0a0a). The only colour outside the neutral palette
 * lives here — the violet kernel spine, the cyan approval gate and the
 * terminal accents — which is exactly where the design system allows
 * illustration colour.
 */
export default function Dashboard({
  dashboard,
  visualSr,
}: {
  dashboard: DashboardCopy;
  visualSr: string;
}) {
  const reduceMotion = useReducedMotion();

  const enter = (delay: number) => ({
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduceMotion ? 0 : 0.5,
      delay: reduceMotion ? 0 : delay,
      ease: EASE,
    },
  });

  return (
    <div className="relative mx-auto w-full max-w-[540px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-8 rounded-[28px] bg-[radial-gradient(circle_at_30%_0%,var(--agentos-neon-violet-soft),transparent_58%),radial-gradient(circle_at_82%_100%,var(--agentos-neon-cyan-soft),transparent_58%)] blur-2xl"
      />

      <motion.div
        role="img"
        aria-label={visualSr}
        data-theme="dark"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE }}
        className="agentos-dark-scope agent-os-mockup relative overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-bg text-agentos-ink shadow-2xl"
      >
        {/* Window chrome */}
        <div className="flex h-10 items-center justify-between gap-3 border-b border-agentos-line px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <TerminalIcon size={13} strokeWidth={1.7} aria-hidden="true" className="text-agentos-neon-violet" />
            <span className="truncate text-[11px] font-semibold tracking-[-0.3px] text-agentos-ink">
              {dashboard.product}
            </span>
            <span className="hidden rounded-control border border-agentos-line px-1.5 py-0.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted sm:inline">
              {dashboard.plane}
            </span>
          </div>
          <div className="flex flex-none items-center gap-1.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted">
            <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse" aria-hidden="true" />
            {dashboard.live}
            <span className="hidden tabular-nums text-agentos-faint sm:inline">{dashboard.time}</span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-1 border-b border-agentos-line px-2.5 py-1.5 text-[8px] uppercase tracking-[0.12em] sm:px-3">
          {dashboard.tabs.map((tab, index) => (
            <span
              key={tab}
              className={cn(
                'rounded-control px-2 py-1',
                index === 0
                  ? 'border border-agentos-line bg-agentos-soft text-agentos-ink'
                  : 'text-agentos-muted',
              )}
            >
              {tab}
            </span>
          ))}
          <span className="ml-auto tabular-nums text-agentos-faint">{dashboard.version}</span>
        </div>

        <div className="grid gap-2 p-2 sm:grid-cols-[minmax(0,1fr)_146px] sm:p-3">
          {/* Kernel → agents → approval graph */}
          <div className="relative overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card p-2.5 sm:p-3">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(circle,var(--agentos-line)_1px,transparent_1px)] [background-size:16px_16px]"
            />

            <div className="relative">
              <div className="flex items-center justify-between text-[8px] uppercase tracking-[0.12em] text-agentos-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-agentos-neon-violet" aria-hidden="true" />
                  kernel.plan
                </span>
                <span className="tabular-nums">{dashboard.kernel.load}</span>
              </div>

              <motion.div {...enter(0.25)} className="mt-2 rounded-agentos border border-agentos-line bg-agentos-card p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">
                      {dashboard.kernel.label}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] font-medium leading-[1.2] text-agentos-ink">
                      {dashboard.kernel.name}
                    </p>
                  </div>
                  <span className="flex flex-none items-center gap-1 text-[8px] uppercase tracking-[0.1em] text-agentos-neon-cyan">
                    <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan" aria-hidden="true" />
                    {dashboard.kernel.status}
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-2 text-[9px] tabular-nums text-agentos-muted">
                  <span>{dashboard.kernel.tasks}</span>
                  <span className="ml-auto text-agentos-faint">{dashboard.kernel.load} load</span>
                </div>
                <div className="mt-1.5 h-px w-full bg-agentos-line" aria-hidden="true">
                  <div className="h-full w-[72%] bg-agentos-neon-violet" />
                </div>
              </motion.div>

              <Connector tone="violet" delay={0.4} reduceMotion={reduceMotion} />

              {/* Agent mesh */}
              <div className="grid grid-cols-3 gap-1.5">
                {dashboard.agents.map((agent, index) => (
                  <motion.div
                    key={agent.name}
                    {...enter(0.48 + index * 0.06)}
                    className="min-w-0 rounded-control border border-agentos-line bg-agentos-card p-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-medium text-agentos-ink">{agent.name}</span>
                      <span
                        className={cn(
                          'h-1 w-1 flex-none rounded-full',
                          agent.status === 'queued' ? 'bg-agentos-faint' : 'bg-agentos-neon-cyan',
                        )}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-0.5 truncate text-[7px] uppercase tracking-[0.1em] text-agentos-muted">
                      {agent.role}
                    </p>
                    <p className="mt-1 truncate text-[8px] tabular-nums text-agentos-faint">{agent.metric}</p>
                  </motion.div>
                ))}
              </div>

              <Connector tone="violet" delay={0.66} reduceMotion={reduceMotion} />

              {/* Human approval gate */}
              <motion.div
                {...enter(0.72)}
                className="rounded-agentos border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <ShieldCheck size={12} strokeWidth={1.7} aria-hidden="true" className="text-agentos-neon-cyan" />
                  <span className="text-[8px] uppercase tracking-[0.12em] text-agentos-neon-cyan">
                    {dashboard.approval.label}
                  </span>
                  <span className="ml-auto hidden text-[8px] text-agentos-muted sm:inline">
                    {dashboard.approval.note}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-agentos-ink">{dashboard.approval.title}</p>
                    <p className="truncate text-[8px] text-agentos-muted">{dashboard.approval.detail}</p>
                  </div>
                  <div className="flex flex-none gap-1">
                    <span className="rounded-control border border-agentos-neon-cyan-line bg-agentos-bg px-1.5 py-0.5 text-[8px] font-medium text-agentos-neon-cyan">
                      {dashboard.approval.approve}
                    </span>
                    <span className="rounded-control border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[8px] text-agentos-muted">
                      {dashboard.approval.hold}
                    </span>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Resource allocator */}
          <div className="flex flex-col gap-2">
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-2.5">
              <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">resource allocation</p>
              <div className="mt-2 space-y-2">
                {dashboard.kernel.bars.map((bar) => (
                  <div key={bar.label}>
                    <div className="flex items-center justify-between text-[8px] text-agentos-muted">
                      <span>{bar.label}</span>
                      <span className="tabular-nums text-agentos-faint">{bar.value}%</span>
                    </div>
                    <div className="mt-1 h-px w-full bg-agentos-line">
                      <div
                        className="h-full bg-agentos-ink"
                        style={{ width: `${bar.value}%` }}
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="hidden flex-1 rounded-agentos border border-agentos-line bg-agentos-card p-2.5 sm:block">
              <p className="text-[8px] uppercase tracking-[0.12em] text-agentos-muted">policy</p>
              <div className="mt-2 space-y-1.5 text-[8px] leading-[1.4]">
                <p className="flex items-center justify-between gap-2 text-agentos-muted">
                  <span>write</span>
                  <span className="text-agentos-neon-cyan">gated</span>
                </p>
                <p className="flex items-center justify-between gap-2 text-agentos-muted">
                  <span>refund</span>
                  <span className="text-agentos-neon-cyan">gated</span>
                </p>
                <p className="flex items-center justify-between gap-2 text-agentos-muted">
                  <span>read</span>
                  <span className="text-agentos-faint">auto</span>
                </p>
              </div>
              <div className="mt-2 border-t border-agentos-line pt-2 text-[8px] leading-[1.4] text-agentos-faint">
                <p>scope: per-agent</p>
                <p>audit: append-only</p>
              </div>
            </div>
          </div>
        </div>

        {/* Terminal */}
        <div className="border-t border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[9px] leading-[1.75] sm:px-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[8px] uppercase tracking-[0.14em] text-agentos-faint">
              <TerminalIcon size={10} strokeWidth={1.7} aria-hidden="true" />
              terminal
            </div>
            <span className="flex flex-none items-center gap-1 rounded-control border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft px-1.5 py-0.5 text-[8px] font-medium tracking-[0.04em] text-agentos-neon-cyan">
              <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan" aria-hidden="true" />
              {dashboard.savingsBadge}
            </span>
          </div>
          <div className="mt-1.5 space-y-0.5">
            {dashboard.terminal.lines.map((line) => (
              <p key={line.text} className="truncate">
                <span className="text-agentos-neon-violet">{dashboard.terminal.prompt}$</span>{' '}
                <span className={TONE[line.tone]}>{line.text}</span>
              </p>
            ))}
            <p aria-hidden="true">
              <span className="text-agentos-neon-violet">{dashboard.terminal.prompt}$</span>{' '}
              <span className="inline-block h-2.5 w-1 animate-pulse bg-agentos-ink align-middle" />
            </p>
          </div>
        </div>

        {/* Live metrics */}
        <div className="grid grid-cols-3 divide-x divide-agentos-line border-t border-agentos-line">
          {dashboard.metrics.map((metric) => (
            <div key={metric.label} className="min-w-0 px-3 py-2 sm:px-4">
              <p className="truncate text-[8px] uppercase tracking-[0.12em] text-agentos-muted">{metric.label}</p>
              <p className="mt-0.5 truncate text-[12px] font-medium tabular-nums tracking-[-0.3px] text-agentos-ink">
                {metric.value}
              </p>
            </div>
          ))}
        </div>
      </motion.div>

      <p className="mt-3 text-center text-pretty text-[11px] leading-[1.5] text-agentos-subtle">
        {dashboard.caption}
      </p>
    </div>
  );
}

/** Hairline between graph stages with a single travelling status dot. */
function Connector({
  tone,
  delay,
  reduceMotion,
}: {
  tone: 'violet' | 'cyan';
  delay: number;
  reduceMotion: boolean | null;
}) {
  return (
    <div className="relative mx-auto h-5 w-px bg-agentos-line" aria-hidden="true">
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : delay }}
        className={cn(
          'absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full',
          tone === 'violet' ? 'bg-agentos-neon-violet' : 'bg-agentos-neon-cyan',
        )}
      />
    </div>
  );
}
