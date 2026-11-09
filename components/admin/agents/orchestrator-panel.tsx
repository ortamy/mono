'use client';

import { useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';

import {
  approveAdminOrchestration,
  orchestrateAdminAgents,
  rejectAdminOrchestration,
} from '@/lib/admin/client';
import { useAdminI18n } from '../i18n';
import OrchestratorModal, { type OrchestratorModalData } from './orchestrator-modal';

/**
 * Верхняя панель вкладки «Агенты»: вопрос «Что улучшить сегодня?».
 *
 * Поток:
 *   1. цель → `POST /api/admin/agents/orchestrate` → план + прогноз;
 *   2. сервер ВСЕГДА возвращает сессию `awaiting_approval` — модалка показывает
 *      «ПРЕДЛОЖЕННЫЙ ПЛАН» с «Одобрить и запустить» / «Отклонить», агенты ещё
 *      не запущены (гейт не зависит от impact);
 *   3. «Одобрить и запустить» → `POST /orchestrate/approve` отвечает сразу,
 *      сессия уходит в `executing`, а модалка переключается на экран исполнения
 *      и сама опрашивает `GET /orchestrate/status` раз в две секунды;
 *   4. «Отклонить» → сессия закрывается, ничего не исполняется.
 *
 * Состояние живёт здесь, а модалка — только представление: так после завершения
 * фонового исполнения можно обновить счётчики ценности в родительской панели
 * одним `onCompleted`.
 */
export default function OrchestratorPanel({ onCompleted }: { onCompleted?: () => void }) {
  const { t } = useAdminI18n();
  const copy = t.agents.orchestrator;

  const [goal, setGoal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<OrchestratorModalData | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanGoal = goal.trim();
    if (cleanGoal.length < 3 || submitting || approving) return;

    setSubmitting(true);
    setError('');
    setNotice('');

    const result = await orchestrateAdminAgents(cleanGoal);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setGoal('');
    setModalError('');
    // План всегда ждёт одобрения: показываем «ПРЕДЛОЖЕННЫЙ ПЛАН», а не
    // результаты. Отчёты придут только после approve — обновлять карточки
    // агентов здесь ещё рано.
    setModal({ session: result.session, results: result.results, executed: result.executed });
  }

  async function handleApprove() {
    if (!modal || approving) return;

    setApproving(true);
    setModalError('');

    const result = await approveAdminOrchestration(modal.session.id);
    setApproving(false);

    if (!result.ok) {
      setModalError(result.error);
      return;
    }

    // Роут отвечает до начала исполнения: переключаем модалку на экран
    // «Исполнение». Дальше она сама опрашивает статус и рисует карточки.
    setModal((current) =>
      current && current.session.id === result.sessionId
        ? {
            session: {
              ...current.session,
              status: result.status,
              currentStep: 0,
              results: [],
            },
            results: [],
            executed: false,
          }
        : current,
    );
  }

  async function handleReject() {
    if (!modal || approving) return;

    setApproving(true);
    setModalError('');

    const result = await rejectAdminOrchestration(modal.session.id);
    setApproving(false);

    if (!result.ok) {
      setModalError(result.error);
      return;
    }

    setModal(null);
    setNotice(copy.rejected);
  }

  return (
    <section
      aria-labelledby="admin-heading-orchestrator"
      className="mb-5 rounded-[8px] border border-agentos-line bg-agentos-card p-4"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-agentos-ink text-white"
          aria-hidden="true"
        >
          <Sparkles size={15} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <h3
            id="admin-heading-orchestrator"
            className="text-[14px] font-semibold tracking-[-0.3px] text-agentos-ink"
          >
            {copy.heading}
          </h3>
          <p className="mt-0.5 max-w-[640px] text-[12px] leading-[1.55] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="orchestrator-goal" className="sr-only">
          {copy.placeholder}
        </label>
        <input
          id="orchestrator-goal"
          type="text"
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          maxLength={1000}
          placeholder={copy.placeholder}
          disabled={submitting || approving}
          className="h-10 w-full flex-1 rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={goal.trim().length < 3 || submitting || approving}
          aria-busy={submitting}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-4 text-[12.5px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <ThinkingOrb state="working" size={20} label="Загрузка" />
          ) : (
            <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
          )}
          {submitting ? copy.planning : copy.submit}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-[12px] leading-[1.5] text-agentos-down">
          {t.errors.map(error)}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-[12px] leading-[1.5] text-agentos-upText">
          {notice}
        </p>
      )}

      <OrchestratorModal
        data={modal}
        busy={approving}
        error={modalError}
        onApprove={() => void handleApprove()}
        onReject={() => void handleReject()}
        onExecutionFinished={onCompleted}
        onClose={() => {
          setModal(null);
          setModalError('');
        }}
      />
    </section>
  );
}
