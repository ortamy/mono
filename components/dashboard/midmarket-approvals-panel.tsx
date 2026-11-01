'use client';

import { useCallback, useEffect, useState } from 'react';

import type { ActionType } from '@/lib/agents/action-types';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';
import { Card } from './ui';

/**
 * Очередь одобрений Mid-Market-кабинета.
 *
 * Агент создаёт черновик, человек подтверждает — до решения ничего не
 * отправляется. Источник — `/api/dashboard/approvals`, который фильтрует
 * очередь по `account_id` сессии; чужие id получают 404, а не 403, чтобы по
 * ответу нельзя было перебирать действия.
 *
 * Решение не оптимистичное: строка меняет состояние только после ответа
 * сервера. Иначе «одобрено» могло бы остаться на экране при ошибке отправки.
 */

type Decision = 'approved' | 'rejected';

interface ApprovalAction {
  id: string;
  actionType: ActionType;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  agentName: string;
  agentSlug: string;
  text: string;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; actions: ApprovalAction[] };

function isAction(value: unknown): value is ApprovalAction {
  if (!value || typeof value !== 'object') return false;
  const action = value as Partial<ApprovalAction>;
  return (
    typeof action.id === 'string' &&
    typeof action.actionType === 'string' &&
    typeof action.createdAt === 'string' &&
    typeof action.text === 'string' &&
    (action.status === 'pending' || action.status === 'approved' || action.status === 'rejected')
  );
}

function readActions(payload: unknown): ApprovalAction[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const { actions } = payload as { actions?: unknown };
  if (!Array.isArray(actions)) return null;
  return actions.filter(isAction);
}

function formatDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MidMarketApprovalsPanel() {
  const { t, lang } = useDashboardI18n();
  const copy = t.midmarket.approvals;
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    // setState здесь только после `await fetch`: синхронный setState в эффекте
    // даёт каскадный рендер (react-hooks/set-state-in-effect).
    const controller = new AbortController();

    const load = async () => {
      try {
        const response = await fetch('/api/dashboard/approvals', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        const actions = readActions(payload);
        setState(response.ok && actions ? { status: 'ready', actions } : { status: 'error' });
      } catch (fetchError) {
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return;
        setState({ status: 'error' });
      }
    };

    void load();
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setReloadKey((value) => value + 1);
  }, []);

  const decide = useCallback(
    async (action: ApprovalAction, decision: 'approve' | 'reject') => {
      setBusyId(action.id);
      setError('');
      try {
        const response = await fetch('/api/dashboard/approvals', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: action.id, decision }),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
              ? (payload as { error: string }).error
              : copy.failed;
          setError(message);
          return;
        }
        setDecisions((current) => ({
          ...current,
          [action.id]: decision === 'approve' ? 'approved' : 'rejected',
        }));
      } catch {
        setError(copy.failed);
      } finally {
        setBusyId(null);
      }
    },
    [copy.failed],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <h2 className="sr-only text-[15px]">{copy.title}</h2>
        <button
          type="button"
          onClick={reload}
          className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copy.retry}
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-agentos border border-agentos-down/40 bg-agentos-down/5 px-3 py-2 text-[12px] text-agentos-down">
          {error}
        </p>
      ) : null}

      {state.status === 'loading' ? (
        <p role="status" className="text-[12px] leading-[1.6] text-agentos-muted">
          {copy.loading}
        </p>
      ) : state.status === 'error' ? (
        <p role="alert" className="text-[12px] leading-[1.6] text-agentos-muted">
          {copy.error}
        </p>
      ) : state.actions.length === 0 ? (
        <Card className="px-4 py-4">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.emptyTitle}</p>
          <p className="mt-1 text-[12px] leading-[1.6] text-agentos-muted">{copy.emptyText}</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {state.actions.map((action) => {
            const decided = decisions[action.id];
            const busy = busyId === action.id;
            return (
              <Card key={action.id} className={cn('p-4', decided && 'opacity-70')}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                        {copy.actions[action.actionType]}
                      </span>
                      <span className="text-[11px] text-agentos-subtle">
                        {action.agentName || action.agentSlug || copy.agentFallback}
                      </span>
                      <span className="text-[11px] text-agentos-subtle">
                        · {formatDate(action.createdAt, locale)}
                      </span>
                    </div>
                    <pre className="mt-2 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-control bg-agentos-soft px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-agentos-graphite">
                      {action.text || copy.noText}
                    </pre>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {decided ? (
                      <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-muted">
                        {decided === 'approved' ? copy.approved : copy.rejected}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(action, 'approve')}
                          className="inline-flex h-8 items-center rounded-control bg-agentos-ink px-3 text-[11.5px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                        >
                          {copy.approve}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(action, 'reject')}
                          className="inline-flex h-8 items-center rounded-control border border-agentos-line px-3 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                        >
                          {copy.reject}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
