'use client';

import { useMemo, useState } from 'react';
import { BadgeCheck, CircleAlert, Loader2, RefreshCw, Search, Users } from 'lucide-react';

import {
  ADMIN_PLAN_LABELS,
  ADMIN_STATUS_META,
  type AdminAccountRow,
  type AdminAccountStatus,
  type PaidPlan,
} from '@/lib/admin/types';
import { cn } from '@/lib/utils';
import ActivatePlanDialog from './activate-plan-dialog';
import { Card } from './ui';

/**
 * Вкладка «Клиенты»: все аккаунты из файлового стора.
 *
 * Данные приходят пропсом из защищённого /api/admin/overview — компонент не
 * делает собственных запросов и не знает, откуда взялся список. Фильтры
 * локальные: база небольшая, серверный поиск здесь только усложнил бы код.
 */

const STATUS_FILTERS: { id: AdminAccountStatus | 'all'; label: string }[] = [
  { id: 'all', label: 'Все статусы' },
  { id: 'active', label: 'Активные' },
  { id: 'trial', label: 'Пробные' },
  { id: 'limit', label: 'Лимит исчерпан' },
  { id: 'disabled', label: 'Виджет выключен' },
];

export function ClientsPanel({
  rows,
  loading,
  refreshing,
  error,
  onRefresh,
}: {
  rows: AdminAccountRow[];
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<AdminAccountStatus | 'all'>('all');
  const [notice, setNotice] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const visibleRows = useMemo(
    () =>
      rows.filter((row) => {
        if (status !== 'all' && row.status !== status) return false;
        if (!normalizedQuery) return true;

        return (
          row.email.toLowerCase().includes(normalizedQuery) ||
          row.clinicName.toLowerCase().includes(normalizedQuery) ||
          row.domain.toLowerCase().includes(normalizedQuery)
        );
      }),
    [rows, normalizedQuery, status],
  );

  const filtered = query.trim().length > 0 || status !== 'all';

  function handleActivated(email: string, plan: PaidPlan, telegram?: { ok: boolean; error?: string }) {
    const label = ADMIN_PLAN_LABELS[plan];
    setNotice(
      telegram && !telegram.ok
        ? `Тариф «${label}» активирован для ${email}. Уведомление в Telegram не ушло: ${
            telegram.error ?? 'неизвестная ошибка'
          }.`
        : `Тариф «${label}» активирован для ${email}.`,
    );
    onRefresh();
  }

  return (
    <section aria-labelledby="admin-heading-clients">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-clients" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Клиенты
          </h2>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            Аккаунты из <code className="font-mono text-[11.5px]">data/accounts.json</code>. Пароли и ключи
            в таблицу не попадают.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {rows.length} {rows.length === 1 ? 'аккаунт' : rows.length < 5 ? 'аккаунта' : 'аккаунтов'}
          </span>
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
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            Повторить
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-up/30 bg-agentos-up/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-upText"
        >
          <BadgeCheck size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-agentos-faint"
            />
            <label htmlFor="admin-clients-search" className="sr-only">
              Поиск по email, клинике или домену
            </label>
            <input
              id="admin-clients-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по email, клинике или домену"
              className="h-9 w-full rounded-control border border-agentos-line bg-agentos-bg pl-9 pr-3 text-[12.5px] text-agentos-ink placeholder:text-agentos-faint focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
            />
          </div>

          <label htmlFor="admin-clients-status" className="sr-only">
            Фильтр по статусу
          </label>
          <select
            id="admin-clients-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as AdminAccountStatus | 'all')}
            className="h-9 rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[12px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          >
            {STATUS_FILTERS.map((filter) => (
              <option key={filter.id} value={filter.id}>
                {filter.label}
              </option>
            ))}
          </select>

          {filtered && (
            <span className="text-[11px] tabular-nums text-agentos-subtle">
              {visibleRows.length} из {rows.length}
            </span>
          )}
        </div>

        {loading && rows.length === 0 ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Аккаунтов пока нет"
            description="Как только клиент зарегистрируется, его аккаунт появится в этой таблице — с тарифом и расходом диалогов."
          />
        ) : visibleRows.length === 0 ? (
          <EmptyState
            title="Ничего не найдено"
            description="По этому запросу и статусу аккаунтов нет. Сбросьте фильтры, чтобы увидеть весь список."
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatus('all');
                }}
                className="mt-3 inline-flex h-9 items-center rounded-control border border-agentos-line px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                Сбросить фильтры
              </button>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <caption className="sr-only">Список аккаунтов клиентов</caption>
                <thead>
                  <tr className="border-b border-agentos-line bg-agentos-bg/60">
                    <Th>Email</Th>
                    <Th>Название клиники</Th>
                    <Th>Тариф</Th>
                    <Th className="text-right">Потрачено диалогов</Th>
                    <Th>Статус</Th>
                    <Th>Действия</Th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <ClientRow
                      key={row.id}
                      row={row}
                      onActivated={(plan, telegram) => handleActivated(row.email, plan, telegram)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* На телефоне пять колонок не помещаются: вместо горизонтальной
                прокрутки раскладываем строку карточкой — все требуемые поля
                (клиника, тариф, диалоги, статус) остаются видимыми. */}
            <ul className="divide-y divide-agentos-line sm:hidden">
              {visibleRows.map((row) => (
                <ClientCard
                  key={row.id}
                  row={row}
                  onActivated={(plan, telegram) => handleActivated(row.email, plan, telegram)}
                />
              ))}
            </ul>
          </>
        )}
      </Card>

      {loading && rows.length > 0 && (
        <p className="mt-3 inline-flex items-center gap-2 text-[11.5px] text-agentos-subtle">
          <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          Обновляем список…
        </p>
      )}
    </section>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-5',
        className,
      )}
    >
      {children}
    </th>
  );
}

function ClientRow({
  row,
  onActivated,
}: {
  row: AdminAccountRow;
  onActivated: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
}) {
  return (
    <tr className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40">
      <td className="px-4 py-3.5 sm:px-5">
        <p className="text-[12.5px] font-medium leading-[1.5] text-agentos-ink">{row.email}</p>
        <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">с {row.createdAt.slice(0, 10)}</p>
      </td>

      <td className="px-4 py-3.5 sm:px-5">
        <p className="text-[12.5px] leading-[1.5] text-agentos-graphite">{row.clinicName.trim() || '—'}</p>
        {row.domain && <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{row.domain}</p>}
      </td>

      <td className="px-4 py-3.5 sm:px-5">
        <PlanPill plan={row.plan} />
      </td>

      <td className="px-4 py-3.5 text-right sm:px-5">
        <DialogsValue row={row} />
      </td>

      <td className="px-4 py-3.5 sm:px-5">
        <StatusBadge status={row.status} />
      </td>

      <td className="px-4 py-3.5 sm:px-5">
        <ActivatePlanDialog account={row} onActivated={onActivated} />
      </td>
    </tr>
  );
}

/** Мобильная карточка клиента: все обязательные колонки без прокрутки. */
function ClientCard({
  row,
  onActivated,
}: {
  row: AdminAccountRow;
  onActivated: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
}) {
  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">{row.email}</p>
          <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">с {row.createdAt.slice(0, 10)}</p>
        </div>
        <StatusBadge status={row.status} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        <div className="min-w-0">
          <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">Клиника</dt>
          <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
            {row.clinicName.trim() || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">Тариф</dt>
          <dd className="mt-0.5">
            <PlanPill plan={row.plan} />
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">Потрачено диалогов</dt>
          <dd className="mt-0.5">
            <DialogsValue row={row} />
          </dd>
        </div>
        {row.domain && (
          <div className="min-w-0">
            <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">Домен</dt>
            <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">{row.domain}</dd>
          </div>
        )}
      </dl>

      <div className="mt-3 flex justify-end">
        <ActivatePlanDialog account={row} onActivated={onActivated} />
      </div>
    </li>
  );
}

function PlanPill({ plan }: { plan: AdminAccountRow['plan'] }) {
  return (
    <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] font-medium text-agentos-graphite">
      {ADMIN_PLAN_LABELS[plan]}
    </span>
  );
}

function StatusBadge({ status }: { status: AdminAccountRow['status'] }) {
  const meta = ADMIN_STATUS_META[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function DialogsValue({ row }: { row: AdminAccountRow }) {
  return (
    <>
      <span className="text-[13px] font-medium tabular-nums text-agentos-ink">{row.dialogsUsed}</span>
      {row.plan === 'free' ? (
        <span className="text-[11px] tabular-nums text-agentos-subtle"> / {row.dialogLimit}</span>
      ) : (
        <span className="ml-1.5 text-[11px] text-agentos-subtle">без лимита</span>
      )}
    </>
  );
}

function TableSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-44 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-32 animate-pulse rounded bg-agentos-soft" />
          <div className="h-5 w-16 animate-pulse rounded-full bg-agentos-soft" />
          <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-agentos-soft" />
          <div className="h-5 w-24 animate-pulse rounded-full bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Users size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-[1.6] text-agentos-muted">{description}</p>
      {action}
    </div>
  );
}
