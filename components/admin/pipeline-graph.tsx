'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Bot, Globe, Inbox, Info, Send } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { humanizeDuration } from '@/lib/agents/pipeline-format';
import type {
  PipelineSnapshot,
  PipelineStage,
  PipelineStageId,
} from '@/lib/agents/pipeline';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Граф из четырёх стадий Hunter: проспект → обогащение → черновик → очередь.
 *
 * Сделан вручную, без библиотеки графов: узлов ровно четыре и они всегда
 * линейны, а `@xyflow/react` принёс бы свой CSS и чужой вид в панель на токенах
 * `agentos.*`. Тот же приём, что в `agents-network.tsx`: SVG-связи и карточки на
 * семантических токенах, поэтому граф читается в светлой и тёмной теме.
 *
 * Раскладка — CSS-grid из семи колонок (карточка, связь, карточка, …), а не
 * абсолютные координаты: узлы одинаковой ширины, поэтому координаты не нужно
 * измерять в DOM, и граф не разъезжается при смене размера окна. На узком
 * экране сетка становится одноколоночной, а связи поворачиваются на 90°.
 *
 * Компонент только рисует: данные, выбранная стадия и обработчик живут в
 * `pipeline-panel.tsx`. Так граф можно проверить скриншотом без загрузки.
 */

const STAGE_ICON: Record<PipelineStageId, LucideIcon> = {
  prospect: Inbox,
  enrich: Globe,
  draft: Bot,
  queue: Send,
};

/** Одна связь между соседними узлами; на мобильном повёрнута вниз. */
const CONNECTOR_CLASS = 'h-6 w-11 rotate-90 md:rotate-0';

export interface PipelineGraphProps {
  snapshot: PipelineSnapshot;
  selected: PipelineStageId;
  onSelect: (stage: PipelineStageId) => void;
}

export default function PipelineGraph({ snapshot, selected, onSelect }: PipelineGraphProps) {
  const { t } = useAdminI18n();
  const copy = t.pipeline;
  const reduceMotion = useReducedMotion();

  const stages = snapshot.stages;
  const selectedHint = copy.stages[selected]?.hint ?? copy.inspectorHint;

  /** «2,4 с» или «—»: единица приходит из словаря, число — из меток времени. */
  function durationText(ms: number): string {
    const duration = humanizeDuration(ms);
    return `${duration.value} ${copy.units[duration.unit]}`;
  }

  return (
    <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2 sm:px-4">
        <p
          aria-live="polite"
          className="min-w-0 flex-1 text-[11px] leading-[1.5] text-agentos-muted"
        >
          {selectedHint}
        </p>
        <span className="shrink-0 font-mono text-[10px] tabular-nums text-agentos-faint">
          {copy.countLabel}: {snapshot.totalProspects}
        </span>
      </div>

      <div className="p-3 sm:p-4">
        <div className="grid grid-cols-1 items-stretch gap-0 md:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)_44px_minmax(0,1fr)_44px_minmax(0,1fr)]">
          {stages.map((stage, index) => (
            <div key={stage.id} className="contents">
              <StageCard
                stage={stage}
                index={index}
                selected={selected === stage.id}
                onSelect={onSelect}
                durationText={durationText}
                labels={{
                  count: copy.countLabel,
                  waiting: copy.waitingLabel,
                  median: copy.medianLabel,
                  noData: copy.noData,
                  samples: copy.samplesLabel,
                  label: copy.stages[stage.id].label,
                  medianReason: copy.medianMissing,
                }}
              />
              {index < stages.length - 1 && (
                <div aria-hidden="true" className="flex items-center justify-center py-1 md:py-0">
                  <svg viewBox="0 0 44 24" fill="none" className={CONNECTOR_CLASS}>
                    <path
                      d="M2 12H33"
                      className="stroke-agentos-line"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d="M33 7.5L41 12L33 16.5"
                      className="stroke-agentos-muted"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <motion.path
                      d="M2 12H33"
                      className="stroke-agentos-neon-violet"
                      strokeWidth={2}
                      strokeDasharray="5 11"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      initial={{ strokeDashoffset: 0 }}
                      animate={reduceMotion ? undefined : { strokeDashoffset: -32 }}
                      transition={
                        reduceMotion
                          ? undefined
                          : { duration: 2.2, delay: index * 0.15, repeat: Infinity, ease: 'linear' }
                      }
                    />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Телеметрия: три метрики, которых в базе нет. Прочерк — не «ноль». */}
      <div className="border-t border-agentos-line">
        <p className="px-3 pt-2.5 text-[10px] uppercase tracking-[0.14em] text-agentos-subtle sm:px-4">
          {copy.telemetryTitle}
        </p>
        <dl className="mt-2 grid grid-cols-1 gap-px border-y border-agentos-line bg-agentos-line sm:grid-cols-3">
          <TelemetryCell label={copy.tokensLabel} value={snapshot.telemetry.tokens} kind="tokens" />
          <TelemetryCell label={copy.costLabel} value={snapshot.telemetry.costUsd} kind="cost" />
          <TelemetryCell
            label={copy.durationLabel}
            value={snapshot.telemetry.durationMs}
            kind="duration"
            durationText={durationText}
          />
        </dl>
        <p className="flex items-start gap-1.5 px-3 py-2 text-[10.5px] leading-[1.5] text-agentos-subtle sm:px-4">
          <Info size={11} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{copy.telemetryMissing}</span>
        </p>
      </div>
    </div>
  );
}

/** Карточка стадии. Кнопка, потому что клик меняет разбор под графом. */
function StageCard({
  stage,
  index,
  selected,
  onSelect,
  durationText,
  labels,
}: {
  stage: PipelineStage;
  index: number;
  selected: boolean;
  onSelect: (stage: PipelineStageId) => void;
  durationText: (ms: number) => string;
  labels: {
    count: string;
    waiting: string;
    median: string;
    noData: string;
    samples: (count: number) => string;
    label: string;
    medianReason: string;
  };
}) {
  const Icon = STAGE_ICON[stage.id];
  const medianTitle =
    stage.medianMs === null ? labels.medianReason : labels.samples(stage.samples);

  return (
    <button
      type="button"
      onClick={() => onSelect(stage.id)}
      aria-pressed={selected}
      className={cn(
        'flex h-full flex-col gap-2 rounded-agentos border bg-agentos-card p-3 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
        selected
          ? 'border-agentos-ink shadow-agentos'
          : 'border-agentos-line hover:border-agentos-ink hover:bg-agentos-soft',
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted">
            <Icon size={13} strokeWidth={1.7} aria-hidden="true" />
          </span>
          <span className="truncate text-[10px] uppercase tracking-[0.14em] text-agentos-subtle">
            {labels.label}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] tabular-nums text-agentos-faint">
          {String(index + 1).padStart(2, '0')}
        </span>
      </span>

      <span className="flex items-baseline gap-1.5">
        <span className="font-mono text-[26px] font-semibold leading-none tabular-nums tracking-[-1px] text-agentos-ink">
          {stage.count}
        </span>
        <span className="text-[9.5px] uppercase tracking-[0.1em] text-agentos-subtle">
          {labels.count}
        </span>
      </span>

      <span className="grid grid-cols-2 gap-x-2 gap-y-1">
        <NodeStat
          label={labels.waiting}
          value={stage.waiting === null ? labels.noData : String(stage.waiting)}
          dim={stage.waiting === null || stage.waiting === 0}
        />
        <NodeStat
          label={labels.median}
          value={stage.medianMs === null ? labels.noData : durationText(stage.medianMs)}
          dim={stage.medianMs === null}
          title={medianTitle}
        />
      </span>

      <span className="mt-auto block truncate font-mono text-[9.5px] tabular-nums text-agentos-faint">
        {stage.samples > 0 ? labels.samples(stage.samples) : ''}
      </span>
    </button>
  );
}

/** Метрика узла: подпись сверху, значение снизу — плоско, без «карточек в карточке». */
function NodeStat({
  label,
  value,
  dim,
  title,
}: {
  label: string;
  value: string;
  dim?: boolean;
  title?: string;
}) {
  return (
    <span className="min-w-0" title={title}>
      <span className="block truncate text-[8.5px] uppercase tracking-[0.08em] text-agentos-subtle">
        {label}
      </span>
      <span
        className={cn(
          'block truncate font-mono text-[11px] tabular-nums',
          dim ? 'text-agentos-faint' : 'text-agentos-ink',
        )}
      >
        {value}
      </span>
    </span>
  );
}

/** Ячейка телеметрии. `null` — данных нет, и это видно по прочерку и цвету. */
function TelemetryCell({
  label,
  value,
  kind,
  durationText,
}: {
  label: string;
  value: number | null;
  kind: 'tokens' | 'cost' | 'duration';
  durationText?: (ms: number) => string;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipeline;

  const text =
    value === null
      ? copy.noData
      : kind === 'tokens'
        ? String(value)
        : kind === 'cost'
          ? `$${value}`
          : durationText
            ? durationText(value)
            : String(value);

  return (
    <div className="bg-agentos-card px-3 py-2 sm:px-4">
      <dt className="text-[9.5px] uppercase tracking-[0.1em] text-agentos-subtle">{label}</dt>
      <dd
        title={value === null ? copy.telemetryMissing : undefined}
        className={cn(
          'mt-0.5 font-mono text-[13px] tabular-nums',
          value === null ? 'text-agentos-faint' : 'text-agentos-ink',
        )}
      >
        {text}
      </dd>
    </div>
  );
}

// Порядок узлов задаёт сервер (`stages` в снимке); компонент его не сортирует.
