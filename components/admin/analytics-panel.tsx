'use client';

import { useMemo } from 'react';
import { BarChart3, CircleAlert, Loader2, RefreshCw } from 'lucide-react';

import { WIDGET_LABELS, isWidgetId } from '@/lib/chat-widgets';
import {
  ADMIN_PLAN_LABELS,
  type AdminAccountRow,
  type AdminOverview,
  type AdminStats,
} from '@/lib/admin/types';
import { cn } from '@/lib/utils';
import { Card } from './ui';

/**
 * Вкладка «Аналитика»: сводка по аккаунтам и находкам парсера.
 *
 * Считается из того же среза, что и таблица клиентов, поэтому цифры на двух
 * вкладках не расходятся. Никаких внешних счётчиков: только файловый стор и
 * data/found-chats.json.
 */

export function AnalyticsPanel({
  overview,
  loading,
  refreshing,
  error,
  onRefresh,
}: {
  overview: AdminOverview | null;
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const stats = overview?.stats ?? null;
  const accounts = overview?.accounts ?? [];
  const foundChats = overview?.foundChats ?? [];

  const topClinics = useMemo(
    () =>
      [...accounts]
        .filter((account) => account.dialogsUsed > 0)
        .sort((left, right) => right.dialogsUsed - left.dialogsUsed)
        .slice(0, 5),
    [accounts],
  );

  const maxDialogs = topClinics[0]?.dialogsUsed ?? 0;

  return (
    <section aria-labelledby="admin-heading-analytics">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-analytics"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            Аналитика
          </h2>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            Сводка по базе клиентов и находкам парсера. Обновляется по кнопке.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing || loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          <RefreshCw
            size={12}
            strokeWidth={1.8}
            aria-hidden="true"
            className={refreshing ? 'animate-spin' : undefined}
          />
          Обновить
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}

      {loading && !stats ? (
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[86px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card" />
          ))}
        </div>
      ) : stats ? (
        <StatsContent stats={stats} topClinics={topClinics} maxDialogs={maxDialogs} foundChats={foundChats} />
      ) : (
        <Card className="mt-4 px-6 py-14 text-center">
          <p className="text-[14px] font-medium text-agentos-ink">Данных пока нет</p>
          <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-[1.6] text-agentos-muted">
            Как только появятся клиенты или находки парсера, сводка соберётся автоматически.
          </p>
        </Card>
      )}

      {loading && stats && (
        <p className="mt-4 inline-flex items-center gap-2 text-[11.5px] text-agentos-subtle">
          <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          Обновляем сводку…
        </p>
      )}
    </section>
  );
}

function StatsContent({
  stats,
  topClinics,
  maxDialogs,
  foundChats,
}: {
  stats: AdminStats;
  topClinics: AdminAccountRow[];
  maxDialogs: number;
  foundChats: AdminOverview['foundChats'];
}) {
  const maxPlanCount = Math.max(...stats.byPlan.map((item) => item.count), 1);

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Всего клиентов" value={stats.totalAccounts} />
        <Metric label="Платных клиентов" value={stats.paidAccounts} />
        <Metric label="Диалогов проведено" value={stats.dialogsUsed} />
        <Metric label="Найдено виджетов" value={stats.foundWidgets} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">Клиенты по тарифам</h3>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-agentos-line bg-agentos-bg text-agentos-subtle" aria-hidden="true">
              <BarChart3 size={14} strokeWidth={1.7} />
            </span>
          </div>

          <ul className="mt-4 space-y-3">
            {stats.byPlan.map((item) => {
              const percent = item.count === 0 ? 0 : Math.max((item.count / maxPlanCount) * 100, 6);
              return (
                <li key={item.plan}>
                  <div className="flex items-baseline justify-between gap-3 text-[12px]">
                    <span className="font-medium text-agentos-graphite">{ADMIN_PLAN_LABELS[item.plan]}</span>
                    <span className="tabular-nums text-agentos-subtle">{item.count}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        item.plan === 'free' ? 'bg-agentos-faint' : 'bg-agentos-ink',
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-agentos-line pt-4 text-[11px]">
            <div>
              <dt className="text-agentos-subtle">Пробных</dt>
              <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">{stats.trialAccounts}</dd>
            </div>
            <div>
              <dt className="text-agentos-subtle">Лимит исчерпан</dt>
              <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">{stats.limitAccounts}</dd>
            </div>
            <div>
              <dt className="text-agentos-subtle">Виджет выключен</dt>
              <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">{stats.disabledWidgets}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-5 sm:p-6">
          <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
            Топ аккаунтов по диалогам
          </h3>

          {topClinics.length === 0 ? (
            <p className="mt-4 text-[12px] leading-[1.6] text-agentos-muted">
              Пока ни одной клиники с диалогами — цифры появятся после первых разговоров в виджете.
            </p>
          ) : (
            <ol className="mt-4 space-y-3">
              {topClinics.map((account, index) => {
                const percent = maxDialogs === 0 ? 0 : Math.max((account.dialogsUsed / maxDialogs) * 100, 6);
                return (
                  <li key={account.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="w-3 shrink-0 text-[10px] tabular-nums text-agentos-faint">{index + 1}</span>
                        <span className="truncate text-[12px] font-medium text-agentos-graphite">
                          {account.clinicName.trim() || account.email}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-agentos-subtle">
                        {account.dialogsUsed}
                      </span>
                    </div>
                    <div className="ml-5 mt-1.5 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                      <div className="h-full rounded-full bg-agentos-ink" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
          <div>
            <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">Находки парсера</h3>
            <p className="mt-0.5 text-[11.5px] text-agentos-muted">
              Сайты с чужими чат-виджетами из <code className="font-mono text-[11px]">data/found-chats.json</code>
            </p>
          </div>
          <span className="tabular-nums text-[11px] text-agentos-subtle">{foundChats.length}</span>
        </div>

        {foundChats.length === 0 ? (
          <p className="px-5 py-8 text-center text-[12px] text-agentos-muted sm:px-6">
            Парсер ещё ничего не нашёл. Запустите проверку на вкладке «Лиды (Парсер)».
          </p>
        ) : (
          <ul className="divide-y divide-agentos-line">
            {foundChats.slice(0, 8).map((chat, index) => (
              <li
                key={`${chat.url}-${index}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6"
              >
                <a
                  href={chat.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 truncate text-[12.5px] text-agentos-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {chat.url.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                </a>
                <span className="inline-flex shrink-0 items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] font-medium text-agentos-graphite">
                  {isWidgetId(chat.widget) ? WIDGET_LABELS[chat.widget] : chat.widget}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3.5">
      <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">{label}</p>
      <p className="mt-1 text-[24px] font-semibold leading-none tracking-[-0.9px] tabular-nums text-agentos-ink">
        {value}
      </p>
    </div>
  );
}
