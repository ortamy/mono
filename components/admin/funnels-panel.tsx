'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleHelp,
  CircleSlash,
  Loader2,
  RefreshCw,
} from 'lucide-react';

import type {
  FunnelId,
  FunnelInsight,
  FunnelSnapshot,
  FunnelStageView,
  FunnelsReport,
  FunnelWindow,
  HealthStatus,
  InsightSeverity,
} from '@/lib/admin/funnels/types';
import { ADMIN_FUNNELS_EN, ADMIN_FUNNELS_RU, type FunnelsCopy } from '@/lib/admin-funnels-i18n';
import { fetchAdminFunnels, fulfillAeoSession } from '@/lib/admin/client';
import type { Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';

import { useAdminI18n } from './i18n';
import { formatMoney, formatNumber, formatPercent } from './metrics-ui';

/**
 * Панель «Воронки».
 *
 * Читающий экран, а не доска: этапы — агрегат когорты, карточка человека живёт
 * в «Заявках» и «Проектах». Поэтому здесь нет drag-and-drop: перетаскивание
 * означало бы ручную запись денежного факта, который пишут вебхук и сверка.
 *
 * Данные — один GET `/api/admin/funnels`: сервер уже посчитал этапы, деньги,
 * узкие места и здоровье. Панель не делает собственных запросов к таблицам и не
 * знает про Supabase.
 *
 * Единственное действие раздела — «Отметить» на оплаченном AEO-счёте: отметка
 * живёт в БД (`fulfilled_at`) и попадает в журнал действий (`admin_actions`).
 */

const HEALTH_TONE: Record<HealthStatus, { dot: string; text: string }> = {
  ok: { dot: 'bg-agentos-upText', text: 'text-agentos-upText' },
  warn: { dot: 'bg-agentos-graphite', text: 'text-agentos-graphite' },
  down: { dot: 'bg-agentos-down', text: 'text-agentos-down' },
  unknown: { dot: 'bg-agentos-faint', text: 'text-agentos-subtle' },
};

const SEVERITY_TONE: Record<InsightSeverity, { icon: typeof CircleAlert; text: string }> = {
  critical: { icon: CircleAlert, text: 'text-agentos-down' },
  warning: { icon: CircleAlert, text: 'text-agentos-graphite' },
  info: { icon: CircleHelp, text: 'text-agentos-subtle' },
};

const ACTION_HREF: Record<FunnelInsight['actionTab'], string> = {
  funnels: '/admin/?tab=funnels',
  payments: '/admin/?tab=payments',
  leads: '/admin/?tab=leads',
  projects: '/admin/?tab=projects',
  agents: '/admin/?tab=agents',
};

function formatHours(hours: number, lang: Language): string {
  return lang === 'en' ? `${Math.round(hours)}h` : `${Math.round(hours)} ч`;
}

function formatWhen(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso.slice(0, 16);
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function StageRow({
  copy,
  lang,
  stage,
  index,
  hasData,
}: {
  copy: FunnelsCopy;
  lang: Language;
  stage: FunnelStageView;
  index: number;
  hasData: boolean;
}) {
  const label = copy.stageLabels[stage.id] ?? stage.id;
  const width = hasData ? Math.max(2, Math.min(100, stage.sharePct)) : 0;

  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-agentos-line text-[9px] tabular-nums text-agentos-subtle">
            {index + 1}
          </span>
          <span className="truncate text-[12px] font-medium text-agentos-graphite">{label}</span>
          {stage.notTracked ? (
            <span className="shrink-0 rounded-full border border-agentos-line px-1.5 py-0.5 text-[9px] text-agentos-subtle">
              {copy.stage.notTracked}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-agentos-subtle">
          {hasData ? (
            <>
              {formatNumber(stage.count, lang)}{' '}
              <span className="text-agentos-faint">· {formatPercent(stage.sharePct, 1, lang)}</span>
            </>
          ) : (
            <span className="text-agentos-faint">{copy.noData}</span>
          )}
        </span>
      </div>

      {hasData ? (
        <div className="ml-6 mt-1.5 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
          <div
            className={cn('h-full rounded-full', index === 0 ? 'bg-agentos-ink' : 'bg-agentos-graphite')}
            style={{ width: `${width}%` }}
          />
        </div>
      ) : null}

      <div className="ml-6 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-agentos-subtle">
        {!hasData ? null : stage.lossCount === null ? (
          <span>{copy.stage.start}</span>
        ) : stage.lossCount === 0 ? (
          <span>{copy.stage.noLoss}</span>
        ) : (
          <span className="text-agentos-down">
            {copy.stage.loss(
              formatNumber(stage.lossCount, lang),
              formatPercent(stage.lossPct ?? 0, 1, lang),
            )}
          </span>
        )}
        {hasData && stage.medianHours !== null ? (
          <span>· {copy.stage.median(formatHours(stage.medianHours, lang))}</span>
        ) : null}
        {hasData && stage.stuck > 0 ? (
          <span className="text-agentos-graphite">· {copy.stage.stuck(formatNumber(stage.stuck, lang))}</span>
        ) : null}
        {hasData && stage.moneyUsd !== null && stage.moneyUsd > 0 ? (
          <span className="tabular-nums">· {formatMoney(stage.moneyUsd, 'USD', lang)}</span>
        ) : null}
      </div>
    </li>
  );
}

function HealthRow({ copy, check }: { copy: FunnelsCopy; check: FunnelSnapshot['health'][number] }) {
  const tone = HEALTH_TONE[check.status];
  const reason = copy.health.reasons[check.reason];
  const reasonText = typeof reason === 'function' ? reason(check.params) : reason;
  return (
    <li className="flex items-start gap-2 py-1.5">
      <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[11px] font-medium text-agentos-graphite">
            {copy.health.checks[check.id]}
          </span>
          <span className={cn('text-[10px] uppercase tracking-wide', tone.text)}>
            {copy.health.statuses[check.status]}
          </span>
        </span>
        <span className="mt-0.5 block text-[10px] leading-relaxed text-agentos-subtle">
          {reasonText ?? check.reason}
        </span>
      </span>
    </li>
  );
}

function InsightRow({
  copy,
  insight,
  lang,
  onNavigate,
  showAction,
}: {
  copy: FunnelsCopy;
  insight: FunnelInsight;
  lang: Language;
  onNavigate: (href: string) => void;
  showAction: boolean;
}) {
  const tone = SEVERITY_TONE[insight.severity];
  const Icon = tone.icon;
  const text = copy.insights.codes[insight.code];

  return (
    <li className="flex items-start gap-2 border-t border-agentos-line py-2 first:border-t-0 first:pt-0">
      <Icon size={14} strokeWidth={1.8} className={cn('mt-0.5 shrink-0', tone.text)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] leading-relaxed text-agentos-graphite">
          {text ? text(insight.params) : insight.code}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-agentos-subtle">
          <span className={cn('uppercase tracking-wide', tone.text)}>
            {copy.insights.severities[insight.severity]}
          </span>
          {insight.moneyUsd !== null && insight.moneyUsd > 0 ? (
            <span className="tabular-nums">{formatMoney(insight.moneyUsd, 'USD', lang)}</span>
          ) : null}
          {showAction ? (
            <button
              type="button"
              onClick={() => onNavigate(ACTION_HREF[insight.actionTab])}
              className="inline-flex items-center gap-1 whitespace-nowrap text-agentos-graphite underline decoration-agentos-line underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {copy.insights.actions[insight.actionTab] ?? copy.card.open}
              <ArrowRight size={10} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </p>
      </div>
    </li>
  );
}

export default function FunnelsPanel({ active = true }: { active?: boolean }) {
  const { lang } = useAdminI18n();
  const copy = lang === 'en' ? ADMIN_FUNNELS_EN : ADMIN_FUNNELS_RU;
  const router = useRouter();

  const [windowDays, setWindowDays] = useState<FunnelWindow>(30);
  const [report, setReport] = useState<FunnelsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedId, setSelectedId] = useState<FunnelId | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markError, setMarkError] = useState('');

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    setLoading(true);
    setError('');
    fetchAdminFunnels(windowDays).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setReport(result.report);
        setSelectedId((current) => current ?? result.report.funnels[0]?.id ?? null);
      } else {
        setError(result.error);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [active, windowDays, reloadToken]);

  const selected = useMemo(
    () => (selectedId ? report?.funnels.find((funnel) => funnel.id === selectedId) ?? null : null),
    [report, selectedId],
  );

  const refresh = useCallback(() => setReloadToken((token) => token + 1), []);

  const handleMark = useCallback(
    async (sessionId: string) => {
      setMarkingId(sessionId);
      setMarkError('');
      const result = await fulfillAeoSession(sessionId);
      if (result.ok) {
        setReloadToken((token) => token + 1);
      } else {
        setMarkError(result.error ?? copy.fulfillment.failed);
      }
      setMarkingId(null);
    },
    [copy.fulfillment.failed],
  );

  const navigate = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router],
  );

  const globalInsights = report?.insights ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-wide text-agentos-ink">{copy.title}</h2>
          <p className="mt-1 max-w-[70ch] text-[11px] leading-relaxed text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={copy.windowAria}
            className="inline-flex items-center gap-1 rounded-full border border-agentos-line bg-agentos-card p-1"
          >
            {([7, 30, 90] as FunnelWindow[]).map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={windowDays === days}
                onClick={() => setWindowDays(days)}
                className={cn(
                  'inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  windowDays === days
                    ? 'bg-agentos-ink text-agentos-inverseInk'
                    : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                )}
              >
                {copy.windowLabels[days]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-3 text-[11px] text-agentos-graphite transition-colors hover:border-agentos-ink hover:text-agentos-ink disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {loading ? (
              <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
            )}
            {copy.refresh}
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-4">
          <p className="text-[12px] font-medium text-agentos-down">{copy.errorTitle}</p>
          <p className="mt-1 text-[11px] text-agentos-muted">{error}</p>
          <button
            type="button"
            onClick={refresh}
            className="mt-2 inline-flex h-7 items-center whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-3 text-[11px] text-agentos-ink hover:border-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.retry}
          </button>
        </div>
      ) : null}

      {loading && !report ? (
        <div className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-6 text-[12px] text-agentos-muted">
          <Loader2 size={14} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          {copy.loading}
        </div>
      ) : null}

      {report?.storage === 'file' ? (
        <p className="rounded-agentos border border-agentos-line bg-agentos-soft px-3 py-2 text-[10px] text-agentos-muted">
          {copy.storageFile}
        </p>
      ) : null}

      {report && report.warnings.length > 0 ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3">
          <p className="text-[11px] font-medium text-agentos-graphite">{copy.warningsTitle}</p>
          <ul className="mt-1 space-y-0.5">
            {report.warnings.map((warning) => (
              <li key={warning} className="text-[10px] leading-relaxed text-agentos-subtle">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {globalInsights.length > 0 ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <h3 className="text-[12px] font-semibold text-agentos-ink">{copy.insights.title}</h3>
          <ul className="mt-2">
            {globalInsights.map((insight) => (
              <InsightRow
                key={insight.id}
                copy={copy}
                insight={insight}
                lang={lang}
                onNavigate={navigate}
                showAction
              />
            ))}
          </ul>
        </section>
      ) : null}

      {report && report.funnels.length > 0 ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {report.funnels.map((funnel) => {
            const isSelected = selected?.id === funnel.id;
            const worstHealth = funnel.health.reduce<HealthStatus>((worst, check) => {
              const rank: Record<HealthStatus, number> = { ok: 0, unknown: 1, warn: 2, down: 3 };
              return rank[check.status] > rank[worst] ? check.status : worst;
            }, 'ok');

            return (
              <article
                key={funnel.id}
                className={cn(
                  'rounded-agentos border bg-agentos-card p-4 transition-colors',
                  isSelected ? 'border-agentos-ink' : 'border-agentos-line',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-[13px] font-semibold text-agentos-ink">
                      <span
                        className={cn('h-1.5 w-1.5 rounded-full', HEALTH_TONE[worstHealth].dot)}
                        aria-hidden="true"
                      />
                      {copy.funnelTitles[funnel.id]}
                    </h3>
                    <p className="mt-1 text-[10px] leading-relaxed text-agentos-subtle">
                      {copy.funnelDescriptions[funnel.id]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(isSelected ? null : funnel.id)}
                    aria-expanded={isSelected}
                    className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[10px] text-agentos-graphite transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {isSelected ? copy.card.close : copy.card.open}
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-agentos-subtle">
                      {copy.card.entries}
                    </p>
                    <p className="mt-0.5 tabular-nums text-[13px] font-medium text-agentos-ink">
                      {formatNumber(funnel.entries, lang)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-agentos-subtle">
                      {copy.card.success}
                    </p>
                    <p className="mt-0.5 tabular-nums text-[13px] font-medium text-agentos-ink">
                      {funnel.entries > 0 ? formatPercent(funnel.successPct, 1, lang) : copy.noData}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-agentos-subtle">
                      {copy.card.inFlight}
                    </p>
                    <p className="mt-0.5 tabular-nums text-[13px] font-medium text-agentos-ink">
                      {funnel.entries === 0
                        ? copy.noData
                        : funnel.moneyInFlightUsd > 0
                          ? formatMoney(funnel.moneyInFlightUsd, 'USD', lang)
                          : '—'}
                    </p>
                  </div>
                </div>

                {funnel.entries === 0 ? (
                  <p className="mt-3 text-[10px] text-agentos-subtle">{copy.noData}</p>
                ) : (
                  <ul className="mt-3 space-y-1.5">
                    {funnel.stages.map((stage) => (
                      <li key={stage.id} className="flex items-baseline justify-between gap-2 text-[10px]">
                        <span className="truncate text-agentos-graphite">
                          {copy.stageLabels[stage.id] ?? stage.id}
                        </span>
                        <span className="shrink-0 tabular-nums text-agentos-subtle">
                          {formatNumber(stage.count, lang)}
                          {stage.lossPct !== null && stage.lossPct > 0 ? (
                            <span className="text-agentos-down"> · −{formatPercent(stage.lossPct, 0, lang)}</span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-agentos-line pt-2">
                  {funnel.health.map((check) => (
                    <span key={check.id} className="inline-flex items-center gap-1.5 text-[10px]">
                      <span
                        className={cn('h-1.5 w-1.5 rounded-full', HEALTH_TONE[check.status].dot)}
                        aria-hidden="true"
                      />
                      <span className={HEALTH_TONE[check.status].text}>
                        {copy.health.checks[check.id]}
                      </span>
                    </span>
                  ))}
                  {funnel.insights.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-agentos-down">
                      <CircleAlert size={10} strokeWidth={2} aria-hidden="true" />
                      {copy.card.signals}: {funnel.insights.length}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {!loading && report && report.funnels.every((funnel) => funnel.entries === 0) ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 text-center">
          <CircleSlash size={18} strokeWidth={1.6} className="mx-auto text-agentos-subtle" aria-hidden="true" />
          <p className="mt-2 text-[12px] font-medium text-agentos-ink">{copy.emptyTitle}</p>
          <p className="mt-1 text-[11px] text-agentos-muted">{copy.emptyHint}</p>
        </div>
      ) : null}

      {selected ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-agentos-ink">
              {copy.funnelTitles[selected.id]}
            </h3>
            <p className="text-[10px] text-agentos-subtle">
              {formatWhen(selected.fromIso, lang)} — {formatWhen(selected.toIso, lang)}
            </p>
          </div>

          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                {copy.card.stages}
              </h4>
              <ol className="mt-1">
                {selected.stages.map((stage, index) => (
                  <StageRow
                    key={stage.id}
                    copy={copy}
                    lang={lang}
                    stage={stage}
                    index={index}
                    hasData={selected.entries > 0}
                  />
                ))}
              </ol>
            </div>

            <div className="space-y-4">
              <div>
                <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                  {copy.bottlenecks.title}
                </h4>
                {selected.bottlenecks.length === 0 ? (
                  <p className="mt-1 text-[11px] text-agentos-muted">{copy.bottlenecks.empty}</p>
                ) : (
                  <ul className="mt-1 space-y-2">
                    {selected.bottlenecks.map((bottleneck) => (
                      <li
                        key={bottleneck.id}
                        className="rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-2"
                      >
                        <p className="text-[11px] font-medium text-agentos-graphite">
                          {copy.stageLabels[bottleneck.stageId] ?? bottleneck.stageId}
                        </p>
                        <p className="mt-0.5 text-[10px] text-agentos-muted">
                          {copy.bottlenecks.loss(
                            formatNumber(bottleneck.lossCount, lang),
                            formatPercent(bottleneck.lossPct, 1, lang),
                          )}
                          {bottleneck.stuck > 0
                            ? ` · ${copy.bottlenecks.stuck(formatNumber(bottleneck.stuck, lang))}`
                            : ''}
                          {bottleneck.moneyUsd !== null
                            ? ` · ${formatMoney(bottleneck.moneyUsd, 'USD', lang)}`
                            : ''}
                        </p>
                        {selected.id === 'aeo-audit' ? (
                          <button
                            type="button"
                            onClick={() => navigate(ACTION_HREF.payments)}
                            className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-[10px] text-agentos-graphite underline decoration-agentos-line underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                          >
                            {copy.bottlenecks.open}
                            <ArrowRight size={10} strokeWidth={2} aria-hidden="true" />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                  {copy.health.title}
                </h4>
                <ul className="mt-1">
                  {selected.health.map((check) => (
                    <HealthRow key={check.id} copy={copy} check={check} />
                  ))}
                </ul>
                <p className="mt-1 text-[10px] leading-relaxed text-agentos-faint">{copy.health.hint}</p>
              </div>
            </div>
          </div>

          {selected.insights.length > 0 ? (
            <div className="mt-4 border-t border-agentos-line pt-3">
              <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                {copy.insights.title}
              </h4>
              <ul className="mt-1">
                {selected.insights.map((insight) => (
                  <InsightRow
                    key={insight.id}
                    copy={copy}
                    insight={insight}
                    lang={lang}
                    onNavigate={navigate}
                    showAction
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {selected.id === 'aeo-audit' ? (
            <div className="mt-4 border-t border-agentos-line pt-3">
              <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                {copy.fulfillment.title}
              </h4>
              <p className="mt-1 text-[10px] leading-relaxed text-agentos-muted">
                {copy.fulfillment.hint}
              </p>

              {selected.pendingFulfillment.length === 0 ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-agentos-muted">
                  <Check size={12} strokeWidth={2} className="text-agentos-upText" aria-hidden="true" />
                  {copy.fulfillment.empty}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-agentos-line">
                  {selected.pendingFulfillment.map((item) => (
                    <li key={item.sessionId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0 text-[10px] text-agentos-subtle">
                        <span className="tabular-nums text-agentos-graphite">
                          {formatMoney(item.amountUsd, 'USD', lang)}
                        </span>
                        <span className="text-agentos-faint"> · </span>
                        {copy.fulfillment.paidAt} {formatWhen(item.paidAtIso, lang)}
                        <span className="ml-2 font-mono text-[9px] text-agentos-faint">
                          {item.sessionId.slice(0, 8)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleMark(item.sessionId)}
                        disabled={markingId === item.sessionId}
                        className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[10px] text-agentos-graphite transition-colors hover:border-agentos-ink hover:text-agentos-ink disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        {markingId === item.sessionId ? (
                          <Loader2 size={11} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Check size={11} strokeWidth={2} aria-hidden="true" />
                        )}
                        {markingId === item.sessionId ? copy.fulfillment.marking : copy.fulfillment.mark}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {selected.pendingFulfillmentTotal > selected.pendingFulfillment.length ? (
                <p className="mt-1 text-[10px] text-agentos-subtle">
                  {copy.more(
                    formatNumber(
                      selected.pendingFulfillmentTotal - selected.pendingFulfillment.length,
                      lang,
                    ),
                  )}
                </p>
              ) : null}
              {markError ? (
                <p className="mt-1 text-[10px] text-agentos-down">
                  {copy.fulfillment.failed}: {markError}
                </p>
              ) : null}
            </div>
          ) : null}

          {selected.products.length > 0 ? (
            <div className="mt-4 border-t border-agentos-line pt-3">
              <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                {copy.products.title}
              </h4>
              <ul className="mt-1 space-y-1">
                {selected.products.map((product) => (
                  <li key={product.productId} className="flex items-baseline justify-between gap-3 text-[11px]">
                    <span className="min-w-0 truncate text-agentos-graphite">{product.name}</span>
                    <span className="shrink-0 tabular-nums text-agentos-subtle">
                      {formatNumber(product.entries, lang)} {copy.products.entries} ·{' '}
                      {formatNumber(product.success, lang)} {copy.products.success}
                    </span>
                  </li>
                ))}
              </ul>
              {selected.productsTotal > selected.products.length ? (
                <p className="mt-1 text-[10px] text-agentos-subtle">
                  {copy.more(formatNumber(selected.productsTotal - selected.products.length, lang))}
                </p>
              ) : null}
            </div>
          ) : null}

          {selected.dataGaps.length > 0 ? (
            <div className="mt-4 border-t border-agentos-line pt-3">
              <h4 className="text-[10px] uppercase tracking-wide text-agentos-subtle">
                {copy.dataGaps.title}
              </h4>
              <ul className="mt-1 space-y-0.5">
                {selected.dataGaps.map((code) => (
                  <li key={code} className="text-[10px] leading-relaxed text-agentos-subtle">
                    · {copy.dataGaps.codes[code] ?? code}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
