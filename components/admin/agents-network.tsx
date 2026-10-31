'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Loader2, Play, Waypoints } from 'lucide-react';

import type { AgentPriority, AgentSummary } from '@/lib/agents/types';
import { useAdminI18n } from './i18n';

/**
 * «Agent Network» — второй режим вкладки «Агенты»: граф связей вместо сетки карточек.
 *
 * В центре — оркестратор (`agentType === 'orchestrator'`, в сиде meta-agent),
 * по кольцу — worker-агенты. Связи рисуются SVG-спицами: они выходят из-под
 * центральной карточки и уходят под карточки узлов, поэтому «прилипают» к
 * обоим концам без ручных отступов. Поверх линий идёт пунктир с анимацией
 * `stroke-dashoffset` — он читается как поток данных от оркестратора к агенту.
 *
 * Поле намеренно тёмное в обеих темах админки, как мокап «Agent Network» на
 * /enterprise: `data-theme="dark"` вместе с `agentos-dark-scope` пересобирает
 * алиасы `--agentos-*` внутри рамки, иначе светлая тема сделала бы карточки
 * светлыми на фоне #0A0A0A.
 *
 * Клик по узлу запускает того же агента, что и кнопка в карточке. Прогон,
 * ошибки и модалка отчёта живут в родителе — здесь только представление,
 * поэтому два режима используют один и тот же обработчик и один `runningId`.
 *
 * На узких экранах поле не сжимается до нечитаемого: оно горизонтально
 * прокручивается (min-w), а не превращается в кашу из наложенных узлов.
 */

type GraphViewProps = {
  /** Worker-агенты кольца — уже отфильтрованные по приоритету. */
  agents: AgentSummary[];
  /** Оркестратор в центре; null — в базе нет агента-планировщика. */
  orchestrator: AgentSummary | null;
  /** Какой агент сейчас генерирует отчёт (спиннер и блокировка кнопок). */
  runningId: string | null;
  /** Запуск агента: тот же обработчик, что у кнопки в сетке. */
  onRun: (agent: AgentSummary) => void;
};

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Центр поля и радиус кольца в координатах viewBox 0..100 (поле квадратное). */
const CENTER = 50;
const RING_RADIUS = 42;

/**
 * Ширина карточки узла. На кольце из 16 агентов крупные карточки налезают
 * друг на друга, поэтому чем больше узлов, тем компактнее карточка.
 */
function nodeWidthClass(total: number): string {
  if (total <= 8) return 'w-[136px]';
  if (total <= 12) return 'w-[124px]';
  if (total <= 16) return 'w-[108px]';
  return 'w-[96px]';
}

/** Цвет точки важности: critical — красный, routine — янтарный, on-demand — серый. */
const PRIORITY_DOT: Record<AgentPriority, string> = {
  critical: 'bg-agentos-down',
  routine: 'bg-agentos-warn',
  'on-demand': 'bg-agentos-faint',
};

const PRIORITY_ORDER: AgentPriority[] = ['critical', 'routine', 'on-demand'];

export default function AgentsNetwork({ agents, orchestrator, runningId, onRun }: GraphViewProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.network;
  const reduceMotion = useReducedMotion();
  /** Узел, на котором курсор/фокус: подсвечиваем его спицу. */
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const busy = runningId !== null;
  const widthClass = nodeWidthClass(agents.length);

  const nodes = agents.map((agent, index) => {
    const angle = (index / agents.length) * Math.PI * 2 - Math.PI / 2;
    return {
      agent,
      x: CENTER + Math.cos(angle) * RING_RADIUS,
      y: CENTER + Math.sin(angle) * RING_RADIUS,
    };
  });

  const enter = (delay: number) => ({
    initial: { opacity: 0, scale: 0.94 },
    animate: { opacity: 1, scale: 1 },
    transition: { duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : delay, ease: EASE },
  });

  return (
    <div
      data-theme="dark"
      className="agentos-dark-scope overflow-hidden rounded-agentos border border-agentos-line bg-[#0A0A0A]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2 sm:px-4">
        <p className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-agentos-muted">
          <span
            className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
            aria-hidden="true"
          />
          {copy.label}
        </p>
        <p className="text-[11px] tabular-nums text-agentos-subtle">{copy.agentsCount(agents.length)}</p>
      </div>

      <div className="overflow-x-auto overscroll-x-contain">
        <div className="relative mx-auto min-w-[744px] max-w-[844px] p-3">
          {/* Точечная матрица как на лендинге: 1px точки токеном линии. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(circle,var(--agentos-line)_1px,transparent_1px)] [background-size:20px_20px]"
          />
          {/* Неоновое гало вокруг оркестратора — только декор. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-[52%] w-[52%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--agentos-neon-cyan-soft),transparent_68%)] blur-2xl"
          />

          <div
            role="group"
            aria-label={copy.label}
            className="relative mx-auto aspect-square w-full"
          >
            {/* Орбита кольца: узлы стоят ровно на ней (диаметр = 2 × RING_RADIUS). */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[84%] w-[84%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-agentos-line opacity-50"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[58%] w-[58%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-agentos-line opacity-30"
            />

            {/* Спицы. viewBox 0..100 совпадает с процентами позиционирования узлов,
                поэтому концы линий всегда под карточками, а не рядом с ними. */}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              {nodes.map(({ agent, x, y }, index) => {
                const highlighted = hoveredId === agent.id;
                return (
                  <g key={agent.id}>
                    <line
                      x1={CENTER}
                      y1={CENTER}
                      x2={x}
                      y2={y}
                      strokeLinecap="round"
                      className={highlighted ? 'stroke-agentos-neon-cyan' : 'stroke-agentos-line'}
                      strokeWidth={highlighted ? 0.42 : 0.22}
                      opacity={highlighted ? 1 : 0.9}
                    />
                    <motion.line
                      x1={CENTER}
                      y1={CENTER}
                      x2={x}
                      y2={y}
                      strokeLinecap="round"
                      strokeDasharray="1.1 3.3"
                      className={
                        highlighted ? 'stroke-agentos-neon-cyan' : 'stroke-agentos-neon-violet'
                      }
                      strokeWidth={highlighted ? 0.5 : 0.3}
                      opacity={highlighted ? 0.95 : 0.4}
                      initial={{ strokeDashoffset: 0 }}
                      animate={reduceMotion ? undefined : { strokeDashoffset: -4.4 }}
                      transition={
                        reduceMotion
                          ? undefined
                          : {
                              duration: highlighted ? 1.5 : 2.6,
                              delay: reduceMotion ? 0 : index * 0.04,
                              repeat: Infinity,
                              ease: 'linear',
                            }
                      }
                    />
                  </g>
                );
              })}
            </svg>

            {/* Центр: оркестратор. Крупнее узлов, неоновая рамка и пульс. */}
            <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
              <motion.div {...enter(0.15)} className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-[240px] w-[240px] -translate-x-1/2 -translate-y-1/2"
                >
                  <motion.span
                    className="block h-full w-full rounded-full bg-[radial-gradient(circle,var(--agentos-neon-cyan-soft),transparent_62%)]"
                    animate={
                      reduceMotion ? undefined : { opacity: [0.5, 1, 0.5], scale: [0.94, 1.04, 0.94] }
                    }
                    transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                </span>

                <button
                  type="button"
                  onClick={() => {
                    if (orchestrator) onRun(orchestrator);
                  }}
                  disabled={!orchestrator || busy}
                  aria-busy={
                    orchestrator !== null &&
                    (runningId === orchestrator.id || orchestrator.status === 'running')
                  }
                  aria-label={orchestrator ? copy.runNode(orchestrator.name) : copy.orchestratorFallback}
                  className="relative flex w-[196px] flex-col gap-2.5 rounded-agentos border border-agentos-neon-cyan-line bg-agentos-card p-3.5 text-left shadow-[0_0_44px_-10px_var(--agentos-neon-cyan)] transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-neon-cyan-line disabled:cursor-not-allowed disabled:opacity-80"
                >
                  <span className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-neon-cyan">
                      <Waypoints size={16} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[9px] uppercase tracking-[0.14em] text-agentos-neon-cyan">
                        {copy.orchestrator}
                      </span>
                      <span className="block truncate text-[13px] font-semibold tracking-[-0.2px] text-agentos-ink">
                        {orchestrator?.name ?? copy.orchestratorFallback}
                      </span>
                    </span>
                  </span>

                  <span className="flex items-center justify-between gap-2">
                    <StatusLabel
                      running={
                        orchestrator !== null &&
                        (runningId === orchestrator.id || orchestrator.status === 'running')
                      }
                      runningLabel={t.agents.running}
                      idleLabel={t.agents.idle}
                    />
                    <span className="text-[10px] tabular-nums text-agentos-faint">
                      {orchestrator ? t.agents.reports(orchestrator.valueCount) : ''}
                    </span>
                  </span>
                </button>
              </motion.div>
            </div>

            {/* Worker-агенты по кольцу. */}
            {nodes.map(({ agent, x, y }, index) => {
              const isRunning = runningId === agent.id;
              const isHovered = hoveredId === agent.id;
              return (
                <div
                  key={agent.id}
                  className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  <motion.button
                    type="button"
                    {...enter(0.3 + index * 0.035)}
                    onClick={() => onRun(agent)}
                    disabled={busy}
                    aria-busy={isRunning}
                    aria-label={copy.runNode(agent.name)}
                    title={copy.runNode(agent.name)}
                    onMouseEnter={() => setHoveredId(agent.id)}
                    onMouseLeave={() =>
                      setHoveredId((current) => (current === agent.id ? null : current))
                    }
                    onFocus={() => setHoveredId(agent.id)}
                    onBlur={() =>
                      setHoveredId((current) => (current === agent.id ? null : current))
                    }
                    className={`${widthClass} flex flex-col gap-1.5 rounded-agentos border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-neon-cyan-line disabled:cursor-not-allowed disabled:opacity-70 ${
                      isHovered
                        ? 'border-agentos-neon-cyan-line bg-agentos-soft'
                        : 'border-agentos-line bg-agentos-card hover:border-agentos-neon-cyan-line hover:bg-agentos-soft'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        role="img"
                        aria-label={t.agents.priorityNames[agent.priority]}
                        title={t.agents.priorityNames[agent.priority]}
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOT[agent.priority]}`}
                      />
                      <span className="truncate text-[11px] font-medium text-agentos-ink">
                        {agent.name}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-1">
                      <StatusLabel
                        running={isRunning || agent.status === 'running'}
                        runningLabel={t.agents.running}
                        idleLabel={t.agents.idle}
                      />
                      {isRunning ? (
                        <Loader2 size={11} className="animate-spin text-agentos-ink" aria-hidden="true" />
                      ) : (
                        <Play size={9} strokeWidth={2.2} className="text-agentos-faint" aria-hidden="true" />
                      )}
                    </span>
                  </motion.button>
                </div>
              );
            })}

            {agents.length === 0 && (
              <p className="pointer-events-none absolute left-1/2 top-[64%] z-10 w-[260px] -translate-x-1/2 text-center text-[11px] leading-[1.5] text-agentos-subtle">
                {copy.emptyRing}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-agentos-line px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-3">
          {PRIORITY_ORDER.map((priority) => (
            <span
              key={priority}
              className="inline-flex items-center gap-1.5 text-[10.5px] text-agentos-muted"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[priority]}`}
                aria-hidden="true"
              />
              {t.agents.priorityNames[priority]}
            </span>
          ))}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-agentos-subtle">
          <Play size={10} strokeWidth={2.2} aria-hidden="true" />
          {copy.runHint}
        </span>
      </div>

      <p className="border-t border-agentos-line px-3 py-2 text-[10.5px] text-agentos-faint md:hidden sm:px-4">
        {copy.scrollHint}
      </p>
    </div>
  );
}

/** Статус «работает / свободен»: точка + подпись, одинаковая у центра и узлов. */
function StatusLabel({
  running,
  runningLabel,
  idleLabel,
}: {
  running: boolean;
  runningLabel: string;
  idleLabel: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-[0.1em] text-agentos-muted">
      <span
        className={`h-1 w-1 rounded-full ${running ? 'bg-agentos-up animate-pulse' : 'bg-agentos-faint'}`}
        aria-hidden="true"
      />
      {running ? runningLabel : idleLabel}
    </span>
  );
}
