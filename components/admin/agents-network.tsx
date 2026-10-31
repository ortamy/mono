'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Bot, Loader2, Play, Waypoints } from 'lucide-react';

import type { AgentPriority, AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Agent Network» — второй режим вкладки «Агенты»: граф связей вместо сетки
 * карточек.
 *
 * В центре — оркестратор (`agentType === 'orchestrator'`, в сиде meta-agent),
 * по кольцу — worker-агенты. Связи рисуются SVG-спицами: они выходят из-под
 * центральной карточки и уходят под карточки узлов, поэтому «прилипают» к
 * обоим концам без ручных отступов. Поверх линий идёт пунктир с анимацией
 * `stroke-dashoffset` — он читается как поток данных от оркестратора к агенту.
 *
 * Поле следует теме админки: никакого `data-theme="dark"` и фонового HEX.
 * Фон, линии, карточки и текст берутся из `agentos.*`-токенов, поэтому граф
 * одинаково читается в светлой и тёмной теме. Неоновое гало центрального узла
 * переключает один токен `--agentos-glow`: в светлой теме это сдержанная
 * тень, в тёмной — неон (см. `components/ui/tokens.css`).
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

/** Ширина карточки узла: под четыре метрики и имя с иконкой. */
const CARD_WIDTH_PX = 160;
/**
 * Оценка высоты карточки для расчёта кольца. Реальная высота зависит от шрифта,
 * поэтому берём с запасом: лучше чуть больше воздуха, чем наложение карточек.
 */
const CARD_HEIGHT_PX = 112;
const STAGE_MIN_PX = 744;
const STAGE_PAD_PX = 12;

/**
 * Размер поля, при котором карточки на кольце не пересекаются.
 *
 * Соседние узлы отстоят на шаг `2π / n`. Горизонтальный и вертикальный зазоры
 * между их центрами зависят от угла; карточки w×h не пересекаются, если хотя
 * бы один зазор не меньше соответствующей стороны. Худший угол — `atan(h / w)`,
 * где оба зазора минимальны, поэтому радиус считаем от него:
 * `R = w / (2 · sin(π / n) · cos(worst))`, а поле — `2 · (R + w / 2 + padding)`.
 * Для 16 узлов это ~1180 px вместо прежних 744: карточка выросла до 160 px,
 * и на прежнем кольце они бы наложились.
 */
function stageSizePx(total: number): number {
  if (total <= 1) return STAGE_MIN_PX;

  const step = (Math.PI * 2) / total;
  const worstAngle = Math.atan(CARD_HEIGHT_PX / CARD_WIDTH_PX);
  const radius = CARD_WIDTH_PX / (2 * Math.sin(step / 2) * Math.cos(worstAngle));
  const size = 2 * (radius + CARD_WIDTH_PX / 2 + STAGE_PAD_PX);

  return Math.max(STAGE_MIN_PX, Math.ceil(size));
}

/**
 * Радиус кольца в процентах от поля: карточка должна целиком влезать в поле,
 * поэтому от половины поля отнимаем её половину и отступ.
 */
function ringRadiusPct(sizePx: number): number {
  return ((sizePx / 2 - CARD_WIDTH_PX / 2 - STAGE_PAD_PX) / sizePx) * 100;
}

/**
 * Компактное время последнего запуска для карточки: `12m`, `5h`, `2d`, `3w`.
 * `null` — агент ещё ни разу не запускался (подпись берётся из словаря).
 */
function compactAgo(iso: string | null): string | null {
  if (!iso) return null;

  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return null;

  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return '0m';
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  return `${Math.floor(days / 7)}w`;
}

/** Доля успешных прогонов: «—», пока запусков не было (не делим на ноль). */
function successRate(agent: AgentSummary): string {
  if (agent.runsCount === 0) return '—';
  return `${Math.round((agent.successCount / agent.runsCount) * 100)}%`;
}

/** Цвет точки важности: critical — красный, routine — янтарный, on-demand — серый. */
const PRIORITY_DOT: Record<AgentPriority, string> = {
  critical: 'bg-agentos-down',
  routine: 'bg-agentos-warn',
  'on-demand': 'bg-agentos-faint',
};

const PRIORITY_ORDER: AgentPriority[] = ['critical', 'routine', 'on-demand'];

export default function AgentsNetwork({ agents, orchestrator, runningId, onRun }: GraphViewProps) {
  const { t, lang } = useAdminI18n();
  const copy = t.agents.network;
  const reduceMotion = useReducedMotion();
  /** Узел, на котором курсор/фокус: подсвечиваем спицу и описание под графом. */
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const busy = runningId !== null;

  const stageSize = stageSizePx(agents.length);
  const ringRadius = ringRadiusPct(stageSize);

  const hovered =
    agents.find((agent) => agent.id === hoveredId) ??
    (orchestrator?.id === hoveredId ? orchestrator : null);

  const nodes = agents.map((agent, index) => {
    const angle = (index / agents.length) * Math.PI * 2 - Math.PI / 2;
    return {
      agent,
      x: CENTER + Math.cos(angle) * ringRadius,
      y: CENTER + Math.sin(angle) * ringRadius,
    };
  });

  const enter = (delay: number) => ({
    initial: { opacity: 0, scale: 0.94 },
    animate: { opacity: 1, scale: 1 },
    transition: { duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : delay, ease: EASE },
  });

  const clearHover = (id: string) =>
    setHoveredId((current) => (current === id ? null : current));

  return (
    <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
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
        <div className="relative mx-auto shrink-0 p-3" style={{ width: `${stageSize}px` }}>
          {/* Точечная матрица: 1px точки токеном линии, поэтому работает в обеих
              темах и не задаёт собственный фон. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(circle,var(--agentos-line)_1px,transparent_1px)] [background-size:20px_20px]"
          />
          {/* Свечение центрального узла — только декор, токен меняется темой.
              Размер фиксированный: поле может вырасти под 16 карточек, а слой
              с blur на всю ширину стоил бы слишком дорого при отрисовке. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--agentos-neon-cyan-soft),transparent_68%)]"
          />

          <div role="group" aria-label={copy.label} className="relative mx-auto aspect-square w-full">
            {/* Орбиты кольца: узлы стоят ровно на внешней, внутренняя — декор. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-agentos-line opacity-50"
              style={{ width: `${ringRadius * 2}%`, height: `${ringRadius * 2}%` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-agentos-line opacity-30"
              style={{ width: `${ringRadius * 2 * 0.69}%`, height: `${ringRadius * 2 * 0.69}%` }}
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
                // Активен не только hover, но и текущий прогон: связь «работает».
                const highlighted = hoveredId === agent.id || runningId === agent.id;
                return (
                  <g key={agent.id}>
                    <line
                      x1={CENTER}
                      y1={CENTER}
                      x2={x}
                      y2={y}
                      strokeLinecap="round"
                      className={highlighted ? 'stroke-agentos-ink' : 'stroke-agentos-line'}
                      strokeWidth={highlighted ? 0.5 : 0.22}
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
                        highlighted ? 'stroke-agentos-ink' : 'stroke-agentos-neon-violet'
                      }
                      strokeWidth={highlighted ? 0.62 : 0.3}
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
                  onMouseEnter={() => orchestrator && setHoveredId(orchestrator.id)}
                  onMouseLeave={() => orchestrator && clearHover(orchestrator.id)}
                  onFocus={() => orchestrator && setHoveredId(orchestrator.id)}
                  onBlur={() => orchestrator && clearHover(orchestrator.id)}
                  disabled={!orchestrator || busy}
                  aria-busy={
                    orchestrator !== null &&
                    (runningId === orchestrator.id || orchestrator.status === 'running')
                  }
                  aria-label={orchestrator ? copy.runNode(orchestrator.name) : copy.orchestratorFallback}
                  className="relative flex w-[196px] flex-col gap-2.5 rounded-agentos border border-agentos-neon-cyan-line bg-agentos-card p-3.5 text-left shadow-agentos transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-80"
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
                    <span className="font-mono text-[10px] tabular-nums text-agentos-faint">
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
              const lastRun = compactAgo(agent.lastRunAt);
              const lastRunTitle = agent.lastRunAt
                ? `${t.agents.lastRunLabel}: ${new Date(agent.lastRunAt).toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')}`
                : t.agents.neverRun;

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
                    onMouseLeave={() => clearHover(agent.id)}
                    onFocus={() => setHoveredId(agent.id)}
                    onBlur={() => clearHover(agent.id)}
                    className={cn(
                      'flex w-[160px] flex-col gap-1.5 rounded-agentos border px-2.5 py-2 text-left transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-70',
                      isHovered
                        ? 'border-agentos-ink bg-agentos-soft'
                        : 'border-agentos-line bg-agentos-card hover:border-agentos-ink hover:bg-agentos-soft',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border border-agentos-line bg-agentos-bg text-agentos-muted">
                        <Bot size={11} strokeWidth={1.7} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-agentos-ink">
                        {agent.name}
                      </span>
                      <span
                        role="img"
                        aria-label={t.agents.priorityNames[agent.priority]}
                        title={t.agents.priorityNames[agent.priority]}
                        className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_DOT[agent.priority])}
                      />
                    </span>

                    <span className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[10px] leading-none tabular-nums">
                      <NodeStat label={t.agents.runs} value={String(agent.runsCount)} />
                      <NodeStat label={t.agents.value} value={String(agent.valueCount)} />
                      <NodeStat label={t.agents.success} value={successRate(agent)} />
                      <NodeStat
                        label={copy.lastRunShort}
                        value={lastRun ?? copy.never}
                        title={lastRunTitle}
                      />
                    </span>

                    <span className="flex items-center justify-between gap-2">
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

      {/* Описание наведённого узла: точный текст из базы, а не пересказ роли. */}
      <div className="border-t border-agentos-line px-3 py-2 sm:px-4">
        <p
          aria-live="polite"
          title={hovered?.description}
          className="line-clamp-2 min-h-[32px] text-[10.5px] leading-[1.5] text-agentos-muted"
        >
          {hovered ? (
            <>
              <span className="font-medium text-agentos-ink">{hovered.name}</span>
              <span className="mx-1 text-agentos-faint">—</span>
              {hovered.description}
            </>
          ) : (
            <span className="text-agentos-subtle">{copy.descriptionHint}</span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-agentos-line px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-3">
          {PRIORITY_ORDER.map((priority) => (
            <span
              key={priority}
              className="inline-flex items-center gap-1.5 text-[10.5px] text-agentos-muted"
            >
              <span
                className={cn('h-1.5 w-1.5 rounded-full', PRIORITY_DOT[priority])}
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

/** Метрика узла: подпись 8 px и значение 10 px mono — плоско, без «карточек в карточке». */
function NodeStat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <span className="min-w-0" title={title}>
      <span className="block truncate text-[9px] uppercase tracking-[0.08em] text-agentos-subtle">
        {label}
      </span>
      <span className="block truncate text-agentos-ink">{value}</span>
    </span>
  );
}

/** Статус «работает / свободен»: зелёная точка + подпись, одинаковая у центра и узлов. */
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
        className={cn('h-1 w-1 rounded-full bg-agentos-up', running && 'motion-safe:animate-pulse')}
        aria-hidden="true"
      />
      {running ? runningLabel : idleLabel}
    </span>
  );
}
