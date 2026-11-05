'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CircleDollarSign,
  FileText,
  Info,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

import type { AdminFinopsData } from '@/lib/finops/api-types';
import { FINOPS_BLOAT_MIN_SAMPLE } from '@/lib/finops/derive';
import {
  ADMIN_FINOPS_EN,
  ADMIN_FINOPS_RU,
  type AdminFinopsMessages,
} from '@/lib/admin-finops-i18n';
import { decideAdminAction, fetchAdminFinops } from '@/lib/admin/client';
import type { Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { formatCompact, formatNumber, formatPercent, KpiCard, Sparkline } from './metrics-ui';
import { Card } from './ui';

/**
 * Панель «FinOps» раздела `/admin/observability`.
 *
 * Контракт как у `pipeline-panel.tsx`: компонент монтируется вместе с
 * подтабами, но данные читает только когда вкладка реально открыта
 * (`active` становится `true`). Один запрос `GET /api/admin/finops` отдаёт
 * готовый снимок — панель ничего не досчитывает.
 *
 * Почему рядом с каждой суммой стоит покрытие: `cost_usd` пишется только у
 * успешных прогонов с `usage` и известной моделью. Сумма без знаменателя —
 * ложь, поэтому плитка «Покрытие» стоит в одном ряду с деньгами, а
 * непокрытые строки предупреждением над таблицами.
 *
 * График — ручной SVG из `Sparkline`: библиотек графиков в проекте нет.
 * Цвета — только токены `agentos.*`, обе темы переключаются переменными.
 */

const TOKEN_OPTIMIZER_RUN_URL = '/api/admin/agents/run';

const SECONDARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-small font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-wait disabled:opacity-60';

const PRIMARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-wait disabled:opacity-60';

const CHIP_CLASS =
  'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-meta font-medium';

/** Класс риска предложения: семантические токены, не HEX. */
const RISK_CLASS: Record<'low' | 'medium' | 'high', string> = {
  low: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  medium: 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn',
  high: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

const REPORT_STATUS_CLASS: Record<'pending' | 'approved', string> = {
  pending: 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn',
  approved: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
};

/**
 * USD с разумной точностью: расход агентов измеряется тысячными долями, и
 * `toFixed(2)` показал бы «$0.00» вместо реальной суммы.
 */
function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(6)}`;
}

/** День по Тбилиси — как в остальной админской аналитике. */
function formatDay(value: string, lang: Language): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ru-RU', {
    timeZone: 'Asia/Tbilisi',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
}

type SuggestionsCopy = AdminFinopsMessages['suggestions'];

export default function FinopsPanel({ active }: { active: boolean }) {
  const { lang } = useAdminI18n();
  const copy = lang === 'en' ? ADMIN_FINOPS_EN : ADMIN_FINOPS_RU;

  const [data, setData] = useState<AdminFinopsData | null>(null);
  // Стартуем в загрузке: панель монтируется скрытой, и промежуточного кадра с
  // «пусто» при первом открытии вкладки быть не должно.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** Первую загрузку делаем только при открытии вкладки. */
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<'generate' | 'approve' | null>(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const result = await fetchAdminFinops();
    if (result.ok) {
      setData(result.data);
      setError('');
    } else {
      setError(result.error || copy.errorFallback);
    }
  }, [copy.errorFallback]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    await reload();
    setLoading(false);
  }, [reload]);

  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;

    // setState — только после await: синхронный setState в эффекте запрещён
    // правилом react-hooks/set-state-in-effect.
    void fetchAdminFinops().then((result) => {
      if (cancelled) return;
      if (result.ok) setData(result.data);
      else setError(result.error || copy.errorFallback);
      setLoading(false);
      setLoaded(true);
    });

    return () => {
      cancelled = true;
    };
  }, [active, copy.errorFallback, loaded]);

  const generateReport = useCallback(async () => {
    const agent = data?.agent;
    if (!agent || busy) return;
    setBusy('generate');
    setActionError('');
    setNotice('');

    try {
      const response = await fetch(TOKEN_OPTIMIZER_RUN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId: agent.id }),
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || copy.report.runError);
      }
      setNotice(copy.report.generatedNotice);
      await reload();
    } catch (runError) {
      setActionError(runError instanceof Error ? runError.message : copy.report.runError);
    } finally {
      setBusy(null);
    }
  }, [busy, copy.report.generatedNotice, copy.report.runError, data?.agent, reload]);

  const approveReport = useCallback(
    async (draftId: string) => {
      if (busy) return;
      setBusy('approve');
      setActionError('');
      setNotice('');

      const result = await decideAdminAction(draftId, 'approve');
      if (!result.ok) {
        setActionError(result.error || copy.report.approveError);
        setBusy(null);
        return;
      }
      setNotice(copy.report.approvedNotice);
      await reload();
      setBusy(null);
    },
    [busy, copy.report.approvedNotice, copy.report.approveError, reload],
  );

  const dailyPoints = (data?.daily ?? []).map((row) => ({ date: row.day, value: row.totalUsd }));

  const report = data?.report ?? null;
  const totalUsd = data?.totals.totalUsd ?? 0;
  const pricedRuns = data?.totals.pricedRuns ?? 0;
  const perRunUsd = pricedRuns > 0 ? totalUsd / pricedRuns : null;
  const missingPriced = data ? Math.max(0, data.coverage.runs - data.coverage.priced) : 0;

  return (
    <section aria-labelledby="admin-heading-finops" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-finops"
            className="flex items-center gap-2 text-lead font-semibold text-agentos-ink"
          >
            <Receipt size={16} strokeWidth={1.8} aria-hidden="true" />
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-small text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className={SECONDARY_BUTTON_CLASS}
        >
          {loading ? (
            <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copy.refresh}
        </button>
      </div>

      {error ? (
        <Card>
          <p role="alert" className="px-4 py-3 text-caption text-agentos-down">
            {error}
          </p>
        </Card>
      ) : null}

      {!data && loading ? (
        <Card>
          <p className="px-4 py-6 text-center text-caption text-agentos-muted">{copy.loading}</p>
        </Card>
      ) : null}

      {data ? (
        <>
          {data.insufficientData ? (
            <Card>
              <p className="flex items-start gap-2 px-4 py-3 text-caption text-agentos-warn">
                <Info size={13} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                {copy.insufficientData}
              </p>
            </Card>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label={copy.kpi.total}
              value={formatUsd(totalUsd)}
              hint={copy.kpi.totalHint(data.coverage.priced, data.coverage.runs, data.windowDays)}
              icon={CircleDollarSign}
            />
            <KpiCard
              label={copy.kpi.perRun}
              value={perRunUsd === null ? copy.noData : formatUsd(perRunUsd)}
              hint={copy.kpi.perRunHint(pricedRuns)}
              icon={Receipt}
            />
            <KpiCard
              label={copy.kpi.tokens}
              value={`${formatCompact(data.totals.promptTokens, lang)} / ${formatCompact(data.totals.completionTokens, lang)}`}
              hint={copy.kpi.tokensHint}
              icon={ArrowLeftRight}
            />
            <KpiCard
              label={copy.kpi.coverage}
              value={`${formatNumber(data.coverage.priced, lang)} / ${formatNumber(data.coverage.runs, lang)}`}
              hint={copy.kpi.coverageHint(formatPercent(data.coverage.pricedPct, 1, lang))}
              icon={ShieldCheck}
            />
          </div>

          {missingPriced > 0 ? (
            <p className="flex items-start gap-1.5 text-meta text-agentos-warn">
              <Info size={12} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
              {copy.kpi.coverageWarning(missingPriced)}
            </p>
          ) : null}

          <Card className="px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-small font-medium text-agentos-ink">
                {copy.daily.title}
              </h3>
              <span className="text-meta text-agentos-subtle">{copy.daily.hint(data.windowDays)}</span>
            </div>
            <div className="mt-2">
              {dailyPoints.length === 0 ? (
                <p className="py-3 text-center text-caption text-agentos-subtle">{copy.daily.empty}</p>
              ) : (
                <Sparkline points={dailyPoints} label={copy.daily.aria} />
              )}
            </div>
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <div className="border-b border-agentos-line px-4 py-3">
                <h3 className="text-small font-medium text-agentos-ink">
                  {copy.agents.title}
                </h3>
                <p className="mt-0.5 text-meta text-agentos-subtle">
                  {copy.agents.hint}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-left text-caption">
                  <thead>
                    <tr className="border-b border-agentos-line text-eyebrow uppercase text-agentos-subtle">
                      <th scope="col" className="px-4 py-2 font-medium">
                        {copy.agents.thName}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        {copy.agents.thRuns}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        {copy.agents.thPriced}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        {copy.agents.thTotal}
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">
                        {copy.agents.thAvg}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topAgents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-3 text-agentos-subtle">
                          {copy.agents.empty}
                        </td>
                      </tr>
                    ) : null}
                    {data.topAgents.map((row) => (
                      <tr
                        key={row.agentId}
                        className="border-b border-agentos-line transition-colors last:border-0 hover:bg-agentos-soft"
                      >
                        <td className="max-w-[200px] truncate px-4 py-2 font-medium text-agentos-ink" title={row.name}>
                          {row.name}
                          <span className="ml-1.5 font-mono text-meta text-agentos-subtle">{row.slug}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-agentos-muted">
                          {formatNumber(row.runs, lang)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-agentos-muted">
                          {formatNumber(row.pricedRuns, lang)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-agentos-ink">
                          {formatUsd(row.totalUsd)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums text-agentos-muted">
                          {row.pricedRuns > 0 ? formatUsd(row.avgUsd) : copy.noData}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <div className="border-b border-agentos-line px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-small font-medium text-agentos-ink">
                    {copy.anomalies.title}
                  </h3>
                  <span className="text-meta tabular-nums text-agentos-subtle">
                    {copy.anomalies.count(data.anomalies.count)}
                  </span>
                </div>
                <p className="mt-0.5 text-meta text-agentos-subtle">
                  {copy.anomalies.baseline(
                    formatNumber(data.anomalies.median, lang),
                    formatNumber(data.anomalies.p95, lang),
                  )}
                  {' · '}
                  {copy.anomalies.thresholdLabel(formatNumber(data.anomalies.threshold, lang))}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] border-collapse text-left text-caption">
                  <thead>
                    <tr className="border-b border-agentos-line text-eyebrow uppercase text-agentos-subtle">
                      <th scope="col" className="px-4 py-2 font-medium">
                        {copy.anomalies.thDate}
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        {copy.anomalies.thAgent}
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        {copy.anomalies.thModel}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        {copy.anomalies.thPrompt}
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">
                        {copy.anomalies.thExcess}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.anomalies.rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-3 text-agentos-subtle">
                          {data.anomalies.insufficient
                            ? copy.anomalies.insufficient(FINOPS_BLOAT_MIN_SAMPLE)
                            : copy.anomalies.none}
                        </td>
                      </tr>
                    ) : null}
                    {data.anomalies.rows.map((row) => (
                      <tr
                        key={row.runId}
                        className="border-b border-agentos-line transition-colors last:border-0 hover:bg-agentos-soft"
                      >
                        <td className="whitespace-nowrap px-4 py-2 font-mono tabular-nums text-agentos-muted">
                          {formatDay(row.createdAt, lang)}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2 text-agentos-ink" title={row.agentName}>
                          {row.agentName}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2 font-mono text-meta text-agentos-subtle">
                          {row.model ?? copy.noData}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-agentos-ink">
                          {formatNumber(row.promptTokens, lang)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums text-agentos-warn">
                          {`+${formatNumber(row.excessTokens, lang)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card className="px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-small font-medium text-agentos-ink">
                {copy.suggestions.title}
              </h3>
              <span className="text-meta text-agentos-subtle">{copy.suggestions.hint}</span>
            </div>
            {data.suggestions.length === 0 ? (
              <p className="mt-2 text-caption text-agentos-subtle">{copy.suggestions.empty}</p>
            ) : (
              <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {data.suggestions.map((suggestion) => (
                  <SuggestionCard key={suggestion.id} suggestion={suggestion} copy={copy.suggestions} />
                ))}
              </div>
            )}
          </Card>

          <Card className="px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-small font-medium text-agentos-ink">
                {copy.blind.title}
              </h3>
              <span className="text-meta text-agentos-subtle">{copy.blind.hint}</span>
            </div>
            {data.notes.length === 0 ? (
              <p className="mt-2 text-caption text-agentos-subtle">{copy.blind.empty}</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {data.notes.map((note) => (
                  <li
                    key={note}
                    className="flex items-start gap-1.5 text-meta text-agentos-muted"
                  >
                    <Info size={11} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-small font-medium text-agentos-ink">
                <FileText size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.report.title}
              </h3>
              {report ? (
                <span className={cn(CHIP_CLASS, REPORT_STATUS_CLASS[report.status])}>
                  {copy.report.statuses[report.status]}
                </span>
              ) : null}
            </div>

            {report ? (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta tabular-nums text-agentos-subtle">
                  <span>{copy.report.created(formatDay(report.createdAt, lang))}</span>
                  <span>{copy.report.window(report.windowDays)}</span>
                  <span>{copy.report.total(formatUsd(report.totalUsd))}</span>
                  <span>{copy.report.anomalies(report.anomalyCount)}</span>
                  <span>{copy.report.suggestions(report.suggestionCount)}</span>
                </div>
                {report.text.trim().length === 0 ? (
                  <p className="mt-2 text-caption text-agentos-subtle">{copy.report.emptyText}</p>
                ) : (
                  <div className="mt-2 max-h-[340px] overflow-y-auto rounded-control border border-agentos-line bg-agentos-bg px-3 py-2">
                    <p className="whitespace-pre-wrap break-words text-caption text-agentos-muted">
                      {report.text}
                    </p>
                  </div>
                )}
                {report.status === 'pending' ? (
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                    <button
                      type="button"
                      onClick={() => void approveReport(report.draftId)}
                      disabled={busy !== null}
                      className={PRIMARY_BUTTON_CLASS}
                    >
                      {busy === 'approve' ? (
                        <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                      ) : null}
                      {busy === 'approve' ? copy.report.approving : copy.report.approve}
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <p className="mt-2 text-caption text-agentos-muted">{copy.report.none}</p>
                {data.agent === null ? (
                  <p className="mt-1 text-meta text-agentos-warn">{copy.report.noAgent}</p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => void generateReport()}
                    disabled={busy !== null || data.agent === null}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {busy === 'generate' ? (
                      <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText size={13} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {busy === 'generate' ? copy.report.generating : copy.report.generate}
                  </button>
                </div>
              </>
            )}

            {actionError ? (
              <p role="alert" className="mt-2 text-meta text-agentos-down">
                {actionError}
              </p>
            ) : null}
            {notice ? (
              <p className="mt-2 text-meta text-agentos-upText">{notice}</p>
            ) : null}
          </Card>

          <p className="text-meta text-agentos-subtle">{copy.footNote}</p>
        </>
      ) : null}
    </section>
  );
}

/** Карточка предложения: действие прижато к низу (`mt-auto pt-3`). */
function SuggestionCard({
  suggestion,
  copy,
}: {
  suggestion: AdminFinopsData['suggestions'][number];
  copy: SuggestionsCopy;
}) {
  return (
    <article className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
      <p className="text-small font-medium text-agentos-ink">{suggestion.title}</p>
      <p className="mt-1 text-caption text-agentos-muted">{suggestion.detail}</p>
      <p className="mt-1.5 text-meta text-agentos-subtle">
        <span className="font-medium">{copy.evidence}: </span>
        {suggestion.evidence}
      </p>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
        <span className={cn(CHIP_CLASS, RISK_CLASS[suggestion.risk])}>
          {copy.risks[suggestion.risk]}
        </span>
        {typeof suggestion.estimatedSavingsUsdPerMonth === 'number' ? (
          <span
            className={cn(
              CHIP_CLASS,
              'border-agentos-line bg-agentos-soft text-agentos-muted tabular-nums',
            )}
            title={copy.estimate}
          >
            {copy.estimate} · {copy.savings(formatUsd(suggestion.estimatedSavingsUsdPerMonth))}
          </span>
        ) : null}
      </div>
    </article>
  );
}
