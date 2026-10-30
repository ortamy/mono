'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { CheckCircle2, Clock, Loader2, ShieldCheck, X, XCircle } from 'lucide-react';

import type {
  OrchestratorImpact,
  OrchestratorSession,
  OrchestratorStepResult,
} from '@/lib/agents/types';
import { localeTag } from '@/lib/i18n';
import { markdownToHtml } from '@/lib/markdown';
import { useAdminI18n } from '../i18n';

/**
 * Модалка Meta-Orchestrator: план, прогноз и HITL-гейт.
 *
 * Radix Dialog даёт фокус-трап и закрытие по Escape/клику по оверлею. Пока
 * план ждёт одобрения (`awaiting_approval`), над целью крупно написано
 * «ПРЕДЛОЖЕННЫЙ ПЛАН» / «PROPOSED PLAN», а в футере только две кнопки:
 * «Одобрить и запустить» и «Отклонить». Гейт безусловный, поэтому
 * `awaiting_approval` — это состояние любого только что построенного плана;
 * случайно закрыть окно и забыть про дорогой план нельзя.
 *
 * Отчёты агентов рендерятся тем же узким Markdown-парсером, что и результаты
 * задач (`lib/markdown.ts` экранирует HTML): ответ модели — недоверенный текст.
 */

export interface OrchestratorModalData {
  session: OrchestratorSession;
  results: OrchestratorStepResult[];
  executed: boolean;
}

const IMPACT_STYLES: Record<OrchestratorImpact, string> = {
  low: 'border-agentos-up-line bg-agentos-up-soft text-agentos-upText',
  medium: 'border-agentos-line bg-agentos-soft text-agentos-warn',
  high: 'border-agentos-down-line bg-agentos-down-soft text-agentos-down',
};

export default function OrchestratorModal({
  data,
  busy,
  error,
  onApprove,
  onReject,
  onClose,
}: {
  data: OrchestratorModalData | null;
  busy: boolean;
  /** Ошибка одобрения/отклонения — показывается внутри модалки. */
  error: string;
  onApprove: () => void;
  onReject: () => void;
  onClose: () => void;
}) {
  const { lang, t } = useAdminI18n();

  if (!data) return null;

  const { session, results, executed } = data;
  const copy = t.agents.orchestrator;
  const awaiting = session.status === 'awaiting_approval';
  const numbers = new Intl.NumberFormat(localeTag(lang));

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        // Пока план ждёт решения, закрыть окно можно только кнопкой
        // «Отклонить»: случайный клик по оверлею не должен оставлять сессию
        // в `awaiting_approval` без ответа человека.
        if (open || busy || awaiting) return;
        onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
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
                  {copy.heading}
                </p>
              )}
              <Dialog.Title className="mt-1.5 line-clamp-2 text-[18px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                {session.goal}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[560px] text-[12px] leading-[1.55] text-agentos-muted">
                {executed ? copy.executed : awaiting ? copy.awaiting : copy.planTitle}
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
              <div className="mb-4 flex items-start gap-2 rounded-[6px] border border-agentos-line bg-agentos-soft px-3 py-2.5">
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
                className="mb-4 rounded-[6px] border border-agentos-down-line bg-agentos-down-soft px-3 py-2 text-[12px] text-agentos-down"
              >
                {t.errors.map(error)}
              </p>
            )}

            {/* ── План ───────────────────────────────────────────────────── */}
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
                    className="rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2.5"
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

            {/* ── Прогноз ────────────────────────────────────────────────── */}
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
                <div className="rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2">
                  <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                    {copy.liftLabel}
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">
                    {session.forecast.expectedConversionLift}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2">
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

            {/* ── Результаты исполнения ──────────────────────────────────── */}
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
                      className="overflow-hidden rounded-[6px] border border-agentos-line bg-agentos-bg"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line bg-agentos-soft/60 px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-ink">
                          {result.status === 'success' ? (
                            <CheckCircle2
                              size={13}
                              className="text-agentos-upText"
                              aria-hidden="true"
                            />
                          ) : result.status === 'failed' ? (
                            <XCircle size={13} className="text-agentos-down" aria-hidden="true" />
                          ) : (
                            <Clock size={13} className="text-agentos-muted" aria-hidden="true" />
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
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line px-5 py-3">
            <span className="text-[11px] text-agentos-faint">
              {executed && results.length > 0
                ? `${results.filter((result) => result.status === 'success').length}/${results.length}`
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
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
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
                {copy.done}
              </button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
