'use client';

import { ArrowRight, CheckCircle2, CircleAlert, Gauge } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import type { WatchdogItem, WatchdogStatus } from '@/lib/admin/watchdog';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Баннер Watchdog на «Обзоре».
 *
 * Стоит рядом с CRO-баннером и отвечает на другой вопрос: CRO — «где теряются
 * деньги», Watchdog — «система вообще работает». Поэтому зелёный день занимает
 * одну строку, а красный показывает доказательства по каждой из трёх проверок.
 *
 * Тексты пунктов приходят с сервера (как `primaryAction` у CRO) и написаны
 * по-русски; здесь локализованы только подписи интерфейса. Это осознанно: один
 * расчёт на баннер и на Telegram, иначе каналы со временем разойдутся.
 */

type WatchdogTab = 'tasks' | 'actions' | 'agents' | 'notifications';

/** Куда ведёт кнопка для каждой проверки. */
const CHECK_TAB: Record<WatchdogItem['id'], WatchdogTab> = {
  'overdue-tasks': 'tasks',
  'stale-queue': 'actions',
  'critical-errors': 'agents',
};

const SEVERITY_RANK: Record<WatchdogItem['severity'], number> = { ok: 1, warn: 2, red: 3 };

const TONE = {
  red: {
    section: 'border-agentos-down/40 bg-agentos-down/5',
    icon: 'bg-agentos-down text-white',
    label: 'text-agentos-down',
    button: 'border-agentos-down bg-agentos-down text-white hover:bg-agentos-down/90',
  },
  warn: {
    section: 'border-agentos-line bg-agentos-soft/70',
    icon: 'bg-agentos-ink text-white',
    label: 'text-agentos-graphite',
    button: 'border-agentos-ink bg-agentos-ink text-white hover:bg-agentos-graphite',
  },
  ok: {
    section: 'border-agentos-line bg-agentos-card',
    icon: 'bg-agentos-upText text-white',
    label: 'text-agentos-upText',
    button: 'border-agentos-line bg-agentos-card text-agentos-ink hover:border-agentos-ink/30',
  },
} as const;

const SEVERITY_ICON = {
  ok: CheckCircle2,
  warn: Gauge,
  red: CircleAlert,
} as const;

/**
 * Время проверки в Тбилиси.
 *
 * Формат фиксирован, а не относительный («5 минут назад»): относительное время
 * зависит от `Date.now()` на рендере, а это и запрещено правилом чистоты, и
 * даёт расхождение гидратации. Часовой пояс явный — сервер живёт в UTC.
 */
function checkedLabel(iso: string): string {
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tbilisi',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

/** Пункт, который тянет статус вниз: по нему строится заголовок и кнопка. */
function worstItem(items: readonly WatchdogItem[]): WatchdogItem | null {
  return items.reduce<WatchdogItem | null>(
    (worst, item) =>
      item.severity !== 'ok' && (!worst || SEVERITY_RANK[item.severity] > SEVERITY_RANK[worst.severity])
        ? item
        : worst,
    null,
  );
}

export function WatchdogBanner({
  watchdog,
  loading,
  error,
  onNavigate,
}: {
  watchdog: WatchdogStatus | null;
  loading: boolean;
  error: string;
  onNavigate: (tab: WatchdogTab) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.overview.watchdog;

  if (!watchdog) {
    if (error) {
      return (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/70 px-4 py-2.5 text-[11.5px] text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
          {copy.error}
        </div>
      );
    }
    return (
      <div
        role="status"
        aria-busy={loading}
        className="mt-4 flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[11.5px] text-agentos-subtle"
      >
        {loading ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
        )}
        {copy.loading}
      </div>
    );
  }

  const tone = TONE[watchdog.status];
  const Icon = SEVERITY_ICON[watchdog.status];
  const worst = worstItem(watchdog.items);
  const headline = worst ? worst.title : copy.allClear;

  return (
    <section
      aria-labelledby="admin-watchdog-heading"
      className={cn('mt-4 overflow-hidden rounded-agentos border', tone.section)}
    >
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-control',
              tone.icon,
            )}
            aria-hidden="true"
          >
            <Icon size={17} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className={cn('text-[10px] font-semibold uppercase tracking-[0.14em]', tone.label)}>
              {copy.title} · {copy.status[watchdog.status]}
            </p>
            <h2
              id="admin-watchdog-heading"
              className="mt-1 max-w-[72ch] text-[17px] font-semibold leading-[1.3] tracking-[-0.35px] text-agentos-ink"
            >
              {headline}
            </h2>
            {worst?.hint && (
              <p className="mt-1.5 max-w-[80ch] text-[12px] leading-[1.55] text-agentos-muted">
                {worst.hint}
              </p>
            )}
          </div>
        </div>

        {worst && (
          <button
            type="button"
            onClick={() => onNavigate(CHECK_TAB[worst.id])}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 self-start rounded-agentos border px-3.5 py-2 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
              tone.button,
            )}
          >
            {copy.open}
            <ArrowRight size={12} strokeWidth={1.9} aria-hidden="true" />
          </button>
        )}
      </div>

      <ol className="grid gap-2 border-t border-agentos-line/70 px-5 py-3.5 sm:grid-cols-3">
        {watchdog.items.map((item) => {
          const ItemIcon = SEVERITY_ICON[item.severity];
          return (
            <li key={item.id} className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold leading-[1.4] text-agentos-ink">
                <ItemIcon
                  size={12}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={cn(
                    'shrink-0',
                    item.severity === 'red'
                      ? 'text-agentos-down'
                      : item.severity === 'warn'
                        ? 'text-agentos-graphite'
                        : 'text-agentos-upText',
                  )}
                />
                {copy.checks[item.id]}
              </p>
              <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-muted">{item.title}</p>
              {item.evidence && (
                <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-subtle">
                  {item.evidence}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line/70 px-5 py-2.5 text-[10.5px] text-agentos-faint">
        <span>{copy.checkedAt(checkedLabel(watchdog.checkedAt))}</span>
        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {t.notifications.openFeed}
          <ArrowRight size={11} strokeWidth={1.9} aria-hidden="true" />
        </button>
        {watchdog.warnings.length > 0 && (
          <span className="min-w-0 truncate" title={watchdog.warnings.join(' ')}>
            {copy.dataGaps}: {watchdog.warnings[0]}
          </span>
        )}
      </div>
    </section>
  );
}
