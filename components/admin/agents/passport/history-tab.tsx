'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, History, RefreshCw, Sparkles } from 'lucide-react';
import { ThinkingOrb } from '../../ThinkingOrb';

import { fetchAdminAgentRun, fetchAdminAgentRuns } from '@/lib/admin/client';
import type { AgentRunHeader } from '@/lib/agents/store';
import type { AgentRun } from '@/lib/agents/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../../i18n';
import { formatMoment } from './format';

/** Сколько запусков показывает паспорт; сервер держит тот же дефолт. */
const RUN_LIMIT = 5;

/** Статус запуска: цвет точки и цвет подписи. Текст рядом — не только цвет. */
const STATUS_DOT: Record<AgentRun['status'], string> = {
  success: 'bg-agentos-up',
  failed: 'bg-agentos-down',
  timeout: 'bg-agentos-warn',
  running: 'bg-agentos-up animate-pulse',
};

const STATUS_TEXT: Record<AgentRun['status'], string> = {
  success: 'text-agentos-upText',
  failed: 'text-agentos-down',
  timeout: 'text-agentos-warn',
  running: 'text-agentos-muted',
};

/**
 * Состояние загрузки — размеченное объединение, а не три флага.
 *
 * «Загрузка» и «ошибка» взаимоисключающие: при трёх независимых boolean
 * существовало бы состояние «грузим и уже упали», и UI показал бы скелет
 * поверх ошибки.
 */
type HistoryState =
  | { status: 'loading' }
  | { status: 'ready'; runs: AgentRunHeader[] }
  | { status: 'error'; error: string };

/**
 * Вкладка «История»: последние пять отчётов, сгенерированных из карточки.
 *
 * Источник — `agent_runs`, а не `task_runs`: карточка и паспорт запускают один
 * и тот же обработчик, и отчёт, который админ только что получил, обязан
 * появиться здесь. Прогоны по расписанию уже видны на самой карточке
 * (`recentRuns`) и сюда намеренно не подмешиваются — это разные вопросы.
 *
 * Список запрашивается при монтировании вкладки: паспорт открывается на
 * «Обзоре», а история нужна не всегда, поэтому запрос идёт при первом переходе
 * на вкладку. Повторный переход перечитывает — после запуска данные не
 * устаревают молча.
 */
export default function HistoryTab({
  agentId,
  onOpenRun,
}: {
  agentId: string;
  onOpenRun: (run: AgentRun) => void;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.agents.passport.history;

  const [state, setState] = useState<HistoryState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState('');

  useEffect(() => {
    let cancelled = false;
    // Синхронный setState в эффекте запрещён правилом проекта; «загрузку»
    // включает обработчик обновления, а первый запрос стартует из состояния,
    // в которое вкладка смонтировалась.
    void fetchAdminAgentRuns(agentId, RUN_LIMIT).then((result) => {
      if (cancelled) return;
      setState(
        result.ok
          ? { status: 'ready', runs: result.runs }
          : { status: 'error', error: result.error },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [agentId, reloadKey]);

  function reload() {
    setOpenError('');
    setState({ status: 'loading' });
    setReloadKey((key) => key + 1);
  }

  async function handleOpen(runId: string) {
    if (openingId) return;
    setOpeningId(runId);
    setOpenError('');
    const result = await fetchAdminAgentRun(agentId, runId);
    setOpeningId(null);
    if (!result.ok) {
      setOpenError(result.error);
      return;
    }
    onOpenRun(result.run);
  }

  const loading = state.status === 'loading';
  const runs = state.status === 'ready' ? state.runs : [];
  const error = state.status === 'error' ? state.error : '';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          {copy.heading}
        </h3>
        <button
          type="button"
          onClick={reload}
          disabled={loading}
          className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50"
        >
          {loading ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} aria-hidden="true" />
            )}
          {copy.refresh}
        </button>
      </div>

      {loading ? (
        <>
          <p role="status" className="sr-only">
            {copy.loading}
          </p>
          <div
            aria-hidden="true"
            className="divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card"
          >
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3 px-3 py-3">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-agentos-soft" />
                <span className="h-2.5 w-24 animate-pulse rounded-full bg-agentos-soft" />
                <span className="ml-auto h-2.5 w-10 animate-pulse rounded-full bg-agentos-soft" />
              </div>
            ))}
          </div>
        </>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-3 py-2.5"
        >
          <p className="text-[11.5px] leading-[1.5] text-agentos-down">{error || copy.error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-downLine px-2 text-[11px] text-agentos-down transition-colors hover:bg-agentos-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.retry}
          </button>
        </div>
      ) : null}

      {!loading && !error && runs.length === 0 ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 text-center">
          <History size={20} strokeWidth={1.6} className="mx-auto text-agentos-faint" aria-hidden="true" />
          <p className="mt-2 text-[13px] font-medium text-agentos-ink">{copy.empty}</p>
          <p className="mx-auto mt-1 max-w-[34ch] text-[11.5px] leading-[1.55] text-agentos-muted">
            {copy.emptyHint}
          </p>
        </div>
      ) : null}

      {!loading && !error && runs.length > 0 ? (
        <ul className="divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          {runs.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                onClick={() => void handleOpen(run.id)}
                disabled={openingId !== null}
                aria-label={`${copy.open}: ${formatMoment(run.createdAt, lang)}`}
                className="group flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-agentos-ink/30 disabled:opacity-60"
              >
                <span className="inline-flex w-[84px] shrink-0 items-center gap-1.5">
                  <span
                    className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STATUS_DOT[run.status])}
                    aria-hidden="true"
                  />
                  <span className={cn('truncate text-[11px] font-medium', STATUS_TEXT[run.status])}>
                    {t.tasks.runStatuses[run.status]}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[11.5px] tabular-nums text-agentos-ink">
                    {formatMoment(run.createdAt, lang)}
                  </span>
                  {run.error ? (
                    <span className="mt-0.5 block truncate text-[10.5px] text-agentos-down">
                      {run.error}
                    </span>
                  ) : null}
                </span>
                {run.valueGenerated ? (
                  <span className="hidden shrink-0 items-center gap-1 rounded-full border border-agentos-upLine bg-agentos-upSoft px-1.5 py-0.5 text-[9.5px] text-agentos-upText sm:inline-flex">
                    <Sparkles size={9} aria-hidden="true" />
                    {copy.value}
                  </span>
                ) : null}
                {openingId === run.id ? (
                  <ThinkingOrb state="working" size={20} label="Загрузка" />
                ) : (
                  <ChevronRight
                    size={13}
                    className="shrink-0 text-agentos-faint transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {openError ? (
        <p role="alert" className="text-[11px] leading-[1.5] text-agentos-down">
          {openError}
        </p>
      ) : null}
    </div>
  );
}
