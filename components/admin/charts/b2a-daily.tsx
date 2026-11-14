'use client';

import { useState } from 'react';

import type { X402DailyPoint } from '@/lib/admin/metrics-types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import { formatNumber } from '../metrics-ui';
import { Card } from '../ui';

/**
 * B2A-график: успешные и неуспешные попытки x402 по дням.
 *
 * Почему не линейный график и не библиотека: при объёме в единицы вызовов
 * линия почти всегда лежит на нуле и врёт о «стабильности». Столбики с явной
 * подписью «успех/отказ» читаются лучше, не тянут зависимость и одинаково
 * работают на сервере и в браузере.
 *
 * Период 7/30 — срез уже посчитанного `metrics.b2a.daily`; 90 дней появится
 * вместе с SQL-агрегатом на этапе 3, когда не нужно будет тянуть строки.
 */
export function B2aDailyChart({ points }: { points: readonly X402DailyPoint[] }) {
  const { lang, t } = useAdminI18n();
  const copy = t.analytics;
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const visible = points.slice(-days);
  const max = Math.max(...visible.map((point) => point.success + point.failed), 1);
  const successTotal = visible.reduce((total, point) => total + point.success, 0);
  const failedTotal = visible.reduce((total, point) => total + point.failed, 0);
  const empty = successTotal === 0 && failedTotal === 0;

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {copy.b2aDailyTitle}
          </h3>
          <p className="mt-0.5 text-[11.5px] text-agentos-muted">{copy.b2aDailySubtitle}</p>
        </div>
        <div
          role="group"
          aria-label={copy.b2aRangeAria}
          className="inline-flex items-center rounded-control border border-agentos-line bg-agentos-card p-0.5"
        >
          {([7, 30, 90] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={days === value}
              onClick={() => setDays(value)}
              className={cn(
                'rounded-[5px] px-2 py-1 text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                days === value
                  ? 'bg-agentos-soft text-agentos-ink'
                  : 'text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {value === 7 ? copy.b2aRange7 : value === 30 ? copy.b2aRange30 : copy.b2aRange90}
            </button>
          ))}
        </div>
      </div>

      {empty ? (
        <p className="mt-4 text-[11.5px] leading-[1.55] text-agentos-subtle">{copy.b2aEmpty}</p>
      ) : (
        <>
          <div className="mt-4 flex items-end gap-1" style={{ height: 108 }} aria-hidden="true">
            {visible.map((point) => {
              const total = point.success + point.failed;
              const heightPct = Math.max(3, (total / max) * 100);
              const successPct = total > 0 ? (point.success / total) * 100 : 0;
              return (
                <div
                  key={point.date}
                  className="flex min-w-0 flex-1 flex-col justify-end"
                  title={`${point.date}: ${point.success} ✓ / ${point.failed} ✕`}
                >
                  <div
                    className="overflow-hidden rounded-[2px] bg-agentos-soft"
                    style={{ height: `${heightPct}%` }}
                  >
                    <div
                      className="w-full bg-agentos-down/70"
                      style={{ height: `${100 - successPct}%` }}
                    />
                    <div
                      className="w-full bg-agentos-ink"
                      style={{ height: `${successPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
              {copy.b2aSuccess}: <strong className="font-medium tabular-nums text-agentos-ink">{formatNumber(successTotal, lang)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-down/70" aria-hidden="true" />
              {copy.b2aFailed}: <strong className="font-medium tabular-nums text-agentos-ink">{formatNumber(failedTotal, lang)}</strong>
            </span>
            <span className="text-agentos-faint">
              {lang === 'en' ? `last ${days} days` : `последние ${days} дн.`}
            </span>
          </div>
        </>
      )}
    </Card>
  );
}
