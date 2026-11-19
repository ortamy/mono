'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, CircleAlert, Download, Filter, RefreshCw } from 'lucide-react';

import {
  agentOpsExportHref,
  fetchAdminAgentOpsRequests,
  type AdminAgentOpsRequestsResult,
} from '@/lib/admin/client';
import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';
import { Card } from '../ui';
import { StatusPill, latency, shortTime, usdc } from './ui';

/**
 * «Запросы» — лог вызовов с фильтрами (Phase 2).
 *
 * Данные и фацеты приходят одним ответом: выпадающие списки должны показывать
 * только те значения, которые реально есть в окне, иначе фильтр ведёт в пустоту.
 *
 * Пагинация — `offset/limit`, а не «загрузить всё»: при объёме событий браузер
 * не должен получать 20 000 строк ради одного экрана.
 */

const PAGE_SIZE = 25;

export function AgentOpsRequests({
  active,
  days,
  projectSlug,
  onOpenAgent,
}: {
  active: boolean;
  days: number;
  projectSlug: string;
  onOpenAgent: (key: string) => void;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.agentops.requests;
  const panelCopy = t.agentops;

  const [agentKey, setAgentKey] = useState('');
  const [statusClass, setStatusClass] = useState('');
  const [declineCode, setDeclineCode] = useState('');
  const [routeDraft, setRouteDraft] = useState('');
  const [route, setRoute] = useState('');
  const [offset, setOffset] = useState(0);

  const [result, setResult] = useState<AdminAgentOpsRequestsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      requestRef.current += 1;
      const requestId = requestRef.current;
      if (mode === 'initial') setLoading(true);
      setError('');

      const response = await fetchAdminAgentOpsRequests({
        days,
        ...(projectSlug ? { projectSlug } : {}),
        ...(agentKey ? { agentKey } : {}),
        ...(statusClass ? { statusClass } : {}),
        ...(declineCode ? { declineCode } : {}),
        ...(route ? { route } : {}),
        offset,
        limit: PAGE_SIZE,
      });

      if (requestRef.current !== requestId) return;
      if (response.ok) {
        setResult(response);
        loadedRef.current = true;
      } else {
        setError(response.error);
      }
      setLoading(false);
    },
    [days, projectSlug, agentKey, statusClass, declineCode, route, offset],
  );

  useEffect(() => {
    if (!active) return;
    void load(loadedRef.current ? 'refresh' : 'initial');
  }, [active, load]);

  const page = result && result.ok ? result.page : null;
  const filters = page?.filters;
  const rows = page?.rows ?? [];
  const total = page?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < total;

  const reset = () => {
    setAgentKey('');
    setStatusClass('');
    setDeclineCode('');
    setRouteDraft('');
    setRoute('');
    setOffset(0);
  };

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {copy.title}
          </h3>
          <p className="mt-0.5 text-[11.5px] text-agentos-muted">{copy.subtitle}</p>
        </div>
        <a
          href={agentOpsExportHref({
            days,
            projectSlug: projectSlug || undefined,
            scope: 'events',
            agentKey: agentKey || undefined,
            statusClass: statusClass || undefined,
            declineCode: declineCode || undefined,
            route: route || undefined,
          })}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Download size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.exportCsv}
        </a>
      </div>

      <Card className="mt-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[140px] flex-col gap-1 text-[10px] text-agentos-subtle">
            <span className="inline-flex items-center gap-1">
              <Filter size={10} strokeWidth={1.8} aria-hidden="true" />
              {copy.filterAgent}
            </span>
            <select
              value={agentKey}
              onChange={(event) => {
                setAgentKey(event.target.value);
                setOffset(0);
              }}
              className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <option value="">{copy.allAgents}</option>
              {(filters?.agents ?? []).map((agent) => (
                <option key={agent.key} value={agent.key}>
                  {agent.name} · {agent.calls}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-[110px] flex-col gap-1 text-[10px] text-agentos-subtle">
            <span>{copy.filterStatus}</span>
            <select
              value={statusClass}
              onChange={(event) => {
                setStatusClass(event.target.value);
                setOffset(0);
              }}
              className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <option value="">{copy.allStatuses}</option>
              {(filters?.statusClasses ?? []).map((status) => (
                <option key={status.value} value={status.value}>
                  {status.value} · {status.calls}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-[150px] flex-col gap-1 text-[10px] text-agentos-subtle">
            <span>{copy.filterDecline}</span>
            <select
              value={declineCode}
              onChange={(event) => {
                setDeclineCode(event.target.value);
                setOffset(0);
              }}
              className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <option value="">{copy.allDeclines}</option>
              {(filters?.declineCodes ?? []).map((code) => (
                <option key={code.value} value={code.value}>
                  {code.value} · {code.calls}
                </option>
              ))}
            </select>
          </label>

          <form
            className="flex min-w-[200px] flex-1 items-end gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              setRoute(routeDraft.trim());
              setOffset(0);
            }}
          >
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[10px] text-agentos-subtle">
              <span>{copy.filterRoute}</span>
              <input
                value={routeDraft}
                onChange={(event) => setRouteDraft(event.target.value)}
                placeholder={copy.routePlaceholder}
                className="h-8 min-w-0 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink placeholder:text-agentos-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink"
            >
              {copy.apply}
            </button>
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink"
            >
              <RefreshCw size={11} strokeWidth={1.8} aria-hidden="true" className="mr-1" />
              {copy.reset}
            </button>
          </form>
        </div>
      </Card>

      {error ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.errors.map(error)}
        </div>
      ) : null}

      {page && page.source === 'unavailable' ? (
        <Card className="mt-3 p-5">
          <p className="text-[13px] font-medium text-agentos-ink">{panelCopy.unavailable}</p>
          <p className="mt-1 text-[11.5px] text-agentos-subtle">{panelCopy.unavailableHint}</p>
        </Card>
      ) : null}

      {page && page.source !== 'unavailable' ? (
        <Card className="mt-3 p-0">
          {loading && rows.length === 0 ? (
            <p className="p-5 text-[11.5px] text-agentos-subtle">{copy.loading}</p>
          ) : rows.length === 0 ? (
            <p className="p-5 text-[11.5px] text-agentos-subtle">{copy.empty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
                <thead>
                  <tr className="text-[9.5px] uppercase tracking-[0.06em] text-agentos-faint">
                    <th className="px-3 py-2 font-medium">{copy.colTime}</th>
                    <th className="px-3 py-2 font-medium">{copy.colRoute}</th>
                    <th className="px-3 py-2 font-medium">{copy.colStatus}</th>
                    <th className="px-3 py-2 font-medium">{copy.colAgent}</th>
                    <th className="hidden px-3 py-2 font-medium sm:table-cell">{copy.colLatency}</th>
                    <th className="px-3 py-2 text-right font-medium">{copy.colPayment}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-agentos-line">
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-agentos-subtle">
                        {shortTime(row.occurredAt, lang)}
                      </td>
                      <td className="max-w-[240px] truncate px-3 py-1.5 text-agentos-graphite" title={row.route}>
                        {row.method} {row.route}
                      </td>
                      <td className="px-3 py-1.5">
                        <StatusPill code={row.statusCode} statusClass={row.statusClass} />
                      </td>
                      <td className="max-w-[170px] px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenAgent(row.agentKey)}
                          className="inline-flex max-w-full items-center gap-1 truncate text-left text-agentos-graphite underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                          title={panelCopy.passport.title}
                        >
                          <Bot size={10} strokeWidth={1.8} aria-hidden="true" className="shrink-0 text-agentos-faint" />
                          {row.agentName}
                        </button>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-1.5 tabular-nums text-agentos-subtle sm:table-cell">
                        {latency(row.latencyMs)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-agentos-subtle">
                        {row.paymentStatus === 'settled'
                          ? `${usdc(row.amountUsd ?? 0, lang)} USDC`
                          : row.paymentStatus === 'required'
                            ? panelCopy.paymentRequired
                            : row.paymentStatus === 'failed'
                              ? panelCopy.paymentFailed
                              : panelCopy.paymentNone}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-3 py-2 text-[10.5px] text-agentos-subtle">
            <span className="tabular-nums">
              {loading ? <ThinkingOrb state="working" size={20} label="Загрузка" decorative /> : null}
              {copy.pageOf(from, to, total)}
            </span>
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canPrev || loading}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink disabled:opacity-50"
              >
                {copy.prev}
              </button>
              <button
                type="button"
                disabled={!canNext || loading}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink disabled:opacity-50"
              >
                {copy.next}
              </button>
            </span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
