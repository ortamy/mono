'use client';

import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  CircleAlert,
  CreditCard,
  IdCard,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { EXPIRING_SOON_DAYS, daysUntilExpiry } from '@/lib/accounts/lifecycle';
import {
  ADMIN_STATUS_META,
  type AdminAccountRow,
  type AdminAccountStatus,
  type PaidPlan,
} from '@/lib/admin/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { IntelligenceBadge, intelligenceLabel } from '@/components/ui/intelligence-badge';
import { AccountDrawer } from './account-drawer';
import ActivatePlanDialog from './activate-plan-dialog';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Клиенты»: все аккаунты из файлового стора.
 *
 * Данные приходят пропсом из защищённого /api/admin/overview — компонент не
 * делает собственных запросов и не знает, откуда взялся список. Фильтры
 * локальные: база небольшая, серверный поиск здесь только усложнил бы код.
 *
 * Подписи тарифов и статусов переводятся по ключу: ADMIN_PLAN_LABELS и
 * ADMIN_STATUS_META — общие с сервером константы, их текст не меняем.
 *
 * ── Раскладка (pre-flight аудит плотности) ──────────────────────────────────
 *
 * Семь колонок, `table-fixed` + `colgroup`. Замер в Chromium на 1280 px:
 * рабочая ширина таблицы — 962 px (сайдбар 268, поля страницы 48, рамка
 * карточки), высота каждой строки — 56 px, бейджи — 24 px, горизонтальной
 * прокрутки нет ни на 1280, ни на 1440.
 *
 * Проценты подобраны под самый длинный бейдж каждой колонки на 11 px, а не «на
 * глаз»; в скобках — фактическая ширина бейджа из замера:
 *
 *   Клиент 30.5 · Тариф 11 · Уровень 13.5 · Оплата 9 · Диалоги 9.5 ·
 *   Статус 16.5 · Действия 10
 *
 * «Пробный период» (127 px) и «Виджет выключен» (125 px) — самые широкие
 * статусы, «Super Smart» — 99 px: колонки дают им 2–5 px запаса на 930 px.
 * Минимальная ширина — 940 px: ниже (планшет 1024) включается горизонтальная
 * прокрутка, а на 1280 и 1440 её нет.
 *
 * Строка — ровно 56 px (`h-14` на `tr`, `align-middle` на ячейках): два уровня
 * текста в «Клиенте» (13 + 11 px) и один бейдж 24 px в остальных колонках
 * укладываются в неё без переносов. Дата регистрации отдельной колонкой не
 * выносится: восьмая колонка отнимает ~8 % у «Клиента» и заставляет бейджи
 * тарифа/уровня ужиматься ниже читаемого — дата живёт в тултипе первой строки
 * и в карточке клиента (там же, где остальные поля досье).
 */

const STATUS_FILTER_IDS: (AdminAccountStatus | 'all')[] = [
  'all',
  'active',
  'trial',
  'limit',
  'expired',
  'blocked',
  'disabled',
];

/** Кнопка-действие строки: 32×32, только иконка, подпись в `aria-label`. */
const ROW_ACTION =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/** Дата без времени из БД (`YYYY-MM-DD`) — полдень локального времени. */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

/** Длинная дата — для `title` и карточки: «2 нояб. 2026 г.». */
function dayLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Короткая дата для плотной таблицы: `02.11.26` в RU, `11/02/26` в EN.
 * Порядок частей задаёт локаль, поэтому дата не читается как «месяц/день».
 */
function shortDay(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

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
  const { t } = useAdminI18n();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<AdminAccountStatus | 'all'>('all');
  const [notice, setNotice] = useState('');
  const [drawerId, setDrawerId] = useState<string | null>(null);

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

  /**
   * Карточка берёт строку из свежих пропсов, а не из снимка на момент клика:
   * после `onRefresh()` новый срок и статус блокировки видны сразу.
   */
  const drawerRow = drawerId ? rows.find((row) => row.id === drawerId) ?? null : null;

  function handleActivated(email: string, _plan: PaidPlan, telegram?: { ok: boolean; error?: string }) {
    const label = 'Agent OS';
    setNotice(
      telegram && !telegram.ok
        ? t.clients.activatedTelegram(label, email, telegram.error ?? t.clients.telegramUnknown)
        : t.clients.activated(label, email),
    );
    onRefresh();
  }

  return (
    <section aria-labelledby="admin-heading-clients">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-clients" className="text-lead font-semibold text-agentos-ink">
            {t.clients.heading}
          </h2>
          <p className="mt-1 text-caption text-agentos-muted">
            {t.clients.subtitleBefore}
            <code className="font-mono text-meta">{t.clients.subtitleCode}</code>
            {t.clients.subtitleAfter}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-meta tabular-nums text-agentos-muted">
            {t.clients.accountCount(rows.length)}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-3 text-caption text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-upLine bg-agentos-upSoft px-4 py-3 text-caption text-agentos-upText"
        >
          <BadgeCheck size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={16}
              strokeWidth={1.8}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-agentos-faint"
            />
            <label htmlFor="admin-clients-search" className="sr-only">
              {t.clients.searchLabel}
            </label>
            <input
              id="admin-clients-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t.clients.searchPlaceholder}
              className="h-9 w-full rounded-control border border-agentos-line bg-agentos-bg pl-9 pr-3 text-caption text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite"
            />
          </div>

          <label htmlFor="admin-clients-status" className="sr-only">
            {t.clients.statusFilterAria}
          </label>
          <select
            id="admin-clients-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as AdminAccountStatus | 'all')}
            className="h-9 rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-caption text-agentos-graphite focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite"
          >
            {STATUS_FILTER_IDS.map((id) => (
              <option key={id} value={id}>
                {t.clients.filters[id]}
              </option>
            ))}
          </select>

          {filtered && (
            <span className="text-meta tabular-nums text-agentos-subtle">
              {t.clients.shownOf(visibleRows.length, rows.length)}
            </span>
          )}
        </div>

        {loading && rows.length === 0 ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState title={t.clients.emptyTitle} description={t.clients.emptyText} />
        ) : visibleRows.length === 0 ? (
          <EmptyState
            title={t.clients.notFoundTitle}
            description={t.clients.notFoundText}
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatus('all');
                }}
                className="mt-3 inline-flex h-9 items-center rounded-control border border-agentos-line px-3 text-caption font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite"
              >
                {t.clients.resetFilters}
              </button>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[940px] table-fixed border-collapse text-left">
                <caption className="sr-only">{t.clients.tableCaption}</caption>
                <colgroup>
                  <col className="w-[30.5%]" />
                  <col className="w-[11%]" />
                  <col className="w-[13.5%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[16.5%]" />
                  <col className="w-[10%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-agentos-line bg-agentos-soft">
                    <Th>{t.clients.thClient}</Th>
                    <Th>{t.clients.thPlan}</Th>
                    <Th>{t.clients.thLevel}</Th>
                    <Th>{t.clients.thPaid}</Th>
                    <Th className="text-right">{t.clients.thDialogs}</Th>
                    <Th>{t.clients.thStatus}</Th>
                    <Th className="text-right">{t.clients.thActions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <ClientRow
                      key={row.id}
                      row={row}
                      onActivated={(plan, telegram) => handleActivated(row.email, plan, telegram)}
                      onOpen={() => setDrawerId(row.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* На телефоне пять колонок не помещаются: вместо горизонтальной
                прокрутки раскладываем строку карточкой — все требуемые поля
                (компания, тариф, диалоги, статус) остаются видимыми. */}
            <ul className="divide-y divide-agentos-line sm:hidden">
              {visibleRows.map((row) => (
                <ClientCard
                  key={row.id}
                  row={row}
                  onActivated={(plan, telegram) => handleActivated(row.email, plan, telegram)}
                  onOpen={() => setDrawerId(row.id)}
                />
              ))}
            </ul>
          </>
        )}
      </Card>

      {loading && rows.length > 0 && (
        <p className="mt-3 inline-flex items-center gap-2 text-meta text-agentos-subtle">
          <ThinkingOrb state="working" size={20} label="Загрузка" />
          {t.clients.updating}
        </p>
      )}

      {drawerRow && (
        <AccountDrawer
          key={drawerRow.id}
          row={drawerRow}
          onClose={() => setDrawerId(null)}
          onChanged={onRefresh}
        />
      )}
    </section>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'whitespace-nowrap px-3 py-2.5 text-eyebrow uppercase text-agentos-subtle',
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
  onOpen,
}: {
  row: AdminAccountRow;
  onActivated: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
  onOpen: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const clinic = row.clinicName.trim();
  const levelTitle =
    row.intelligenceLevelPurchased === null
      ? `${intelligenceLabel(row.intelligenceLevel)} · ${t.ops.account.intelligenceAuto}`
      : intelligenceLabel(row.intelligenceLevel);

  return (
    <tr className="h-14 whitespace-nowrap border-b border-agentos-line last:border-0 hover:bg-agentos-soft">
      <td className="px-3 align-middle">
        <div className="min-w-0">
          <p
            className={cn(
              'truncate text-small font-medium text-agentos-ink',
              !clinic && 'font-normal text-agentos-subtle',
            )}
            title={
              row.blocked
                ? t.ops.account.blockedBanner((row.blockedReason ?? '').trim() || '—')
                : t.clients.since(dayLabel(row.createdAt, lang))
            }
          >
            {clinic || '—'}
          </p>
          <p className="mt-0.5 truncate text-meta text-agentos-subtle" title={row.email}>
            {row.email}
          </p>
        </div>
      </td>

      <td className="px-3 align-middle">
        <Badge
          tone={row.osStatus || row.plan !== 'free' ? 'accent' : 'muted'}
          truncate
          title={row.osStatus ? 'Agent OS' : t.plans[row.plan]}
        >
          {row.osStatus ? 'Agent OS' : t.plans[row.plan]}
        </Badge>
      </td>

      <td className="px-3 align-middle">
        <IntelligenceBadge
          level={row.intelligenceLevel}
          size="sm"
          muted={row.intelligenceLevelPurchased === null}
          title={levelTitle}
        />
      </td>

      <td className="px-3 align-middle">
        <PaidUntil row={row} />
      </td>

      <td className="whitespace-nowrap px-3 text-right align-middle">
        <DialogsValue row={row} />
      </td>

      <td className="px-3 align-middle">
        <StatusBadge status={row.status} />
      </td>

      <td className="px-3 align-middle">
        <div className="flex items-center justify-end gap-1">
          <ActivatePlanDialog
            account={row}
            onActivated={onActivated}
            trigger={
              <button
                type="button"
                className={ROW_ACTION}
                aria-label={t.clients.actionPlan}
                title={t.clients.actionPlan}
              >
                <CreditCard size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            }
          />
          <OpenCardButton onClick={onOpen} icon />
        </div>
      </td>
    </tr>
  );
}

/** Мобильная карточка клиента: все обязательные колонки без прокрутки. */
function ClientCard({
  row,
  onActivated,
  onOpen,
}: {
  row: AdminAccountRow;
  onActivated: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
  onOpen: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const clinic = row.clinicName.trim();

  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              'truncate text-small font-medium text-agentos-ink',
              !clinic && 'font-normal text-agentos-subtle',
            )}
            title={
              row.blocked
                ? t.ops.account.blockedBanner((row.blockedReason ?? '').trim() || '—')
                : clinic || row.email
            }
          >
            {clinic || '—'}
          </p>
          <p className="mt-0.5 truncate text-meta text-agentos-subtle" title={row.email}>
            {row.email}
          </p>
        </div>
        <StatusBadge status={row.status} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        <div className="min-w-0">
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.clients.domain}</dt>
          <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
            {row.domain.trim() || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.clients.thPlan}</dt>
          <dd className="mt-0.5">
            <Badge size="sm" tone={row.osStatus || row.plan !== 'free' ? 'accent' : 'muted'} truncate>
              {row.osStatus ? 'Agent OS' : t.plans[row.plan]}
            </Badge>
          </dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.clients.thLevel}</dt>
          <dd className="mt-0.5">
            <IntelligenceBadge
              level={row.intelligenceLevel}
              size="xs"
              muted={row.intelligenceLevelPurchased === null}
            />
          </dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.ops.account.paidUntil}</dt>
          <dd className="mt-0.5">
            <PaidUntil row={row} />
          </dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.clients.thDialogs}</dt>
          <dd className="mt-0.5">
            <DialogsValue row={row} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-eyebrow uppercase text-agentos-subtle">{t.ops.account.createdLabel}</dt>
          <dd className="mt-0.5 whitespace-nowrap text-caption tabular-nums text-agentos-graphite">
            {shortDay(row.createdAt, lang)}
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap justify-end gap-1.5">
        <ActivatePlanDialog account={row} onActivated={onActivated} />
        <OpenCardButton onClick={onOpen} />
      </div>
    </li>
  );
}

/**
 * «Карточка»: открывает панель клиента с платежами и блокировкой.
 * `icon` — табличная версия: 32×32, подпись уходит в `aria-label`/`title`.
 */
function OpenCardButton({ onClick, icon = false }: { onClick: () => void; icon?: boolean }) {
  const { t } = useAdminI18n();

  if (icon) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={ROW_ACTION}
        aria-label={t.clients.actionCard}
        title={t.clients.actionCard}
      >
        <IdCard size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
    >
      <IdCard size={16} strokeWidth={1.8} aria-hidden="true" />
      {t.ops.account.open}
    </button>
  );
}

/**
 * Срок подписки. Просроченная дата красная; состояние «истекает» получает
 * второй строкой бейдж 20 px — так строка остаётся 56 px, а дата не обрастает
 * третьим элементом. Отдельного бейджа «Оплата истекла» нет: красная дата —
 * сигнал, а в колонке «Статус» истечение видно, если у статуса нет более
 * приоритетного состояния (в `adminRowOf` блокировка и выключенный виджет
 * важнее истечения).
 */
function PaidUntil({ row }: { row: AdminAccountRow }) {
  const { lang, t } = useAdminI18n();
  const value = row.paidUntil ?? null;

  if (!value) {
    return (
      <span
        className="whitespace-nowrap text-meta text-agentos-subtle"
        title={t.ops.account.noPaidUntil}
      >
        —
      </span>
    );
  }

  const days = daysUntilExpiry(value);
  const expired = days !== null && days <= 0;
  const expiring = days !== null && days > 0 && days <= EXPIRING_SOON_DAYS;
  const date = shortDay(value, lang);

  return (
    <div className="flex flex-col items-start gap-0.5">
      <span
        className={cn(
          'whitespace-nowrap text-meta tabular-nums',
          expired ? 'text-agentos-down' : 'text-agentos-graphite',
        )}
        title={t.ops.account.periodInfo(dayLabel(value, lang))}
      >
        {date}
        {row.paidUntilDerived && (
          <span title={t.ops.account.paidUntilDerived} aria-hidden="true">
            {' *'}
          </span>
        )}
      </span>
      {expiring && (
        <Badge size="sm" tone="muted">
          {t.clients.expiringSoon}
        </Badge>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: AdminAccountRow['status'] }) {
  const { t } = useAdminI18n();
  const meta = ADMIN_STATUS_META[status];
  const label = t.statuses[status];

  return (
    <Badge dot dotClassName={meta.dot} title={label} className={meta.pill} truncate>
      {label}
    </Badge>
  );
}

function DialogsValue({ row }: { row: AdminAccountRow }) {
  const { t } = useAdminI18n();

  return (
    <span className="tabular-nums" title={row.osStatus || row.plan !== 'free' ? t.clients.unlimited : undefined}>
      <span className="text-small font-medium text-agentos-ink">{row.dialogsUsed}</span>
      <span className="text-meta text-agentos-subtle">
        {row.osStatus || row.plan !== 'free' ? ' / ∞' : ` / ${row.dialogLimit}`}
      </span>
    </span>
  );
}

function TableSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex h-14 items-center gap-6 px-4 sm:px-5">
          <div className="h-3.5 w-44 animate-pulse rounded bg-agentos-soft" />
          <div className="h-6 w-16 animate-pulse rounded-full bg-agentos-soft" />
          <div className="h-6 w-24 animate-pulse rounded-full bg-agentos-soft" />
          <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-agentos-soft" />
          <div className="h-6 w-24 animate-pulse rounded-full bg-agentos-soft" />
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
      <p className="mt-4 text-ui font-medium text-agentos-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[380px] text-caption text-agentos-muted">{description}</p>
      {action}
    </div>
  );
}
