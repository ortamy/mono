'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Bot, CircleAlert, Download, FileText, RefreshCw } from 'lucide-react';

import type { AgentOpsAdminOverview, AgentOpsTopAgent } from '@/lib/admin/agentops';
import { agentOpsExportHref, fetchAdminAgentOps } from '@/lib/admin/client';
import type { AdminAgentOpsMessages } from '@/lib/admin-agentops-i18n';
import type { Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { formatNumber } from './metrics-ui';
import { ThinkingOrb } from './ThinkingOrb';
import { AgentOpsPassport } from './agentops/passport';
import { AgentOpsRequests } from './agentops/requests';
import {
  Kpi,
  StatusPill,
  TierBadge,
  dayLabel,
  latency,
  pct,
  shortTime,
  usdc,
} from './agentops/ui';
import { Card } from './ui';

/**
 * Вкладка «AgentOps»: дашборд B2A поверх `agentops_events` (миграции 130/131).
 *
 * Зачем отдельная вкладка, а не блок на «Обзоре»: это экран расследования.
 * Владелец приходит сюда с вопросом «кто сломался и почему», поэтому здесь
 * есть разрезы по агентам, причинам отказа и последним запросам, а не только
 * три KPI.
 *
 * Данные грузятся лениво: пока вкладка не открыта, запрос не уходит (тяжёлый
 * агрегат не нужен при заходе на «Лиды»). Тип DTO импортируется через
 * `import type` — серверный модуль с Supabase в клиентский бандл не попадает.
 */

/** Периоды панели. Сервер принимает только эти три значения. */
const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

function TopAgentRow({
  agent,
  rank,
  copy,
  lang,
  onOpen,
}: {
  agent: AgentOpsTopAgent;
  rank: number;
  copy: AdminAgentOpsMessages;
  lang: Language;
  onOpen: (key: string) => void;
}) {
  const name = agent.key === '__unknown__' ? copy.unknownAgent : agent.name;

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-agentos-line py-2 first:border-t-0 first:pt-0">
      <span className="w-4 shrink-0 text-[10.5px] tabular-nums text-agentos-faint">{rank}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpen(agent.key)}
            className="max-w-full truncate text-left text-[12.5px] font-medium text-agentos-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            title={copy.passport.title}
          >
            {name}
          </button>
          <TierBadge tier={agent.tier} copy={copy} title={copy.coverageHint} />
          {agent.operator ? (
            <span className="truncate text-[10px] text-agentos-faint">{agent.operator}</span>
          ) : null}
        </span>
        <span className="mt-1 flex items-center gap-2">
          <span className="h-1.5 min-w-[40px] flex-1 overflow-hidden rounded-full bg-agentos-soft">
            <span
              className="block h-full rounded-full bg-agentos-ink/70"
              style={{ width: `${Math.max(2, agent.sharePct)}%` }}
            />
          </span>
          <span className="shrink-0 text-[10px] tabular-nums text-agentos-subtle">
            {pct(agent.sharePct, lang)}
          </span>
        </span>
      </span>
      <span className="shrink-0 text-right text-[10.5px] tabular-nums text-agentos-subtle">
        <span className="block text-agentos-ink">{formatNumber(agent.calls, lang)}</span>
        <span>{copy.callsLabel}</span>
      </span>
      <span className="w-[64px] shrink-0 text-right text-[10.5px] tabular-nums text-agentos-subtle">
        <span className={cn('block', agent.errors > 0 ? 'text-agentos-down' : 'text-agentos-ink')}>
          {formatNumber(agent.errors, lang)}
        </span>
        <span>{copy.errorsLabel}</span>
      </span>
      <span className="hidden w-[56px] shrink-0 text-right text-[10.5px] tabular-nums text-agentos-subtle sm:block">
        <span className="block text-agentos-ink">{latency(agent.p95Ms)}</span>
        <span>{copy.latencyLabel}</span>
      </span>
      <span className="w-[64px] shrink-0 text-right text-[10.5px] tabular-nums text-agentos-subtle">
        <span className="block text-agentos-ink">{usdc(agent.settledUsd, lang)}</span>
        <span>{copy.revenueLabel}</span>
      </span>
    </li>
  );
}

export function AgentOpsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const copy = t.agentops;

  const [days, setDays] = useState<Period>(30);
  const [projectSlug, setProjectSlug] = useState('');
  const [view, setView] = useState<'overview' | 'requests' | 'agent'>('overview');
  const [agentKey, setAgentKey] = useState('');
  const [overview, setOverview] = useState<AgentOpsAdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(
    async (daysValue: Period, slug: string, mode: 'initial' | 'refresh') => {
      requestRef.current += 1;
      const requestId = requestRef.current;

      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setError('');

      const result = await fetchAdminAgentOps({
        days: daysValue,
        ...(slug ? { projectSlug: slug } : {}),
      });

      // Пока летел запрос, период могли переключить: старый ответ не должен
      // перебить свежий.
      if (requestRef.current !== requestId) return;

      if (result.ok) {
        setOverview(result.overview);
        loadedRef.current = true;
      } else {
        setError(result.error);
      }

      setLoading(false);
      setRefreshing(false);
    },
    [],
  );

  useEffect(() => {
    if (!active) return;
    void load(days, projectSlug, loadedRef.current ? 'refresh' : 'initial');
  }, [active, days, projectSlug, load]);

  const data = overview;
  const totals = data?.totals;
  const firstLoad = loading && !data;
  const unavailable = data?.source === 'unavailable';
  const empty = Boolean(data) && !unavailable && (totals?.calls ?? 0) === 0;
  const dailyMax = Math.max(1, ...(data?.daily.map((point) => point.calls) ?? [1]));

  return (
    <section aria-labelledby="admin-heading-agentops">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-agentops"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && data.projects.length > 0 ? (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
              <span>{copy.projectLabel}</span>
              <select
                value={projectSlug || data.project?.slug || ''}
                onChange={(event) => setProjectSlug(event.target.value)}
                className="h-8 max-w-[180px] rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {data.projects.map((project) => (
                  <option key={project.id} value={project.slug}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div
            role="group"
            aria-label={copy.periodAria}
            className="inline-flex items-center gap-0.5 rounded-control border border-agentos-line bg-agentos-card p-0.5"
          >
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                onClick={() => setDays(value)}
                className={cn(
                  'inline-flex h-7 items-center whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  days === value
                    ? 'bg-agentos-soft text-agentos-ink'
                    : 'text-agentos-muted hover:text-agentos-ink',
                )}
              >
                {value === 7 ? copy.period7 : value === 30 ? copy.period30 : copy.period90}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void load(days, projectSlug, data ? 'refresh' : 'initial')}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label={copy.heading}
          className="inline-flex items-center gap-0.5 rounded-control border border-agentos-line bg-agentos-card p-0.5"
        >
          {(['overview', 'requests'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={view === tab}
              onClick={() => setView(tab)}
              className={cn(
                'inline-flex h-7 items-center whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                view === tab
                  ? 'bg-agentos-soft text-agentos-ink'
                  : 'text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {tab === 'overview' ? copy.overviewTab : copy.requestsTab}
            </button>
          ))}
        </div>

        <a
          href={agentOpsExportHref({
            days,
            projectSlug: projectSlug || data?.project?.slug,
            scope: 'summary',
          })}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Download size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.exportSummary}
        </a>

        <a
          href={`/admin/print/agentops/?days=${days}${
            projectSlug || data?.project?.slug
              ? `&project=${encodeURIComponent(projectSlug || data?.project?.slug || '')}`
              : ''
          }`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <FileText size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.pdfReport}
        </a>
      </div>

      {view === 'overview' ? (
        <>
      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.errors.map(error)}
        </div>
      ) : null}

      {firstLoad ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[74px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
            />
          ))}
        </div>
      ) : null}

      {!firstLoad && unavailable ? (
        <Card className="mt-4 p-5">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.unavailable}</p>
          <p className="mt-1 text-[11.5px] leading-[1.55] text-agentos-subtle">
            {copy.unavailableHint}
          </p>
        </Card>
      ) : null}

      {!firstLoad && empty ? (
        <Card className="mt-4 p-5">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.empty}</p>
          <p className="mt-1 max-w-[560px] text-[11.5px] leading-[1.55] text-agentos-subtle">
            {copy.emptyHint}
          </p>
        </Card>
      ) : null}

      {!firstLoad && data && !unavailable && !empty && totals ? (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <Kpi label={copy.calls} value={formatNumber(totals.calls, lang)} />
            <Kpi value={pct(totals.successRatePct, lang)} label={copy.successRate} />
            <Kpi
              value={formatNumber(totals.errors, lang)}
              label={copy.errors}
              tone={totals.errors > 0 ? 'down' : undefined}
            />
            <Kpi value={latency(totals.p95Ms)} label={copy.p95} />
            <Kpi value={usdc(totals.settledUsd, lang)} label={copy.settled} />
            <Kpi
              value={formatNumber(totals.uniqueAgents, lang)}
              label={copy.uniqueAgents}
              hint={`${copy.identityCoverage}: ${pct(totals.identityCoveragePct, lang)}`}
            />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-5">
            <Card className="p-4 lg:col-span-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-agentos-ink">{copy.dailyTitle}</h3>
                  <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{copy.dailySubtitle}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-[10px] text-agentos-subtle">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
                    {copy.successLegend}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-agentos-down/70" aria-hidden="true" />
                    {copy.errorLegend}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-end gap-1" style={{ height: 132 }} aria-hidden="true">
                {data.daily.map((point) => {
                  const heightPct = Math.max(2, (point.calls / dailyMax) * 100);
                  const errorPct = point.calls > 0 ? (point.errors / point.calls) * 100 : 0;
                  return (
                    <div
                      key={point.date}
                      className="flex min-w-0 flex-1 flex-col justify-end"
                      title={`${point.date}: ${point.calls} / ${point.errors}`}
                    >
                      <div
                        className="overflow-hidden rounded-[2px] bg-agentos-soft"
                        style={{ height: `${heightPct}%` }}
                      >
                        <div
                          className="w-full bg-agentos-down/70"
                          style={{ height: `${errorPct}%` }}
                        />
                        <div
                          className="w-full bg-agentos-ink/80"
                          style={{ height: `${100 - errorPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex justify-between border-t border-agentos-line pt-2 text-[10px] text-agentos-faint">
                <span>{data.daily.length > 0 ? dayLabel(data.daily[0].date, lang) : ''}</span>
                <span>
                  {data.daily.length > 0 ? dayLabel(data.daily[data.daily.length - 1].date, lang) : ''}
                </span>
              </div>
            </Card>

            <Card className="p-4 lg:col-span-2">
              <h3 className="text-[13px] font-semibold text-agentos-ink">{copy.failuresTitle}</h3>
              <p className="mt-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {copy.failuresSubtitle}
              </p>
              {data.failures.length === 0 ? (
                <p className="mt-3 text-[11.5px] text-agentos-subtle">{copy.failuresEmpty}</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {data.failures.map((failure) => (
                    <li key={failure.code}>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-agentos-graphite">
                          {failure.code}
                        </span>
                        <span className="shrink-0 tabular-nums text-agentos-subtle">
                          {formatNumber(failure.calls, lang)} · {pct(failure.sharePct, lang)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                        <div
                          className="h-full rounded-full bg-agentos-down/70"
                          style={{ width: `${Math.max(2, failure.sharePct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="text-[13px] font-semibold text-agentos-ink">{copy.agentsTitle}</h3>
              <p className="mt-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {copy.agentsSubtitle}
              </p>
              {data.topAgents.length === 0 ? (
                <p className="mt-3 text-[11.5px] text-agentos-subtle">{copy.agentsEmpty}</p>
              ) : (
                <ul className="mt-3">
                  {data.topAgents.map((agent, index) => (
                    <TopAgentRow
                      key={agent.key}
                      agent={agent}
                      rank={index + 1}
                      copy={copy}
                      lang={lang}
                      onOpen={(key) => {
                        setAgentKey(key);
                        setView('agent');
                      }}
                    />
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <h3 className="text-[13px] font-semibold text-agentos-ink">{copy.recentTitle}</h3>
              <p className="mt-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {copy.recentSubtitle}
              </p>
              {data.recent.length === 0 ? (
                <p className="mt-3 text-[11.5px] text-agentos-subtle">{copy.recentEmpty}</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[420px] border-collapse text-left text-[11px]">
                    <thead>
                      <tr className="text-[9.5px] uppercase tracking-[0.06em] text-agentos-faint">
                        <th className="py-1 font-medium">{copy.colTime}</th>
                        <th className="py-1 font-medium">{copy.colRoute}</th>
                        <th className="py-1 font-medium">{copy.colStatus}</th>
                        <th className="py-1 font-medium">{copy.colAgent}</th>
                        <th className="hidden py-1 font-medium sm:table-cell">{copy.colLatency}</th>
                        <th className="py-1 text-right font-medium">{copy.colPayment}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent.map((row) => (
                        <tr key={row.id} className="border-t border-agentos-line">
                          <td className="whitespace-nowrap py-1.5 tabular-nums text-agentos-subtle">
                            {shortTime(row.occurredAt, lang)}
                          </td>
                          <td className="max-w-[150px] truncate py-1.5 text-agentos-graphite" title={row.route}>
                            {row.method} {row.route}
                          </td>
                          <td className="py-1.5">
                            <StatusPill code={row.statusCode} statusClass={row.statusClass} />
                          </td>
                          <td className="max-w-[130px] truncate py-1.5 text-agentos-graphite" title={row.agentName}>
                            <span className="inline-flex items-center gap-1">
                              <Bot size={10} strokeWidth={1.8} aria-hidden="true" className="shrink-0 text-agentos-faint" />
                              {row.agentName}
                            </span>
                          </td>
                          <td className="hidden whitespace-nowrap py-1.5 tabular-nums text-agentos-subtle sm:table-cell">
                            {latency(row.latencyMs)}
                          </td>
                          <td className="whitespace-nowrap py-1.5 text-right tabular-nums text-agentos-subtle">
                            {row.paymentStatus === 'settled'
                              ? `${usdc(row.amountUsd ?? 0, lang)} USDC`
                              : row.paymentStatus === 'required'
                                ? copy.paymentRequired
                                : row.paymentStatus === 'failed'
                                  ? copy.paymentFailed
                                  : copy.paymentNone}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-agentos-faint">
            <span className="inline-flex items-center gap-1">
              <Activity size={10} strokeWidth={1.8} aria-hidden="true" />
              {copy.updated(shortTime(data.generatedAt, lang))}
            </span>
            <span>
              {copy.identityCoverage}: {pct(totals.identityCoveragePct, lang)}
            </span>
            <span>{copy.coverageHint}</span>
            {data.truncated ? <span className="text-agentos-warn">{copy.truncated}</span> : null}
          </p>
        </>
      ) : null}
        </>
      ) : null}

      {view === 'requests' ? (
        <AgentOpsRequests
          active={active}
          days={days}
          projectSlug={projectSlug || data?.project?.slug || ''}
          onOpenAgent={(key) => {
            setAgentKey(key);
            setView('agent');
          }}
        />
      ) : null}

      {view === 'agent' && agentKey ? (
        <AgentOpsPassport
          active={active}
          days={days}
          projectSlug={projectSlug || data?.project?.slug || ''}
          agentKey={agentKey}
          onBack={() => setView('overview')}
        />
      ) : null}
    </section>
  );
}
