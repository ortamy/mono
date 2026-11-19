'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CircleAlert, Download } from 'lucide-react';

import {
  agentOpsExportHref,
  fetchAdminAgentOpsAgent,
  type AdminAgentOpsAgentResult,
} from '@/lib/admin/client';
import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';
import { Card } from '../ui';
import {
  Kpi,
  StatusPill,
  TierBadge,
  dateTimeLabel,
  latency,
  pct,
  shortTime,
  usdc,
} from './ui';

/**
 * Паспорт агента: всё, что мы знаем об одном вызывающем.
 *
 * Смысл экрана — не «ещё один график», а доказательства: какие поля агент
 * заявил, какой у них уровень доверия, какие маршруты он трогает и где
 * ломается. Поэтому claims и identity_key показаны текстом, а не спрятаны.
 */

export function AgentOpsPassport({
  active,
  days,
  projectSlug,
  agentKey,
  onBack,
}: {
  active: boolean;
  days: number;
  projectSlug: string;
  agentKey: string;
  onBack: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.agentops.passport;
  const panelCopy = t.agentops;

  const [result, setResult] = useState<AdminAgentOpsAgentResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    requestRef.current += 1;
    const requestId = requestRef.current;
    setLoading(true);
    setError('');

    const response = await fetchAdminAgentOpsAgent({
      days,
      ...(projectSlug ? { projectSlug } : {}),
      agentKey,
    });

    if (requestRef.current !== requestId) return;
    if (response.ok) setResult(response);
    else setError(response.error);
    setLoading(false);
  }, [days, projectSlug, agentKey]);

  useEffect(() => {
    if (!active) return;
    void load();
  }, [active, load]);

  const detail = result && result.ok ? result.agent.detail : null;
  const unavailable = result && result.ok && result.agent.source === 'unavailable';

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <ArrowLeft size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.back}
        </button>

        <a
          href={agentOpsExportHref({
            days,
            projectSlug: projectSlug || undefined,
            scope: 'events',
            agentKey,
          })}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Download size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.exportCsv}
        </a>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.errors.map(error)}
        </div>
      ) : null}

      {loading && !detail ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[74px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
            />
          ))}
        </div>
      ) : null}

      {unavailable ? (
        <Card className="mt-3 p-5">
          <p className="text-[13px] font-medium text-agentos-ink">{panelCopy.unavailable}</p>
          <p className="mt-1 text-[11.5px] text-agentos-subtle">{panelCopy.unavailableHint}</p>
        </Card>
      ) : null}

      {detail ? (
        <>
          <Card className="mt-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                    {detail.name}
                  </h3>
                  <TierBadge tier={detail.tier} copy={panelCopy} title={panelCopy.coverageHint} />
                  {detail.operator ? (
                    <span className="text-[10.5px] text-agentos-faint">{detail.operator}</span>
                  ) : null}
                  {detail.framework ? (
                    <span className="rounded-[4px] border border-agentos-line bg-agentos-bg px-1.5 py-[1px] text-[9.5px] text-agentos-subtle">
                      {detail.framework}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-[11.5px] text-agentos-muted">{copy.subtitle}</p>
              </div>
            </div>

            <dl className="mt-3 grid gap-x-4 gap-y-1 text-[10.5px] sm:grid-cols-2">
              <div className="flex gap-1.5">
                <dt className="text-agentos-subtle">{copy.identityKey}:</dt>
                <dd className="truncate font-mono text-agentos-graphite">
                  {detail.identityKey ?? '—'}
                </dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-agentos-subtle">{copy.firstSeen}:</dt>
                <dd className="text-agentos-graphite">{dateTimeLabel(detail.firstSeenAt, lang)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-agentos-subtle">{copy.lastSeen}:</dt>
                <dd className="text-agentos-graphite">{dateTimeLabel(detail.lastSeenAt, lang)}</dd>
              </div>
            </dl>

            {detail.key === '__unknown__' ? (
              <p className="mt-2 rounded-agentos border border-agentos-warn/30 bg-agentos-warn/5 px-3 py-2 text-[11px] leading-[1.5] text-agentos-warn">
                {copy.unknownHint}
              </p>
            ) : null}

            <div className="mt-3">
              <h4 className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.claims}
              </h4>
              {detail.claims.length === 0 ? (
                <p className="mt-1 text-[11px] text-agentos-faint">{copy.noClaims}</p>
              ) : (
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {detail.claims.map((claim) => (
                    <li
                      key={claim.field}
                      className="rounded-[4px] border border-agentos-line bg-agentos-bg px-2 py-1 text-[10px] text-agentos-graphite"
                    >
                      <span className="text-agentos-subtle">{claim.field}: </span>
                      <span className="font-mono">{claim.values.join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <Kpi label={panelCopy.calls} value={String(detail.calls)} />
            <Kpi label={panelCopy.successRate} value={pct(detail.successRatePct, lang)} />
            <Kpi
              label={panelCopy.errors}
              value={String(detail.errors)}
              tone={detail.errors > 0 ? 'down' : undefined}
            />
            <Kpi label={panelCopy.p95} value={latency(detail.p95Ms)} />
            <Kpi label={panelCopy.settled} value={usdc(detail.settledUsd, lang)} />
            <Kpi label={panelCopy.shareLabel} value={pct(detail.sharePct, lang)} />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card className="p-4">
              <h4 className="text-[13px] font-semibold text-agentos-ink">{copy.routesTitle}</h4>
              {detail.routes.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-agentos-subtle">{copy.routesEmpty}</p>
              ) : (
                <table className="mt-2 w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="text-[9.5px] uppercase tracking-[0.06em] text-agentos-faint">
                      <th className="py-1 font-medium">{panelCopy.requests.colRoute}</th>
                      <th className="py-1 text-right font-medium">{panelCopy.callsLabel}</th>
                      <th className="py-1 text-right font-medium">{panelCopy.errorsLabel}</th>
                      <th className="py-1 text-right font-medium">{panelCopy.latencyLabel}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.routes.map((route) => (
                      <tr key={`${route.method} ${route.route}`} className="border-t border-agentos-line">
                        <td className="max-w-[220px] truncate py-1.5 text-agentos-graphite" title={route.route}>
                          {route.method} {route.route}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-agentos-subtle">
                          {route.calls}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-agentos-subtle">
                          <span className={route.errors > 0 ? 'text-agentos-down' : undefined}>
                            {route.errors}
                          </span>
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-agentos-subtle">
                          {latency(route.p95Ms)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="p-4">
              <h4 className="text-[13px] font-semibold text-agentos-ink">
                {panelCopy.failuresTitle}
              </h4>
              {detail.failures.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-agentos-subtle">{panelCopy.failuresEmpty}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {detail.failures.map((failure) => (
                    <li key={failure.code}>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-agentos-graphite">
                          {failure.code}
                        </span>
                        <span className="shrink-0 tabular-nums text-agentos-subtle">
                          {failure.calls} · {pct(failure.sharePct, lang)}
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

          <Card className="mt-3 p-4">
            <h4 className="text-[13px] font-semibold text-agentos-ink">{copy.recentTitle}</h4>
            {detail.recent.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-agentos-subtle">{copy.recentEmpty}</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="text-[9.5px] uppercase tracking-[0.06em] text-agentos-faint">
                      <th className="py-1 font-medium">{panelCopy.colTime}</th>
                      <th className="py-1 font-medium">{panelCopy.colRoute}</th>
                      <th className="py-1 font-medium">{panelCopy.colStatus}</th>
                      <th className="hidden py-1 font-medium sm:table-cell">{panelCopy.colLatency}</th>
                      <th className="py-1 text-right font-medium">{panelCopy.colPayment}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.recent.map((row) => (
                      <tr key={row.id} className="border-t border-agentos-line">
                        <td className="whitespace-nowrap py-1.5 tabular-nums text-agentos-subtle">
                          {shortTime(row.occurredAt, lang)}
                        </td>
                        <td className="max-w-[220px] truncate py-1.5 text-agentos-graphite" title={row.route}>
                          {row.method} {row.route}
                        </td>
                        <td className="py-1.5">
                          <StatusPill code={row.statusCode} statusClass={row.statusClass} />
                        </td>
                        <td className="hidden whitespace-nowrap py-1.5 tabular-nums text-agentos-subtle sm:table-cell">
                          {latency(row.latencyMs)}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right tabular-nums text-agentos-subtle">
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
          </Card>
        </>
      ) : null}
    </div>
  );
}
