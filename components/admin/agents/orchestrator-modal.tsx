'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';

import { fetchAdminOrchestrationStatus } from '@/lib/admin/client';
import type {
  AgentRun,
  OrchestratorImpact,
  OrchestratorSession,
  OrchestratorSessionStatus,
  OrchestratorStepResult,
} from '@/lib/agents/types';
import { localeTag } from '@/lib/i18n';
import { markdownToHtml } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import AgentResultModal from './agent-result-modal';

/**
 * Модалка Meta-Orchestrator: план, прогноз, HITL-гейт и асинхронное исполнение.
 *
 * Radix Dialog даёт фокус-трап и закрытие по Escape/клику по оверлею. Пока
 * план ждёт одобрения (`awaiting_approval`), над целью крупно написано
 * «ПРЕДЛОЖЕННЫЙ ПЛАН» / «PROPOSED PLAN», а в футере только две кнопки:
 * «Одобрить и запустить» и «Отклонить». Гейт безусловный, поэтому
 * `awaiting_approval` — это состояние любого только что построенного плана;
 * случайно закрыть окно и забыть про дорогой план нельзя.
 *
 * После одобрения вид переключается с плана на исполнение. Сервер отвечает
 * сразу и выполняет шаги в фоне, поэтому модалка опрашивает
 * `GET /orchestrate/status` раз в две секунды, пока `status === 'executing'`.
 * Карточки агентов показывают ожидание, работу, готовый отчёт или ошибку;
 * готовый отчёт открывается в `AgentResultModal`. При закрытии окна интервал
 * снимается — исполнение на сервере при этом продолжается.
 *
 * Отчёты рендерятся тем же узким Markdown-парсером, что и результаты задач
 * (`lib/markdown.ts` экранирует HTML): ответ модели — недоверенный текст.
 */

export interface OrchestratorModalData {
  session: OrchestratorSession;
  results: OrchestratorStepResult[];
  executed: boolean;
}

interface ExecutionState {
  status: OrchestratorSessionStatus;
  /** Сколько шагов уже завершено на сервере. */
  currentStep: number;
  totalSteps: number;
  results: OrchestratorStepResult[];
}

type CardState = 'pending' | 'running' | 'completed' | 'failed';

/** Тот же ритм, что обещан в задаче: 2 секунды между запросами статуса. */
const POLL_INTERVAL_MS = 2000;

const IMPACT_STYLES: Record<OrchestratorImpact, string> = {
  low: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  medium: 'border-agentos-line bg-agentos-soft text-agentos-warn',
  high: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

const CARD_STYLES: Record<CardState, string> = {
  pending: 'border-agentos-line bg-agentos-bg',
  // Неон только для статуса ОС: это разрешённое место из tokens.
  running: 'border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft',
  completed: 'border-agentos-upLine bg-agentos-upSoft hover:border-agentos-up',
  failed: 'border-agentos-downLine bg-agentos-downSoft',
};

const ICON_STYLES: Record<CardState, string> = {
  pending: 'border-agentos-line bg-agentos-card text-agentos-faint',
  running: 'border-agentos-neon-cyan-line bg-agentos-card text-agentos-ink',
  completed: 'border-agentos-upLine bg-agentos-card text-agentos-upText',
  failed: 'border-agentos-downLine bg-agentos-card text-agentos-down',
};

const STATUS_TEXT_STYLES: Record<CardState, string> = {
  pending: 'text-agentos-subtle',
  running: 'text-agentos-ink',
  completed: 'text-agentos-upText',
  failed: 'text-agentos-down',
};

function isTerminalStatus(status: OrchestratorSessionStatus): boolean {
  return status === 'completed' || status === 'failed';
}

export default function OrchestratorModal({
  data,
  busy,
  error,
  onApprove,
  onReject,
  onClose,
  onExecutionFinished,
}: {
  data: OrchestratorModalData | null;
  busy: boolean;
  /** Ошибка одобрения/отклонения — показывается внутри модалки. */
  error: string;
  onApprove: () => void;
  onReject: () => void;
  onClose: () => void;
  /** Вызывается один раз, когда polling увидел completed/failed. */
  onExecutionFinished?: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.agents.orchestrator;
  const numbers = new Intl.NumberFormat(localeTag(lang));

  const [execution, setExecution] = useState<ExecutionState | null>(null);
  const [pollError, setPollError] = useState('');
  const [pollingStopped, setPollingStopped] = useState(false);
  const [openResult, setOpenResult] = useState<OrchestratorStepResult | null>(null);

  /** Один `onExecutionFinished` на сессию: polling может финишировать дважды. */
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onExecutionFinished);

  useEffect(() => {
    onFinishedRef.current = onExecutionFinished;
  }, [onExecutionFinished]);

  const session = data?.session ?? null;
  const sessionId = session?.id ?? null;

  // Новая сессия — новый прогресс. Состояние прошлого запуска не переносим:
  // иначе карточки «Отчёт готов» от старого плана мелькнут в новом.
  useEffect(() => {
    setExecution(null);
    setPollError('');
    setPollingStopped(false);
    setOpenResult(null);
    finishedRef.current = false;
  }, [sessionId]);

  const status: OrchestratorSessionStatus = execution?.status ?? session?.status ?? 'planning';
  const results = execution?.results ?? data?.results ?? [];
  const totalSteps = execution?.totalSteps ?? session?.plan.steps.length ?? 0;
  const currentStep = Math.min(execution?.currentStep ?? session?.currentStep ?? 0, totalSteps);
  const completedCount = results.filter((result) => result.status === 'success').length;
  const awaiting = status === 'awaiting_approval';
  const isExecuting = status === 'executing';
  const terminal = isTerminalStatus(status);
  // Вид «Исполнение» включается сразу после одобрения — ещё до первого polling,
  // чтобы человек не видел план, который уже запущен.
  const showExecution = Boolean(execution) || isExecuting || terminal;
  const runningStep = Math.min(currentStep + 1, Math.max(totalSteps, 1));
  const percent = totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0;

  /**
   * Polling статуса. Останавливается сам, когда сессия завершилась, когда
   * модалка закрылась (эффект размонтирован / `sessionId` стал null) и когда
   * сервер отвечает «API недоступен» — иначе интервал жил бы вечно.
   */
  useEffect(() => {
    if (!sessionId || status !== 'executing' || pollingStopped) return;

    let cancelled = false;
    const timer = window.setInterval(() => {
      void (async () => {
        const result = await fetchAdminOrchestrationStatus(sessionId);
        if (cancelled) return;

        if (!result.ok) {
          setPollError(t.errors.map(result.error || copy.pollError));
          if (result.unavailable || result.status === 401 || result.status === 404) {
            setPollingStopped(true);
          }
          return;
        }

        setPollError('');
        setExecution({
          status: result.status,
          currentStep: result.currentStep,
          totalSteps: result.totalSteps,
          results: result.results,
        });
        // Терминальный статус — интервал больше не нужен. Эффект ниже ещё
        // досылает `onExecutionFinished`, чтобы родитель обновил счётчики.
        if (isTerminalStatus(result.status)) setPollingStopped(true);
      })();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [copy.pollError, pollingStopped, sessionId, status, t.errors]);

  // Родитель узнаёт о завершении один раз — после этого он перечитывает
  // счётчики агентов и не ждёт повторного polling.
  useEffect(() => {
    if (!terminal || !execution || finishedRef.current) return;
    finishedRef.current = true;
    onFinishedRef.current?.();
  }, [execution, terminal]);

  if (!data || !session) return null;

  const openRun: AgentRun | null = openResult
    ? {
        id: openResult.runId ?? `orchestrator-${openResult.agentId}`,
        agentId: openResult.agentId,
        status: openResult.status === 'success' ? 'success' : 'failed',
        outputText: openResult.report,
        valueGenerated: openResult.status === 'success' && openResult.report.trim().length > 0,
        error: openResult.error,
        feedbackRating: null,
        feedbackText: null,
        createdAt: session.createdAt,
      }
    : null;

  const description = isExecuting
    ? copy.executionSubtitle
    : terminal
      ? status === 'completed'
        ? copy.executionDone
        : copy.executionFailed
      : data.executed
        ? copy.executed
        : awaiting
          ? copy.awaiting
          : copy.planTitle;

  const cardStateFor = (index: number, result: OrchestratorStepResult | undefined): CardState => {
    if (result) return result.status === 'success' ? 'completed' : 'failed';
    if (isExecuting && index === currentStep) return 'running';
    // После завершения шага без результата он не «ждёт» — он не выполнился.
    return terminal ? 'failed' : 'pending';
  };

  const cardStatusLabel: Record<CardState, string> = {
    pending: copy.statusPending,
    running: copy.statusRunning,
    completed: copy.statusCompleted,
    failed: copy.statusFailed,
  };

  return (
    <>
      <Dialog.Root
        open
        onOpenChange={(open) => {
          // Пока план ждёт решения, закрыть окно можно только кнопкой
          // «Отклонить»: случайный клик по оверлею не должен оставлять сессию
          // в `awaiting_approval` без ответа человека. Во время исполнения
          // закрывать можно: polling снимется, а шаги продолжат работу.
          if (open || busy || awaiting) return;
          onClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[780px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
            <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
              <div className="min-w-0">
                {awaiting ? (
                  // Крупный заголовок гейта вместо служебного eyebrow: человек
                  // должен видеть, что это предложение, а не выполненный план.
                  <p className="text-[13px] font-semibold uppercase leading-none tracking-[0.14em] text-agentos-ink">
                    {copy.proposedPlan}
                  </p>
                ) : (
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                    {showExecution ? copy.executionTitle : copy.heading}
                  </p>
                )}
                <Dialog.Title className="mt-1.5 line-clamp-2 text-[18px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                  {session.goal}
                </Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[560px] text-[12px] leading-[1.55] text-agentos-muted">
                  {description}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={t.common.close}
                  disabled={busy || awaiting}
                  title={awaiting ? copy.awaiting : t.common.close}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-40"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {awaiting && (
                <div className="mb-4 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2.5">
                  <ShieldCheck
                    size={15}
                    strokeWidth={1.8}
                    className="mt-0.5 shrink-0 text-agentos-warn"
                    aria-hidden="true"
                  />
                  <p className="text-[12px] leading-[1.55] text-agentos-ink">{copy.awaiting}</p>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-control border border-agentos-down-line bg-agentos-down-soft px-3 py-2 text-[12px] text-agentos-down"
                >
                  {t.errors.map(error)}
                </p>
              )}

              {pollError && (
                <p
                  role="alert"
                  className="mb-4 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2 text-[12px] text-agentos-muted"
                >
                  {pollError}
                </p>
              )}

              {/* ── Исполнение: прогресс + карточки агентов ───────────────── */}
              {showExecution ? (
                <section aria-labelledby="orchestrator-execution-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      id="orchestrator-execution-heading"
                      className="text-[13px] font-semibold text-agentos-ink"
                    >
                      {copy.executionTitle}
                    </h3>
                    <span className="font-mono text-[11px] tabular-nums text-agentos-subtle">
                      {percent}%
                    </span>
                  </div>

                  <div className="mt-2">
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={totalSteps}
                      aria-valuenow={currentStep}
                      aria-valuetext={copy.executingStep(runningStep, totalSteps)}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
                    >
                      <div
                        className="h-full rounded-full bg-agentos-ink transition-[width] duration-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p
                      role="status"
                      aria-live="polite"
                      className="mt-1.5 text-[11.5px] leading-[1.5] text-agentos-muted"
                    >
                      {isExecuting
                        ? copy.executingStep(runningStep, totalSteps)
                        : status === 'completed'
                          ? copy.executionDone
                          : copy.executionFailed}
                    </p>
                  </div>

                  <ol className="mt-3 space-y-2">
                    {session.plan.steps.map((step, index) => {
                      const result = results[index];
                      const cardState = cardStateFor(index, result);
                      const name = step.agentName || copy.agentFallback;
                      const body = (
                        <>
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                              ICON_STYLES[cardState],
                            )}
                            aria-hidden="true"
                          >
                            {cardState === 'running' ? (
                              <ThinkingOrb state="working" size={20} label="Загрузка" />
                            ) : cardState === 'completed' ? (
                              <CheckCircle2 size={13} strokeWidth={2} />
                            ) : cardState === 'failed' ? (
                              <XCircle size={13} strokeWidth={2} />
                            ) : (
                              <Clock size={13} strokeWidth={1.8} />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-agentos-ink">
                              {name}
                              <span className="ml-1.5 font-mono text-[10.5px] font-normal text-agentos-subtle">
                                {step.agentSlug}
                              </span>
                            </span>
                            <span
                              className={cn(
                                'mt-0.5 block text-[11.5px] leading-[1.45]',
                                STATUS_TEXT_STYLES[cardState],
                              )}
                            >
                              {cardStatusLabel[cardState]}
                            </span>
                            {cardState === 'failed' && result?.error ? (
                              <span className="mt-0.5 block truncate text-[11px] text-agentos-down">
                                {result.error}
                              </span>
                            ) : null}
                          </span>
                          {cardState === 'completed' ? (
                            <ChevronRight
                              size={14}
                              className="mt-1 shrink-0 text-agentos-upText"
                              aria-hidden="true"
                            />
                          ) : null}
                        </>
                      );

                      return (
                        <li key={`${step.agentId}-${index}`}>
                          {cardState === 'completed' && result ? (
                            <button
                              type="button"
                              onClick={() => setOpenResult(result)}
                              aria-label={copy.openReport(name)}
                              className={cn(
                                'flex w-full items-start gap-2.5 rounded-control border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                                CARD_STYLES.completed,
                              )}
                            >
                              {body}
                            </button>
                          ) : (
                            <div
                              aria-disabled={cardState === 'pending'}
                              className={cn(
                                'flex items-start gap-2.5 rounded-control border px-3 py-2.5',
                                CARD_STYLES[cardState],
                                cardState === 'pending' && 'opacity-70',
                              )}
                            >
                              {body}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  {isExecuting ? (
                    <p className="mt-2 text-[11px] leading-[1.5] text-agentos-faint">
                      {copy.executionHint}
                    </p>
                  ) : null}
                </section>
              ) : (
                <>
                  {/* ── План ─────────────────────────────────────────────── */}
                  <section aria-labelledby="orchestrator-plan-heading" className="mb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3
                        id="orchestrator-plan-heading"
                        className="text-[13px] font-semibold text-agentos-ink"
                      >
                        {copy.planTitle}
                      </h3>
                      <span className="text-[11px] text-agentos-subtle">
                        {copy.stepsTitle}: {session.plan.steps.length}
                      </span>
                    </div>
                    {session.plan.summary && (
                      <p className="mt-1.5 text-[12.5px] leading-[1.6] text-agentos-muted">
                        {session.plan.summary}
                      </p>
                    )}

                    <ol className="mt-3 space-y-2">
                      {session.plan.steps.map((step, index) => (
                        <li
                          key={`${step.agentId}-${index}`}
                          className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5"
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-[10.5px] text-agentos-muted"
                              aria-hidden="true"
                            >
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-medium text-agentos-ink">
                                {step.agentName || copy.agentFallback}
                                <span className="ml-1.5 font-mono text-[10.5px] font-normal text-agentos-subtle">
                                  {step.agentSlug}
                                </span>
                              </p>
                              <p className="mt-0.5 text-[12px] leading-[1.55] text-agentos-muted">
                                {step.task}
                              </p>
                              {step.expectedOutcome && (
                                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
                                  → {step.expectedOutcome}
                                </p>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>

                  {/* ── Прогноз ──────────────────────────────────────────── */}
                  <section aria-labelledby="orchestrator-forecast-heading" className="mb-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        id="orchestrator-forecast-heading"
                        className="text-[13px] font-semibold text-agentos-ink"
                      >
                        {copy.forecastTitle}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${IMPACT_STYLES[session.forecast.impact]}`}
                      >
                        {copy.impactLabel}: {copy.impactNames[session.forecast.impact]}
                      </span>
                    </div>

                    <p className="mt-1.5 text-[12.5px] leading-[1.6] text-agentos-muted">
                      {session.forecast.impactSummary}
                    </p>

                    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                          {copy.liftLabel}
                        </dt>
                        <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">
                          {session.forecast.expectedConversionLift}
                        </dd>
                      </div>
                      <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                          {copy.costLabel}
                        </dt>
                        <dd className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[12px] text-agentos-ink">
                          <span>{copy.costTokens(numbers.format(session.forecast.cost.tokens))}</span>
                          <span aria-hidden="true" className="text-agentos-faint">
                            ·
                          </span>
                          <span>{copy.costTime(session.forecast.cost.minutes)}</span>
                          {session.forecast.cost.usd !== undefined && (
                            <>
                              <span aria-hidden="true" className="text-agentos-faint">
                                ·
                              </span>
                              <span>{copy.costUsd(session.forecast.cost.usd)}</span>
                            </>
                          )}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-2.5">
                      <p className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                        {copy.risksLabel}
                      </p>
                      {session.forecast.risks.length > 0 ? (
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12px] leading-[1.5] text-agentos-muted">
                          {session.forecast.risks.map((risk, index) => (
                            <li key={index}>{risk}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-[12px] text-agentos-muted">{copy.noRisks}</p>
                      )}
                    </div>

                    {session.forecast.basis && (
                      <p className="mt-2.5 text-[11px] leading-[1.5] text-agentos-subtle">
                        <span className="font-medium text-agentos-muted">{copy.basisLabel}: </span>
                        {session.forecast.basis}
                      </p>
                    )}
                  </section>

                  {/* ── Отчёты из синхронной сессии (совместимость) ───────── */}
                  {results.length > 0 && (
                    <section aria-labelledby="orchestrator-results-heading">
                      <h3
                        id="orchestrator-results-heading"
                        className="text-[13px] font-semibold text-agentos-ink"
                      >
                        {copy.resultsTitle}
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {results.map((result, index) => (
                          <li
                            key={`${result.agentId}-${index}`}
                            className="overflow-hidden rounded-control border border-agentos-line bg-agentos-bg"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line bg-agentos-soft/60 px-3 py-2">
                              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-ink">
                                {result.status === 'success' ? (
                                  <CheckCircle2
                                    size={13}
                                    className="text-agentos-upText"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <XCircle size={13} className="text-agentos-down" aria-hidden="true" />
                                )}
                                {result.agentName || copy.agentFallback}
                              </span>
                              <span className="text-[10.5px] text-agentos-subtle">
                                {t.tasks.runStatuses[result.status]}
                              </span>
                            </div>
                            <div className="px-3 py-2.5">
                              {result.status === 'success' && result.report ? (
                                <div
                                  className="text-[12.5px]"
                                  dangerouslySetInnerHTML={{ __html: markdownToHtml(result.report) }}
                                />
                              ) : (
                                <p className="text-[12px] leading-[1.55] text-agentos-down">
                                  {result.error || copy.noResults}
                                </p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line px-5 py-3">
              <span className="text-[11px] text-agentos-faint">
                {showExecution
                  ? `${completedCount}/${totalSteps}`
                  : data.executed && results.length > 0
                    ? `${completedCount}/${results.length}`
                    : ''}
              </span>

              {awaiting ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onReject}
                    disabled={busy}
                    className="inline-flex h-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50"
                  >
                    {copy.reject}
                  </button>
                  <button
                    type="button"
                    onClick={onApprove}
                    disabled={busy}
                    aria-busy={busy}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? (
                      <ThinkingOrb state="working" size={20} label="Загрузка" />
                    ) : null}
                    {busy ? copy.approving : copy.approve}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9 items-center justify-center rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  {isExecuting ? t.common.close : copy.done}
                </button>
              )}
            </footer>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Готовый отчёт открывается поверх очереди — переиспользуем модалку
          результата агента, чтобы не плодить второй рендер Markdown. */}
      <AgentResultModal
        run={openRun}
        agentName={openResult?.agentName || copy.agentFallback}
        onClose={() => setOpenResult(null)}
      />
    </>
  );
}
