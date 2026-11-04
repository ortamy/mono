'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, ChevronUp, ChevronsUpDown, Database, Loader2, Pause, Play, ShieldCheck, Sparkles, X } from 'lucide-react';
import type {
  DevConnection,
  DevLogEntry,
  DevPreviewFocus,
  DevProposal,
  DevRunPlan,
  DevStatusSnapshot,
  DevStreamSource,
  DevSystemStatus,
} from '@/lib/admin/dev-mode';
import { pendingProposals } from '@/lib/admin/dev-mode';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { overlayTransition, sheetTransition } from './dev-mode-motion';
import DevModePreview from './dev-mode-preview';
import DevModeRun from './dev-mode-run';

/**
 * Developer Mode — полный нижний лист админки.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и портал; framer-motion —
 * только прозрачность и лёгкий подъём контента. Общей layout-проекции с
 * капсулой нет намеренно: лист перерисовывается на каждом событии потока
 * (~1.2 с), и `layout` заставлял framer заново измерять геометрию — отсюда были
 * «прыжки» и резкое расширение по бокам. Тайминг остался tween 220 мс с кривой
 * `[0.22, 1, 0.36, 1]` (модуль `dev-mode-motion.ts`): пружины и bounce
 * запрещены docs/ui/RULES.md §6, а `prefers-reduced-motion` обнуляет
 * длительность — лист появляется сразу.
 *
 * Тянуть лист можно только за ручку (`dragListener={false}` + `dragControls`):
 * иначе вертикальный скролл потока и диффа боролся бы с жестом закрытия.
 *
 * Свёрнутое состояние живёт в провайдере: этот компонент просто не рендерится,
 * когда лист свёрнут, и его `onMinimize` — тот же переход, что Escape и клик по
 * подложке. Поток при этом не рвётся: EventSource принадлежит провайдеру.
 */

export interface DevModeDrawerProps {
  open: boolean;
  onClose: () => void;
  /** Кнопка «свернуть» в шапке: визуально то же, что закрытие, но намерение явное. */
  onMinimize: () => void;
  /** SSE на паузе: новые события не приходят, поток можно возобновить из шапки. */
  paused: boolean;
  onTogglePause: () => void;
  /**
   * Lite-режим для узких экранов: без потока и превью, только запуск и HITL.
   * Включается автоматически ниже `lg`, чтобы телефон не рендерил второй сайт
   * и простыню лога.
   */
  lite: boolean;
  /** Пакет M: запуск оркестратора из шторки. */
  planning: boolean;
  plan: DevRunPlan | null;
  deciding: boolean;
  runError: string;
  composerToken: number;
  /** Поставить курсор в поле цели (кнопка «Промпт» в шапке). */
  onCompose: () => void;
  onRunGoal: (goal: string) => void;
  onDecideRun: (decision: 'approve' | 'reject') => void;
  connection: DevConnection;
  source: DevStreamSource;
  status: DevStatusSnapshot | null;
  /** Системные статусы: хранилище, платные клиенты, пульс продукта. */
  system: DevSystemStatus | null;
  /** Сколько миграций не применено; `null` — проверка недоступна. */
  migrationsPending: number | null;
  entries: DevLogEntry[];
  proposals: DevProposal[];
  pendingId: string | null;
  error: string;
  focus: DevPreviewFocus | null;
  /** Прокрутить лист к блоку после клика по иконке капсулы (поток/решения). */
  focusSection: { section: 'stream' | 'hitl'; at: number } | null;
  onClearLog: () => void;
  onSelectProposal: (proposal: DevProposal) => void;
  onDecide: (proposal: DevProposal, decision: 'approve' | 'reject') => void;
}

function formatClock(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return new Intl.DateTimeFormat(localeTag(lang), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

const CONNECTION_TONE: Record<DevConnection, string> = {
  idle: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  connecting: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  live: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  polling: 'border-agentos-line bg-agentos-soft text-agentos-warn',
  offline: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

export default function DevModeDrawer({
  open,
  onClose,
  onMinimize,
  paused,
  onTogglePause,
  lite,
  planning,
  plan,
  deciding,
  runError,
  composerToken,
  onCompose,
  onRunGoal,
  onDecideRun,
  connection,
  source,
  status,
  system,
  migrationsPending,
  entries,
  proposals,
  pendingId,
  error,
  focus,
  focusSection,
  onClearLog,
  onSelectProposal,
  onDecide,
}: DevModeDrawerProps) {
  const { lang, t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();
  const dragControls = useDragControls();
  // Высота листа: компактная (по умолчанию ниже lg) или полная. Ручка листа и
  // кнопка в шапке переключают её; вниз на компактной — закрытие.
  const [tall, setTall] = useState(true);
  useEffect(() => {
    setTall(!lite);
  }, [lite]);

  const listRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);

  const queue = pendingProposals(proposals);
  const isDemo = source === 'demo' || status?.source === 'demo';
  const busy = Boolean(status && (status.status === 'planning' || status.status === 'executing'));

  // Состояние схемы: одна точка в островке и одна подпись в шапке листа.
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

  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    if (atBottomRef.current) node.scrollTop = node.scrollHeight;
  }, [entries.length]);

  // Клик по иконке капсулы открывает лист и подводит к нужному блоку.
  useEffect(() => {
    if (!open || !focusSection) return;
    const id = focusSection.section === 'stream' ? 'dev-mode-stream' : 'dev-mode-hitl';
    const node = document.getElementById(id);
    if (!node) return;
    node.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [focusSection, open, reduceMotion]);

  function handleStreamScroll() {
    const node = listRef.current;
    if (!node) return;
    atBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={overlayTransition(reduceMotion)}
                className="fixed inset-0 z-[60] bg-agentos-ink/40"
              />
            </Dialog.Overlay>

            <Dialog.Content asChild forceMount>
              <motion.div
                // ВАЖНО: у листа нет `layout`/`layoutId`. Пока он их нёс, любое
                // обновление потока (новый шаг, изменение очереди HITL) заставляло
                // framer заново измерять и проецировать геометрию — лист «дёргался»
                // и резко расширялся по бокам. Модалка обновляется каждые ~1.2 с,
                // поэтому layout-проекция здесь противопоказана: вход — только
                // прозрачность, движение живёт на дочернем контенте (ниже).
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
                transition={sheetTransition(reduceMotion)}
                drag="y"
                dragListener={false}
                dragControls={dragControls}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.25 }}
                onDragEnd={(_, info) => {
                  // Жест по ручке переключает высоту, а закрывает только
                  // осознанный рывок вниз с компактной высоты.
                  if (info.offset.y > 96) {
                    if (tall) {
                      setTall(false);
                      return;
                    }
                    onClose();
                    return;
                  }
                  if (info.offset.y < -48 && !tall) setTall(true);
                }}
                className={cn(
                  'fixed inset-x-0 bottom-0 z-[61] flex max-h-[760px] flex-col overflow-hidden rounded-t-[20px] border-t border-agentos-line bg-agentos-card text-agentos-ink shadow-[0_24px_80px_rgba(10,10,10,0.20)] outline-none lg:mx-auto lg:max-w-[960px] lg:rounded-t-[20px]',
                  tall ? 'h-[86vh] lg:h-[78vh]' : 'h-[58vh] lg:h-[60vh]',
                )}
              >
                <div
                  aria-hidden="true"
                  onPointerDown={(event) => dragControls.start(event)}
                  className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center"
                >
                  <span className="h-1 w-10 rounded-full bg-agentos-faint" />
                </div>

                {/*
                  Контент проявляется после того, как поверхность доедет: во время
                  проекции текст и iframe иначе кадр живут растянутыми.
                */}
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.16, delay: reduceMotion ? 0 : 0.06 }}
                  className="flex min-h-0 flex-1 flex-col"
                >
                <header className="flex shrink-0 items-start justify-between gap-3 px-4 pb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Dialog.Title className="text-[14px] font-semibold tracking-[-0.3px] text-agentos-ink">
                        {copy.title}
                      </Dialog.Title>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-1.5 py-px text-[10px]',
                          CONNECTION_TONE[connection],
                        )}
                      >
                        {isDemo ? copy.demoBadge : copy.liveBadge}
                      </span>
                    </div>
                    <Dialog.Description className="mt-0.5 text-[11.5px] leading-[1.45] text-agentos-muted">
                      {copy.subtitle}
                    </Dialog.Description>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-control border border-agentos-line bg-agentos-soft px-1.5 py-px text-[10px] text-agentos-subtle">
                      {copy.shortcut}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTall((value) => !value)}
                      aria-label={copy.height}
                      aria-expanded={tall}
                      title={copy.height}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <ChevronsUpDown size={13} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onCompose}
                      aria-label={copy.run.compose}
                      title={copy.run.compose}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onTogglePause}
                      aria-label={paused ? copy.resume : copy.pause}
                      title={paused ? copy.resume : copy.pause}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      {paused ? (
                        <Play size={13} strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Pause size={13} strokeWidth={1.8} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onMinimize}
                      aria-label={copy.minimize}
                      title={copy.minimize}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={copy.close}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <X size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </div>
                </header>

                <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-agentos-line px-4 pb-2.5">
                  <p className="text-[11px] text-agentos-muted">
                    <span className="text-agentos-subtle">{copy.header.statusLabel}: </span>
                    <span className="font-mono text-agentos-ink">
                      {status?.status ?? copy.header.statusIdle}
                    </span>
                  </p>
                  {status && status.totalSteps > 0 && (
                    <StepDots
                      total={status.totalSteps}
                      current={Math.min(status.currentStep, status.totalSteps)}
                      label={copy.header.step(Math.min(status.currentStep, status.totalSteps), status.totalSteps)}
                    />
                  )}
                  {status && status.agentNames.length > 0 && (
                    <p className="text-[11px] text-agentos-muted">{copy.header.agents(status.agentNames.length)}</p>
                  )}
                  {paused && (
                    <p className="text-[11px] font-medium text-agentos-warn">{copy.paused}</p>
                  )}
                  {/*
                    Системные статусы: хранилище (файловый fallback — это риск,
                    поэтому он янтарный), платные клиенты к цели и пульс продукта.
                    Все три приходят из той же метрики, что MRR в островке.
                  */}
                  {system && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px]',
                        dbState === 'synced'
                          ? 'text-agentos-upText'
                          : dbState === 'outdated'
                            ? 'text-agentos-down'
                            : 'text-agentos-warn',
                      )}
                      title={`${copy.status.db}: ${dbLabel}`}
                    >
                      <Database size={11} strokeWidth={1.8} aria-hidden="true" />
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          dbState === 'synced'
                            ? 'bg-agentos-up'
                            : dbState === 'outdated'
                              ? 'bg-agentos-down'
                              : 'bg-agentos-warn',
                        )}
                        aria-hidden="true"
                      />
                      {system.storageMode === 'supabase' ? copy.status.dbSupabase : copy.status.dbFile}
                      <span className="text-agentos-subtle">· {dbLabel}</span>
                    </span>
                  )}
                  {system && migrationsPending !== null && migrationsPending > 0 && (
                    <p className="text-[11px] font-medium text-agentos-down">
                      {copy.status.migrationsPending(migrationsPending)}
                    </p>
                  )}
                  {system && (
                    <p className="text-[11px] tabular-nums text-agentos-muted">
                      {copy.status.paid(system.paidClients, system.paidTarget)}
                    </p>
                  )}
                  {system && (
                    <p className="text-[11px] tabular-nums text-agentos-muted">{copy.status.health(system.health)}</p>
                  )}
                  <p className="text-[11px] text-agentos-subtle">{copy.header.connection[connection]}</p>
                  {busy && (
                    <Loader2 size={12} strokeWidth={2} className="animate-spin text-agentos-muted" aria-hidden="true" />
                  )}
                </div>

                {error && (
                  <p role="alert" className="shrink-0 border-b border-agentos-line px-4 py-2 text-[11px] leading-[1.45] text-agentos-down">
                    {error}
                  </p>
                )}

                <div
                  className={cn(
                    'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3',
                    !lite && 'lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:overflow-hidden',
                  )}
                  // Нижний отступ с безопасной зоной: иначе на iPhone последняя
                  // карточка уезжает под home-indicator и обрезается.
                  style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
                >
                  {/*
                    Левая колонка — собственный скролл на десктопе. Раньше она
                    была обычным flex-столбцом, и когда «Запуск» + «Поток» +
                    «Нужно решение» превышали высоту листа, HITL-блок обрезался
                    снизу и до него было не добраться. `overscroll-contain` не
                    даёт прокрутке «протекать» на страницу под листом.
                  */}
                  <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
                    <DevModeRun
                      planning={planning}
                      plan={plan}
                      deciding={deciding}
                      error={runError}
                      focusToken={composerToken}
                      onRun={onRunGoal}
                      onDecide={onDecideRun}
                    />

                    {!lite && (
                    <section id="dev-mode-stream" className="flex min-h-[180px] flex-1 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
                      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-agentos-line px-3 py-1.5">
                        <div className="min-w-0">
                          <h3 className="text-[12px] font-semibold tracking-[-0.2px] text-agentos-ink">
                            {copy.stream.heading}
                          </h3>
                          <p className="text-[10.5px] leading-[1.4] text-agentos-subtle">{copy.stream.subtitle}</p>
                        </div>
                        <button
                          type="button"
                          onClick={onClearLog}
                          className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                        >
                          {copy.stream.clear}
                        </button>
                      </header>

                      <div
                        ref={listRef}
                        onScroll={handleStreamScroll}
                        className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
                      >
                        {entries.length === 0 ? (
                          <p className="text-[11.5px] leading-[1.5] text-agentos-muted">{copy.stream.empty}</p>
                        ) : (
                          <ol aria-live="polite" aria-relevant="additions" className="space-y-1.5">
                            {entries.map((entry) => (
                              <li
                                key={entry.id}
                                className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-x-2 text-[11.5px] leading-[1.5]"
                              >
                                <time className="tabular-nums text-agentos-faint" dateTime={entry.at}>
                                  {formatClock(entry.at, lang)}
                                </time>
                                <span className="whitespace-nowrap font-medium text-agentos-ink">{entry.agent}</span>
                                <span className="min-w-0 text-agentos-muted">{entry.text}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>

                      {isDemo && (
                        <p className="shrink-0 border-t border-agentos-line px-3 py-1.5 text-[10.5px] leading-[1.4] text-agentos-subtle">
                          {copy.stream.demoNote}
                        </p>
                      )}
                    </section>
                    )}

                    <section id="dev-mode-hitl" className="shrink-0 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
                      <header className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-1.5">
                        <div className="min-w-0">
                          <h3 className="text-[12px] font-semibold tracking-[-0.2px] text-agentos-ink">
                            {copy.hitl.heading}
                          </h3>
                          <p className="text-[10.5px] leading-[1.4] text-agentos-subtle">{copy.hitl.subtitle}</p>
                        </div>
                        <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-card px-1.5 py-px text-[10px] tabular-nums text-agentos-muted">
                          {queue.length}
                        </span>
                      </header>

                      <div className="px-3 py-2">
                        {queue.length === 0 ? (
                          <p className="text-[11.5px] leading-[1.5] text-agentos-muted">{copy.hitl.empty}</p>
                        ) : (
                          <ul className="space-y-2">
                            {queue.map((proposal) => (
                              <ProposalCard
                                key={proposal.id}
                                proposal={proposal}
                                pending={pendingId === proposal.id}
                                copy={copy}
                                onSelect={() => onSelectProposal(proposal)}
                                onDecide={(decision) => onDecide(proposal, decision)}
                              />
                            ))}
                          </ul>
                        )}
                      </div>
                    </section>
                  </div>

                  {!lite && <DevModePreview focus={focus} className="min-h-[240px] lg:min-h-0" />}
                </div>
                </motion.div>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/* -------------------------------------------------------------------------- */
/* Таймлайн шагов                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Мини-таймлайн вместо текста «Шаг N из M»: точки читаются быстрее и не
 * перерисовывают строку целиком. Текст остаётся в `aria-label`.
 */
function StepDots({ total, current, label }: { total: number; current: number; label: string }) {
  const dots = Math.min(total, 10);

  return (
    <span role="img" aria-label={label} className="inline-flex items-center gap-1">
      {Array.from({ length: dots }).map((_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={cn(
            'h-1.5 w-1.5 rounded-full transition-colors',
            index < current
              ? 'bg-agentos-up'
              : index === current
                ? 'bg-agentos-ink'
                : 'bg-agentos-faint',
          )}
        />
      ))}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Карточка предложения                                                       */
/* -------------------------------------------------------------------------- */

function ProposalCard({
  proposal,
  pending,
  copy,
  onSelect,
  onDecide,
}: {
  proposal: DevProposal;
  pending: boolean;
  copy: ReturnType<typeof useAdminI18n>['t']['devMode'];
  onSelect: () => void;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  const [diffOpen, setDiffOpen] = useState(false);
  const critical = proposal.severity === 'critical';

  return (
    <li className="rounded-agentos border border-agentos-line bg-agentos-card p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px]',
            critical
              ? 'border-agentos-downLine bg-agentos-downSoft text-agentos-down'
              : 'border-agentos-line bg-agentos-soft text-agentos-muted',
          )}
        >
          {critical && <ShieldCheck size={10} strokeWidth={2} aria-hidden="true" />}
          {critical ? copy.hitl.severity.critical : copy.hitl.severity.low}
        </span>
        <span className="text-[11px] font-medium text-agentos-ink">{proposal.agentName}</span>
        <span className="font-mono text-[10px] text-agentos-faint">
          {copy.hitl.target}: {proposal.targetPath} · {proposal.selector}
        </span>
      </div>

      <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-muted">
        <span className="text-agentos-subtle">{copy.hitl.rationale}: </span>
        {proposal.rationale}
      </p>

      <button
        type="button"
        onClick={() => setDiffOpen((value) => !value)}
        aria-expanded={diffOpen}
        className="mt-1.5 inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line px-1.5 text-[10.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        {diffOpen ? <ChevronUp size={11} strokeWidth={2} aria-hidden="true" /> : <ChevronDown size={11} strokeWidth={2} aria-hidden="true" />}
        {diffOpen ? copy.hitl.hideDiff : copy.hitl.showDiff}
      </button>

      {diffOpen && (
        <div className="mt-1.5 space-y-1 rounded-control border border-agentos-line bg-agentos-bg px-2 py-1.5 font-mono text-[10.5px] leading-[1.5]">
          <p className="text-agentos-down">
            <span className="text-agentos-faint">{copy.hitl.before}: </span>- {proposal.before}
          </p>
          <p className="text-agentos-upText">
            <span className="text-agentos-faint">{copy.hitl.after}: </span>+ {proposal.after}
          </p>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onDecide('approve')}
          disabled={pending}
          className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          {pending ? (
            <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <Check size={12} strokeWidth={2} aria-hidden="true" />
          )}
          {pending ? copy.hitl.pending : copy.hitl.approve}
        </button>
        <button
          type="button"
          onClick={() => onDecide('reject')}
          disabled={pending}
          className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copy.hitl.reject}
        </button>
        <button
          type="button"
          onClick={onSelect}
          className="ml-auto inline-flex h-7 items-center whitespace-nowrap rounded-control px-1.5 text-[10.5px] text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copy.hitl.locate}
        </button>
      </div>
    </li>
  );
}
