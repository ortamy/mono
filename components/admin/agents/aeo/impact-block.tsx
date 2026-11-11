'use client';

/**
 * Блок «Бизнес-влияние»: деньги, разбивка по проверкам и допущения.
 *
 * Два состояния, и оба честные:
 *   • есть база сравнения — показываем диапазон и объясняем, с чем сравнивали;
 *   • базы нет — не рисуем нули, а объясняем, чего не хватает, что уже знаем
 *     (разрыв в баллах) и как это исправить (добавить конкурентов).
 *
 * Допущения убраны в `<details>`: они важны для доверия, но не должны спорить
 * с суммой за внимание.
 */

import { Info } from 'lucide-react';

import { AUDIT_CHECK_META } from '@/data/ai-audit';
import { digits, usd } from '@/lib/admin/aeo/format';
import type { AeoClientReport } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../../i18n';

function checkPain(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.pain.ru ?? 'Проверка не пройдена.';
}

export interface AeoImpactBlockProps {
  client: AeoClientReport;
  /** Открыть форму запуска, чтобы добавить конкурентов и получить деньги. */
  onAddCompetitors?: () => void;
  className?: string;
}

export default function AeoImpactBlock({
  client,
  onAddCompetitors,
  className,
}: AeoImpactBlockProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;
  const { impact } = client;

  const readableCompetitors = client.competitors.filter(
    (bar) => !bar.isOwn && bar.score !== null,
  ).length;
  const missingBenchmark = client.meta.benchmark === null;
  const noMoney = impact.insufficientData || impact.headlineUsd === null;

  return (
    <section
      className={cn(
        'flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5',
        className,
      )}
      aria-labelledby="aeo-impact-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="aeo-impact-title" className="text-eyebrow uppercase text-agentos-subtle">
          {copy.moneyTitle}
        </h3>
        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-meta text-agentos-muted">
          {copy.moneyModel}
        </span>
      </div>

      {noMoney ? (
        <div className="mt-3 rounded-control border border-dashed border-agentos-line bg-agentos-soft p-4">
          <div className="flex items-start gap-3">
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card text-agentos-muted"
              aria-hidden="true"
            >
              <Info size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-h3 text-agentos-ink">{copy.moneyUnavailableTitle}</p>
              <ul className="mt-2 space-y-1 text-small text-agentos-muted">
                {missingBenchmark ? <li>{copy.moneyUnavailableBenchmark}</li> : null}
                {readableCompetitors === 0 ? <li>{copy.moneyUnavailableCompetitors}</li> : null}
              </ul>

              {impact.benchmarkGap !== null ? (
                <p className="mt-2 font-mono text-small tabular-nums text-agentos-ink">
                  {impact.benchmarkGap > 0 ? '+' : ''}
                  {impact.benchmarkGap} к медиане рынка
                </p>
              ) : null}

              <p className="mt-2 text-meta text-agentos-subtle">{copy.moneyUnavailableHint}</p>

              {onAddCompetitors ? (
                <button
                  type="button"
                  onClick={onAddCompetitors}
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {copy.addCompetitors}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-h2 font-medium tabular-nums text-agentos-ink">
            {usd(impact.headlineUsd?.low ?? 0)}
            <span className="text-h3 text-agentos-subtle">—</span>
            <span className="text-h3">{usd(impact.headlineUsd?.high ?? 0)}</span>
            <span className="text-small font-normal text-agentos-subtle">{copy.perMonth}</span>
          </p>
          <p className="mt-1 text-small text-agentos-muted">
            {copy.targetPrefix}{' '}
            {impact.target?.source === 'absolute'
              ? copy.targetAbsolute
              : impact.target?.source === 'competitor'
                ? copy.targetCompetitor
                : copy.targetBenchmark}{' '}
            ({impact.target?.score ?? '—'} / 100)
          </p>

          <ul className="mt-3 space-y-2">
            {impact.items.map((item) => (
              <li
                key={item.checkId}
                className="flex items-start justify-between gap-3 rounded-control border border-agentos-line bg-agentos-bg p-3"
              >
                <p className="min-w-0 text-small text-agentos-muted">{checkPain(item.checkId)}</p>
                <p className="shrink-0 whitespace-nowrap font-mono text-caption tabular-nums text-agentos-ink">
                  {item.usdMonth ? `${usd(item.usdMonth.low)}–${usd(item.usdMonth.high)}` : '—'}
                </p>
              </li>
            ))}
          </ul>

          <details className="mt-auto pt-3">
            <summary className="cursor-pointer text-meta text-agentos-muted">
              {copy.assumptionsSummary}
            </summary>
            <p className="mt-1.5 text-meta text-agentos-subtle">
              {digits(impact.assumptions.aiReferredVisits)} визитов из ИИ в месяц · конверсия{' '}
              {(impact.assumptions.conversion * 100).toFixed(1)}% · средний чек{' '}
              {usd(impact.assumptions.avgDealUsd)}
            </p>
          </details>
        </>
      )}
    </section>
  );
}
