'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Activity, Bot, Database, DollarSign, Monitor, ShieldCheck, Sparkles } from 'lucide-react';

import type { DevConnection, DevSystemStatus } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { pillTransition } from './dev-mode-motion';
import DevModeAppearance from './dev-mode-appearance';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — компактный пульт из шести целей.
 *
 * Раскладка (слева направо):
 *   1. `Activity` + точка связи — поток шагов (флайаут, этап P1);
 *   2. группа метрик `Bot` · `$` · `Database` — это и есть «тело» капсулы:
 *      тап раскрывает лист, поэтому отдельная иконка разворота не нужна;
 *   3. `ShieldCheck` + бейдж — решения HITL (красный бейдж при critical);
 *   4. `Sparkles` — запуск Meta-Orchestrator (раскрывает лист и фокусирует цель);
 *   5. `Aa` — микро-панель оформления: тема и язык.
 *
 * Пауза потока переехала в шапку листа (и останется в шапке флайаута на P1):
 * это действие относится к потоку, а не к капсуле. Тема и язык больше не
 * занимают по кнопке — они в `Aa`.
 *
 * Ширина: ≈200–220 px на 6 целей, поэтому на 320–375 px нет переполнения.
 * Живость — только микроанимации чисел; ширина статична, капсула не дёргается.
 */

const DOT_TONE: Record<DevConnection, string> = {
  idle: 'bg-agentos-island-muted',
  connecting: 'bg-agentos-warn',
  live: 'bg-agentos-up',
  polling: 'bg-agentos-warn',
  offline: 'bg-agentos-down',
};

/** Компактная сумма: без копеек, с разделителями. */
function formatMoney(value: number): string {
  return `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`;
}

const ICON_BUTTON =
  'flex h-full items-center px-1.5 text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  agentsRunning: number;
  system: DevSystemStatus | null;
  migrationsPending: number | null;
  pendingCount: number;
  /** Среди ожидающих решений есть критичное — бейдж красный. */
  hasCritical: boolean;
  /** Поток на паузе: точка гаснет (сам тумблер — в модалке «Поток»). */
  paused: boolean;
  /** Открыта одна из модалок: капсула уходит под оверлей и не мигает. */
  modalOpen: boolean;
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
  onOpenStream,
  onOpenDecisions,
  onOpenPreview,
  onCompose,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const appearanceRef = useRef<HTMLButtonElement | null>(null);

  const streamTone = paused ? 'bg-agentos-islandMuted' : DOT_TONE[connection];

  /** Состояние схемы: зелёная — синхронизировано, красная — миграции, янтарная — файл/неизвестно. */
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

  // Метрики — только отображение: лист удалён, кликать по ним некуда.
  const metricsSummary = [
    copy.title,
    copy.header.agents(agentsRunning),
    system === null ? null : copy.island.mrr(formatMoney(system.mrr)),
    `${copy.status.db}: ${dbLabel}`,
    pendingCount > 0 ? copy.pendingCount(pendingCount) : null,
  ]
    .filter(Boolean)
    .join('. ');

  // Открыли модалку — микро-панель оформления больше не нужна.
  useEffect(() => {
    if (modalOpen) setAppearanceOpen(false);
  }, [modalOpen]);

  function closeAppearance() {
    setAppearanceOpen(false);
    appearanceRef.current?.focus();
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
            // Безопасная зона iPhone: home-indicator иначе перекрывает капсулу.
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
            className="fixed inset-x-0 z-40 mx-auto flex h-9 w-fit items-center rounded-full border border-agentos-islandLine bg-agentos-island text-agentos-islandInk shadow-[0_10px_30px_rgba(10,10,10,0.28)]"
          >
            {/* Поток шагов: точка связи живёт внутри иконки. */}
            <button
              type="button"
              onClick={onOpenStream}
              aria-label={copy.streamLabel}
              aria-expanded={false}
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

            {/*
              «Тело» капсулы — только метрики, без обработчика: кликать по ним
              некуда (лист удалён), они отвечают на вопрос «что происходит».
            */}
            <span
              role="group"
              aria-label={metricsSummary}
              className="flex h-full items-center gap-2 whitespace-nowrap px-1.5"
            >
              <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                <Bot size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={agentsRunning}
                    initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                    transition={pillTransition(reduceMotion)}
                  >
                    {agentsRunning}
                  </motion.span>
                </AnimatePresence>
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

            {/* Живое превью — отдельная модалка. */}
            <button
              type="button"
              onClick={onOpenPreview}
              aria-label={copy.surface.preview.title}
              title={copy.surface.preview.title}
              className={ICON_BUTTON}
            >
              <Monitor size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>

            {/* Запуск Meta-Orchestrator. */}
            <button
              type="button"
              onClick={onCompose}
              aria-label={copy.run.heading}
              title={copy.run.heading}
              className={ICON_BUTTON}
            >
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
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
          </motion.div>
        )}
      </AnimatePresence>

      {visible && appearanceOpen && <DevModeAppearance onClose={closeAppearance} />}
    </>
  );
}
