'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleAlert, Cpu, RefreshCw, Zap } from 'lucide-react';

import { fetchAdminMetrics } from '@/lib/admin/client';
import type { AdminMetrics } from '@/lib/admin/metrics-types';
import { localeTag } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { formatCompact, formatNumber } from './metrics-ui';
import { ThinkingOrb } from './ThinkingOrb';
import { Card } from './ui';

/**
 * Ops-панель «Наблюдаемости»: LLM, ошибки API и warnings.
 *
 * Почему отдельная панель, а не блоки в «Аналитике»: это технический контур
 * (токены, фолбэки, ошибки источников), а не бизнес-метрики. Держать их рядом
 * с MRR и воронкой значило смешивать «сколько заработали» и «что упало».
 *
 * Данные — тот же `/api/admin/metrics`, что у «Обзора». Панель делает один
 * запрос при открытии: страница отдельная, общего polling у неё нет.
 */

function formatDateTime(iso: string, lang: 'ru' | 'en'): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tbilisi',
  }).format(date);
}

function MiniStat({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'warning' | 'danger';
}) {
  return (
    <div className="rounded-[7px] border border-agentos-line bg-agentos-bg px-2.5 py-2">
      <p className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">{label}</p>
      <p
        className={cn(
          'mt-1 text-[16px] font-semibold leading-none tabular-nums',
          tone === 'danger'
            ? 'text-agentos-down'
            : tone === 'warning'
              ? 'text-agentos-graphite'
              : 'text-agentos-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function TokenBar({ prompt, completion }: { prompt: number; completion: number }) {
  const total = prompt + completion;
  const promptPct = total > 0 ? (prompt / total) * 100 : 0;

  return (
    <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-agentos-soft">
      <div className="h-full bg-agentos-ink" style={{ width: `${promptPct}%` }} />
      <div className="h-full flex-1 bg-agentos-up/70" />
    </div>
  );
}

export function OpsPanel() {
  const { lang, t } = useAdminI18n();
  const copy = t.opsPanel;
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');
    const result = await fetchAdminMetrics();
    if (result.ok) setMetrics(result.metrics);
    else setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    // `loading` уже true: эффект только запускает запрос. Правило про setState
    // в эффекте срабатывает на синхронный вызов load; здесь это осознанный
    // начальный запрос, а не каскадный рендер.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load('initial');
  }, [load]);

  if (loading && !metrics) {
    return (
      <div className="grid gap-4 lg:grid-cols-2" aria-hidden="true">
        {Array.from({ length: 2 }).map((_, index) => (
          <div
            key={index}
            className="h-[260px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
          />
        ))}
      </div>
    );
  }

  if (!metrics) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <p className="flex items-start gap-2 text-[12px] text-agentos-down">
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {copy.loadError}
          {error ? `: ${t.errors.map(error)}` : ''}
        </p>
        <button
          type="button"
          onClick={() => void load('refresh')}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {t.common.retry}
        </button>
      </Card>
    );
  }

  const system = metrics.system;

  return (
    <section aria-labelledby="admin-heading-ops">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-ops"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[680px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load('refresh')}
          disabled={refreshing}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
        >
          {refreshing ? (
            <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
          ) : (
            <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copy.refresh}
        </button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.llmTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">{t.analytics.llmSubtitle}</p>
            </div>
            <Cpu size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <MiniStat label={t.analytics.llmRequests} value={formatNumber(system.llmRequests, lang)} />
            <MiniStat label={t.analytics.llmTokens} value={formatCompact(system.totalTokens, lang)} />
            <MiniStat
              label={t.analytics.llmFallbacks}
              value={formatNumber(system.fallbacks, lang)}
              tone="warning"
            />
            <MiniStat
              label={t.analytics.llmErrors}
              value={formatNumber(system.errors, lang)}
              tone={system.errors > 0 ? 'danger' : 'neutral'}
            />
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-[10.5px] text-agentos-subtle">
              <span>{t.analytics.promptCompletion}</span>
              <span className="tabular-nums">
                {formatCompact(system.promptTokens, lang)} /{' '}
                {formatCompact(system.completionTokens, lang)}
              </span>
            </div>
            <TokenBar prompt={system.promptTokens} completion={system.completionTokens} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            <span>
              {t.analytics.hitl30}{' '}
              <strong className="font-medium text-agentos-ink">
                {formatNumber(system.hitlEscalations, lang)}
              </strong>
            </span>
            <span>
              {t.analytics.waitingNow}{' '}
              <strong className="font-medium text-agentos-ink">
                {formatNumber(system.waitingNow, lang)}
              </strong>
            </span>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.errorsTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.errorsSubtitle}
              </p>
            </div>
            <span className="tabular-nums text-[11px] text-agentos-subtle">
              {system.recentErrors.length}
            </span>
          </div>

          {system.recentErrors.length === 0 ? (
            <div className="flex items-center gap-2 px-5 py-8 text-[12px] text-agentos-muted sm:px-6">
              <Zap size={14} strokeWidth={1.8} className="text-agentos-upText" aria-hidden="true" />
              {t.analytics.errorsNone}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-agentos-card">
                  <tr className="border-b border-agentos-line text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">
                      {t.analytics.thTime}
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      {t.analytics.thSource}
                    </th>
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">
                      {t.analytics.thError}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {system.recentErrors.map((row) => (
                    <tr key={row.id} className="border-b border-agentos-line/60 last:border-b-0">
                      <td className="whitespace-nowrap px-5 py-2 text-[10.5px] tabular-nums text-agentos-subtle sm:px-6">
                        {formatDateTime(row.at, lang)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-[10.5px] text-agentos-graphite">
                        {row.source}
                      </td>
                      <td className="px-5 py-2 text-[10.5px] leading-[1.45] text-agentos-muted sm:px-6">
                        <span className="line-clamp-2">{row.message}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-4 px-5 py-4 sm:px-6">
        <div className="flex items-start gap-2">
          <CircleAlert
            size={14}
            strokeWidth={1.8}
            className="mt-0.5 shrink-0 text-agentos-subtle"
            aria-hidden="true"
          />
          <div>
            <p className="text-[11.5px] font-medium text-agentos-graphite">
              {t.analytics.warningsTitle}
            </p>
            {metrics.warnings.length === 0 ? (
              <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {copy.noWarnings}
              </p>
            ) : (
              <ul className="mt-1 space-y-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {metrics.warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>· {t.metricLabels.warning(warning)}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
