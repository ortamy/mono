'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  Bot,
  Database,
  DollarSign,
  Monitor,
  Pause,
  Play,
  Power,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import type {
  DevConnection,
  DevSessionControlSnapshot,
  DevStepSnapshot,
  DevSystemStatus,
} from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import DevModeAgentsStatus from './dev-mode-agents-status';
import DevModeAppearance from './dev-mode-appearance';
import DevModeOffPanel from './dev-mode-off-panel';
import { pillTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — компактный пульт исполнения.
 *
 * Раскладка (слева направо):
 *   1. `Activity` + точка связи — открыть «Поток»;
 *   2. метрики `Bot` + статус агентов · `$` · `Database` + точка — только
 *      отображение, не кнопки;
 *   3. `ShieldCheck` + бейдж — решения HITL (красный при critical);
 *   4. `Sparkles` — «Запуск» (цель, план);
 *   5. `Monitor` — «Живое превью»;
 *   6. `⏸/▶` — умный Play: пауза идущего исполнения, resume паузы, а если
 *      запуска нет — открывает «Запуск»/«Решения» (см. провайдер);
 *   7. `⏻` — отключить режим, с подтверждением;
 *   8. `Aa` — тема и язык.
 *
 * Пока сервер не подтвердил паузу/продолжение, кнопка показывает спиннер и не
 * притворяется, что действие применилось. В `PAUSING` — спиннер: текущий шаг
 * дорабатывает (вызов модели не прерывается).
 */

const DOT_TONE: Record<DevConnection, string> = {
  idle: 'bg-agentos-island-muted',
  connecting: 'bg-agentos-warn',
  live: 'bg-agentos-up',
  polling: 'bg-agentos-warn',
  offline: 'bg-agentos-down',
};

function formatMoney(value: number): string {
  return `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`;
}

const ICON_BUTTON =
  'flex h-full items-center px-1 text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  agentsRunning: number;
  system: DevSystemStatus | null;
  migrationsPending: number | null;
  pendingCount: number;
  hasCritical: boolean;
  /** SSE на паузе (не открыт до Play). */
  paused: boolean;
  modalOpen: boolean;
  /** Контроль исполнения с сервера. */
  control: DevSessionControlSnapshot | null;
  transportPending: boolean;
  transportError: string;
  steps: DevStepSnapshot[];
  onPlayPause: () => void;
  onPower: () => void;
  onOpenStream: () => void;
  onOpenDecisions: () => void;
  onOpenPreview: () => void;
  onCompose: () => void;
}

export default function DevModePill({
  visible,
  connection,
  agentsRunning,
  system,
  migrationsPending,
  pendingCount,
  hasCritical,
  paused,
  modalOpen,
  control,
  transportPending,
  transportError,
  steps,
  onPlayPause,
  onPower,
  onOpenStream,
  onOpenDecisions,
  onOpenPreview,
  onCompose,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const appearanceRef = useRef<HTMLButtonElement | null>(null);
  const powerRef = useRef<HTMLButtonElement | null>(null);

  const streamTone = paused ? 'bg-agentos-islandMuted' : DOT_TONE[connection];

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
        ? copy.status.migrationsPending(migrationsPending ?? 0)
        : dbState === 'file'
          ? copy.status.unsynced
          : copy.status.unknown;
  const dbDotTone =
    dbState === 'synced'
      ? 'bg-agentos-up'
      : dbState === 'outdated'
        ? 'bg-agentos-down'
        : 'bg-agentos-warn';

  const controlState = control?.state ?? 'IDLE';
  const transportBusy = transportPending || controlState === 'PAUSING';
  const transportIcon = controlState === 'RUNNING' ? Pause : Play;
  const transportLabel = transportBusy
    ? copy.transport.pausing
    : controlState === 'RUNNING'
      ? copy.transport.pause
      : controlState === 'PAUSED'
        ? copy.transport.play
        : copy.transport.play;
  const TransportIcon = transportIcon;

  const metricsSummary = [
    copy.title,
    copy.header.agents(agentsRunning),
    system === null ? null : copy.island.mrr(formatMoney(system.mrr)),
    `${copy.status.db}: ${dbLabel}`,
    pendingCount > 0 ? copy.pendingCount(pendingCount) : null,
  ]
    .filter(Boolean)
    .join('. ');

  // Открыли модалку — микро-панели больше не нужны.
  useEffect(() => {
    if (modalOpen) {
      setAppearanceOpen(false);
      setPowerOpen(false);
    }
  }, [modalOpen]);

  function closeAppearance() {
    setAppearanceOpen(false);
    appearanceRef.current?.focus();
  }

  function closePower() {
    setPowerOpen(false);
    powerRef.current?.focus();
  }

  return (
    <>
      <AnimatePresence>
        {visible && (
          <motion.div
            key="dev-mode-island"
            layout
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
            transition={pillTransition(reduceMotion)}
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
            className="fixed inset-x-0 z-40 mx-auto flex h-9 w-fit items-center rounded-full border border-agentos-islandLine bg-agentos-island text-agentos-islandInk shadow-[0_10px_30px_rgba(10,10,10,0.28)]"
          >
            {/* Поток шагов: точка связи живёт внутри иконки. */}
            <button
              type="button"
              onClick={onOpenStream}
              aria-label={copy.streamLabel}
              aria-haspopup="dialog"
              className={cn(ICON_BUTTON, 'rounded-l-full pl-3')}
            >
              <span className="relative inline-flex">
                <Activity size={14} strokeWidth={1.8} aria-hidden="true" />
                <span
                  className={cn(
                    'absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-agentos-island',
                    streamTone,
                    !paused && connection === 'live' && 'motion-safe:animate-pulse',
                  )}
                  aria-hidden="true"
                />
              </span>
            </button>

            {/* Тело: метрики и статус агентов. Только отображение. */}
            <span role="group" aria-label={metricsSummary} className="flex h-full items-center gap-1.5 whitespace-nowrap px-1">
              <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                <Bot size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
                <DevModeAgentsStatus steps={steps} agentsRunning={agentsRunning} />
              </span>

              {system !== null && (
                <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                  <DollarSign size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
                  <AnimatePresence initial={false} mode="popLayout">
                    <motion.span
                      key={system.mrr}
                      initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                      transition={pillTransition(reduceMotion)}
                      className="max-[380px]:hidden"
                    >
                      {formatMoney(system.mrr).slice(1)}
                    </motion.span>
                  </AnimatePresence>
                </span>
              )}

              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <Database size={13} strokeWidth={1.8} className="text-agentos-islandMuted" />
                <span className={cn('h-1.5 w-1.5 rounded-full', dbDotTone)} />
              </span>
            </span>

            {/* Решения HITL: счётчик — бейджем на иконке. */}
            <button
              type="button"
              onClick={onOpenDecisions}
              aria-label={copy.decisions}
              aria-haspopup="dialog"
              className={cn(ICON_BUTTON, 'border-l border-agentos-islandLine')}
            >
              <span className="relative inline-flex">
                <ShieldCheck size={14} strokeWidth={1.8} aria-hidden="true" />
                {pendingCount > 0 && (
                  <span
                    className={cn(
                      'absolute -top-1.5 -right-2 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[9px] font-semibold leading-none tabular-nums',
                      hasCritical ? 'bg-agentos-down text-agentos-island' : 'bg-agentos-islandInk text-agentos-island',
                    )}
                    aria-hidden="true"
                  >
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </span>
            </button>

            {/* Запуск Meta-Orchestrator. */}
            <button type="button" onClick={onCompose} aria-label={copy.run.heading} title={copy.run.heading} className={ICON_BUTTON}>
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>

            {/* Живое превью. */}
            <button
              type="button"
              onClick={onOpenPreview}
              aria-label={copy.surface.preview.title}
              title={copy.surface.preview.title}
              className={ICON_BUTTON}
            >
              <Monitor size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>

            {/* Транспорт: пауза/продолжение реального исполнения. */}
            <button
              type="button"
              onClick={onPlayPause}
              disabled={transportBusy}
              aria-label={transportLabel}
              title={transportError || transportLabel}
              aria-busy={transportBusy}
              className={cn(ICON_BUTTON, 'border-l border-agentos-islandLine')}
            >
              {transportBusy ? (
                <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
              ) : (
                <TransportIcon
                  size={14}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
            </button>

            {/* Отключение режима — с подтверждением. */}
            <button
              ref={powerRef}
              type="button"
              onClick={() => setPowerOpen((value) => !value)}
              aria-label={copy.transport.power}
              aria-expanded={powerOpen}
              title={copy.transport.power}
              className={ICON_BUTTON}
            >
              <Power size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>

            {/* Оформление: тема и язык в одной микро-панели. */}
            <button
              ref={appearanceRef}
              type="button"
              onClick={() => setAppearanceOpen((value) => !value)}
              aria-label={copy.appearance}
              aria-expanded={appearanceOpen}
              title={copy.appearance}
              className={cn(ICON_BUTTON, 'rounded-r-full pr-2.5 text-[11px] font-semibold')}
            >
              Aa
            </button>

            {/* Ошибка транспорта — не «тихий» успех, а сообщение для скринридера. */}
            {transportError && (
              <span role="status" aria-live="polite" className="sr-only">
                {transportError}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {visible && appearanceOpen && <DevModeAppearance onClose={closeAppearance} />}
      {visible && powerOpen && (
        <DevModeOffPanel
          onConfirm={() => {
            setPowerOpen(false);
            onPower();
          }}
          onCancel={closePower}
        />
      )}
    </>
  );
}
