'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Network } from 'lucide-react';
import { ENTERPRISE_ICONS } from './icons';
import type { enterpriseCopy } from './copy';

type NetworkCopy = (typeof enterpriseCopy)['hero']['network'];

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Pure CSS/Tailwind control-plane mockup.
 *
 * The screen is intentionally dark in both page themes (like a product
 * screenshot): `data-theme="dark"` scopes the dark token values to this frame,
 * so no HEX, no `dark:` utilities and no inverted light-theme surprise.
 * Everything inside is monochrome; the only motion is the orchestrator ring,
 * the spoke draw-in and the staggered nodes.
 */
export default function AgentNetwork({
  network,
  visualSr,
}: {
  network: NetworkCopy;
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
    <div className="relative mx-auto w-full max-w-[440px]">
      <motion.div
        role="img"
        aria-label={visualSr}
        data-theme="dark"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE }}
        className="agentos-dark-scope overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-bg text-agentos-ink"
      >
        <div className="flex h-10 items-center justify-between gap-3 border-b border-agentos-line px-3 sm:px-4">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold tracking-[-0.4px] text-agentos-ink">
              {network.product}
            </span>
            <span className="text-[9px] uppercase tracking-[0.14em] text-agentos-muted">
              {network.plane}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-agentos-muted">
            <span className="h-1 w-1 rounded-full bg-agentos-ink motion-safe:animate-pulse" />
            {network.live}
            <span className="hidden tabular-nums text-agentos-faint sm:inline">{network.time}</span>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-agentos-line px-3 py-2 text-[9px] uppercase tracking-[0.12em] text-agentos-muted sm:px-4">
          <span>{network.label}</span>
          <span className="tabular-nums">{network.summary}</span>
        </div>

        <div className="px-3 pb-3 pt-1 sm:px-4 sm:pb-4">
          <div className="relative mx-auto aspect-square w-full max-w-[340px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(circle,var(--agentos-line)_1px,transparent_1px)] [background-size:18px_18px]"
            />

            <Spoke angle={-135} delay={0.42} reduceMotion={reduceMotion} />
            <Spoke angle={-45} delay={0.5} reduceMotion={reduceMotion} />
            <Spoke angle={135} delay={0.58} reduceMotion={reduceMotion} />
            <Spoke angle={45} delay={0.66} reduceMotion={reduceMotion} />

            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 h-[208px] w-[208px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-agentos-line"
            />
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 h-[164px] w-[164px] -translate-x-1/2 -translate-y-1/2"
            >
              <motion.span
                className="block h-full w-full rounded-full border border-agentos-line"
                animate={{ scale: [1, 1.06, 1], opacity: [0.55, 0.95, 0.55] }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { duration: 4, repeat: Infinity, ease: 'easeInOut' }
                }
              />
            </div>

            <div className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
              <motion.div
                {...enter(0.3)}
                className="w-[132px] rounded-agentos border border-agentos-line bg-agentos-card p-3 sm:w-[148px]"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <Network size={14} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <p className="text-[11px] font-medium leading-[1.2] text-agentos-ink">
                    {network.orchestrator.name}
                  </p>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
                  <span className="text-[9px] uppercase tracking-[0.12em] text-agentos-muted">
                    {network.orchestrator.status}
                  </span>
                  <span className="ml-auto text-[10px] tabular-nums text-agentos-faint">
                    {network.orchestrator.load}
                  </span>
                </div>

                <div className="mt-2 h-px w-full bg-agentos-line" aria-hidden="true">
                  <div className="h-full w-[72%] bg-agentos-ink" />
                </div>
                <p className="mt-1.5 text-[10px] tabular-nums text-agentos-muted">
                  {network.orchestrator.tasks}
                </p>
              </motion.div>
            </div>

            <div className="absolute left-0 top-0 z-20">
              <AgentNode
                agent={network.agents[0]}
                delay={0.72}
                reduceMotion={reduceMotion}
              />
            </div>
            <div className="absolute right-0 top-0 z-20">
              <AgentNode
                agent={network.agents[1]}
                delay={0.8}
                reduceMotion={reduceMotion}
              />
            </div>
            <div className="absolute bottom-0 left-0 z-20">
              <AgentNode
                agent={network.agents[2]}
                delay={0.88}
                reduceMotion={reduceMotion}
              />
            </div>
            <div className="absolute bottom-0 right-0 z-20">
              <AgentNode
                agent={network.agents[3]}
                delay={0.96}
                reduceMotion={reduceMotion}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-agentos-line border-t border-agentos-line">
          {network.metrics.map((metric) => (
            <div key={metric.label} className="px-3 py-2.5 sm:px-4">
              <p className="text-[9px] uppercase tracking-[0.12em] text-agentos-muted">
                {metric.label}
              </p>
              <p className="mt-1 text-[13px] font-medium tabular-nums tracking-[-0.3px] text-agentos-ink">
                {metric.value}
              </p>
            </div>
          ))}
        </div>
      </motion.div>

      <p className="mt-3 text-center text-pretty text-[12px] leading-[1.5] text-agentos-subtle">
        {network.caption}
      </p>
    </div>
  );
}

/** Hairline from the orchestrator centre to a corner node. */
function Spoke({
  angle,
  delay,
  reduceMotion,
}: {
  angle: number;
  delay: number;
  reduceMotion: boolean | null;
}) {
  return (
    <span
      aria-hidden="true"
      className="absolute left-1/2 top-1/2 w-[52%] origin-left"
      style={{ transform: `rotate(${angle}deg)` }}
    >
      <motion.span
        className="block h-px w-full origin-left bg-agentos-line"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{
          duration: reduceMotion ? 0 : 0.7,
          delay: reduceMotion ? 0 : delay,
          ease: EASE,
        }}
      />
    </span>
  );
}

function AgentNode({
  agent,
  delay,
  reduceMotion,
}: {
  agent: NetworkCopy['agents'][number];
  delay: number;
  reduceMotion: boolean | null;
}) {
  const Icon = ENTERPRISE_ICONS[agent.icon];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : 0.5,
        delay: reduceMotion ? 0 : delay,
        ease: EASE,
      }}
      className="w-[92px] rounded-control border border-agentos-line bg-agentos-card px-2.5 py-2 sm:w-[100px]"
    >
      <div className="flex items-center justify-between">
        <Icon size={13} strokeWidth={1.7} className="text-agentos-muted" aria-hidden="true" />
        <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
      </div>
      <p className="mt-1.5 text-[11px] font-medium leading-none text-agentos-ink">{agent.name}</p>
      <p className="mt-1 text-[10px] leading-none tabular-nums text-agentos-muted">{agent.metric}</p>
    </motion.div>
  );
}
