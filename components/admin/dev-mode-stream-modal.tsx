'use client';

import { useMemo, useState } from 'react';
import { Check, Circle, Pause, Play, Square, Sparkles, X } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import type {
  DevConnection,
  DevLogEntry,
  DevSessionControlSnapshot,
  DevStatusSnapshot,
  DevStepSnapshot,
  DevSystemStatus,
} from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import DevModeSurface from './dev-mode-surface';
import { useAdminI18n } from './i18n';

/**
 * «Поток» — первая полноценная модалка Developer Mode.
 *
 * Два режима под одним переключателем:
 *   • «Шаги» — до 8 строк (план оркестратора: агент, действие, статус). Скролла
 *     нет по построению, потому что план ограничен восемью шагами;
 *   • «События» — сырой лог. Это единственное место, где прокрутка допустима, и
 *     она живёт внутри своего блока, а не на странице.
 *
 * Здесь же системные статусы (хранилище, платные клиенты, пульс) и пауза потока:
 * шапка старого листа переехала сюда, а сам лист удалён.
 */

const STEP_ICON = 'h-5 w-5 shrink-0';

export interface DevModeStreamModalProps {
  open: boolean;
  onClose: () => void;
  connection: DevConnection;
  status: DevStatusSnapshot | null;
  entries: DevLogEntry[];
  paused: boolean;
  system: DevSystemStatus | null;
  migrationsPending: number | null;
  /** Контроль исполнения с сервера (пауза/стоп). */
  control: DevSessionControlSnapshot | null;
  transportPending: boolean;
  transportError: string;
  /** Умный Play/Pause — тот же обработчик, что на капсуле. */
  onPlayPause: () => void;
  /** Стоп — только здесь: на капсуле его нет (утверждено). */
  onStop: () => void;
  onClearLog: () => void;
  /** Пустое состояние: открыть модалку «Запуск». */
  onOpenRun: () => void;
}

function StepStateIcon({ state }: { state: DevStepSnapshot['state'] }) {
  if (state === 'running') {
    return <ThinkingOrb state="working" size={20} label="Загрузка" />;
  }
  if (state === 'done') {
    return <Check size={15} strokeWidth={2} className={cn(STEP_ICON, 'text-agentos-upText')} aria-hidden="true" />;
  }
  if (state === 'failed') {
    return <X size={15} strokeWidth={2} className={cn(STEP_ICON, 'text-agentos-down')} aria-hidden="true" />;
  }
  return <Circle size={9} strokeWidth={2} className={cn(STEP_ICON, 'text-agentos-faint')} aria-hidden="true" />;
}

export default function DevModeStreamModal({
  open,
  onClose,
  connection,
  status,
  entries,
  paused,
  system,
  migrationsPending,
  control,
  transportPending,
  transportError,
  onPlayPause,
  onStop,
  onClearLog,
  onOpenRun,
}: DevModeStreamModalProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const [tab, setTab] = useState<'steps' | 'events'>('steps');

  const controlState = control?.state ?? 'IDLE';
  const transportBusy = transportPending || controlState === 'PAUSING';
  const canStop = controlState === 'RUNNING' || controlState === 'PAUSING' || controlState === 'PAUSED';
  const TransportIcon = controlState === 'RUNNING' ? Pause : Play;
  const transportLabel = transportBusy
    ? copy.transport.pausing
    : controlState === 'RUNNING'
      ? copy.transport.pause
      : copy.transport.play;

  const steps = useMemo(() => (status?.steps ?? []).slice(0, 8), [status]);
  const totalSteps = status?.totalSteps ?? steps.length;
  const currentStep = Math.min(status?.currentStep ?? 0, totalSteps);
  const isDemo = status?.source === 'demo';

  const dbState: 'synced' | 'outdated' | 'file' | 'unknown' =
    system === null || migrationsPending === null
      ? 'unknown'
      : migrationsPending > 0
        ? 'outdated'
        : system.storageMode === 'file'
          ? 'file'
          : 'synced';
  const dbLabel =
    dbState === 'synced'
      ? copy.status.synced
      : dbState === 'outdated'
        ? copy.status.outdated
        : dbState === 'file'
          ? copy.status.unsynced
          : copy.status.unknown;
  const dbDot =
    dbState === 'synced' ? 'bg-agentos-up' : dbState === 'outdated' ? 'bg-agentos-down' : 'bg-agentos-warn';

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={copy.surface.stream.title}
      description={copy.surface.stream.description}
      size="wide"
      actions={
        <>
          {isDemo && (
            <span className="rounded-full border border-agentos-line bg-agentos-soft px-1.5 py-px text-[10px] text-agentos-subtle">
              {copy.demoBadge}
            </span>
          )}
          {canStop && (
            <span className="hidden whitespace-nowrap text-[10px] text-agentos-subtle sm:inline">
              {copy.transport.stopNote}
            </span>
          )}
          <button
            type="button"
            onClick={onPlayPause}
            disabled={transportBusy}
            aria-label={transportLabel}
            aria-busy={transportBusy}
            title={transportError || transportLabel}
            className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
          >
            {transportBusy ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <TransportIcon
                size={13}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={transportPending || !canStop}
            aria-label={copy.transport.stop}
            title={copy.transport.stop}
            className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:border-agentos-down/40 hover:text-agentos-down focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-40"
          >
            <Square size={11} strokeWidth={2} aria-hidden="true" />
          </button>
        </>
      }
    >
      {/* Статусы: связь, прогресс, агенты, БД, платные, пульс. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-agentos-line px-4 py-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-agentos-muted">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              transportBusy
                ? 'bg-agentos-warn'
                : paused
                  ? 'bg-agentos-faint'
                  : connection === 'live'
                    ? 'bg-agentos-up'
                    : 'bg-agentos-warn',
            )}
            aria-hidden="true"
          />
          {transportBusy
            ? copy.transport.pausing
            : paused
              ? copy.paused
              : copy.header.connection[connection]}
        </span>
        {totalSteps > 0 && (
          <span className="tabular-nums text-agentos-muted">
            {copy.header.step(currentStep, totalSteps)}
          </span>
        )}
        {status && status.agentNames.length > 0 && (
          <span className="text-agentos-muted">{copy.header.agents(status.agentNames.length)}</span>
        )}
        {system && (
          <span
            className={cn(
              'inline-flex items-center gap-1',
              dbState === 'synced'
                ? 'text-agentos-upText'
                : dbState === 'outdated'
                  ? 'text-agentos-down'
                  : 'text-agentos-warn',
            )}
            title={`${copy.status.db}: ${dbLabel}`}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', dbDot)} aria-hidden="true" />
            {system.storageMode === 'supabase' ? copy.status.dbSupabase : copy.status.dbFile}
            <span className="text-agentos-subtle">· {dbLabel}</span>
          </span>
        )}
        {system && (
          <span className="tabular-nums text-agentos-muted">
            {copy.status.paid(system.paidClients, system.paidTarget)}
          </span>
        )}
        {system && (
          <span className="tabular-nums text-agentos-muted">{copy.status.health(system.health)}</span>
        )}
      </div>

      {transportError && (
        <p role="status" aria-live="polite" className="border-b border-agentos-line px-4 py-1.5 text-[11px] text-agentos-down">
          {transportError}
        </p>
      )}

      {/* Переключатель «Шаги / События». */}
      <div className="flex shrink-0 items-center gap-1 px-4 py-2">
        {(['steps', 'events'] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={cn(
              'inline-flex h-7 items-center whitespace-nowrap rounded-control border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
              tab === id
                ? 'border-agentos-ink bg-agentos-soft text-agentos-ink'
                : 'border-agentos-line text-agentos-muted hover:text-agentos-ink',
            )}
          >
            {id === 'steps' ? copy.tabs.steps : copy.tabs.events}
          </button>
        ))}
        {tab === 'events' && entries.length > 0 && (
          <button
            type="button"
            onClick={onClearLog}
            className="ml-auto inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.stream.clear}
          </button>
        )}
      </div>

      {tab === 'steps' ? (
        <div className="min-h-0 flex-1 px-4 pb-4">
          {steps.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-6">
              <p className="text-[12.5px] text-agentos-muted">{copy.stepsEmpty}</p>
              <button
                type="button"
                onClick={onOpenRun}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[11.5px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                {copy.run.heading}
              </button>
            </div>
          ) : (
            <ol className="space-y-1.5">
              {steps.map((step, index) => (
                <li
                  key={`${index}-${step.agent}`}
                  className="flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-bg px-2.5 py-2"
                >
                  <StepStateIcon state={step.state} />
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-agentos-ink">{step.agent}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-[1.45] text-agentos-muted">{step.task}</p>
                  </div>
                  <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-agentos-faint">
                    {index + 1}/{totalSteps}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {entries.length === 0 ? (
            <p className="py-6 text-[12.5px] text-agentos-muted">{copy.eventsEmpty}</p>
          ) : (
            <ol className="space-y-1.5">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-x-2 text-[11.5px] leading-[1.5]"
                >
                  <time className="tabular-nums text-agentos-faint" dateTime={entry.at}>
                    {new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(entry.at))}
                  </time>
                  <span className="whitespace-nowrap font-medium text-agentos-ink">{entry.agent}</span>
                  <span className="min-w-0 text-agentos-muted">{entry.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {isDemo && (
        <p className="shrink-0 border-t border-agentos-line px-4 py-1.5 text-[10.5px] leading-[1.4] text-agentos-subtle">
          {copy.stream.demoNote}
        </p>
      )}
    </DevModeSurface>
  );
}
