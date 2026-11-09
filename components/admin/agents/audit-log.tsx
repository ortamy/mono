'use client';

import { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';

import { fetchAdminAgentAudit, seedAdminDemoData } from '@/lib/admin/client';
import type { AgentAuditEntry } from '@/lib/agents/audit';
import type { AgentRun } from '@/lib/agents/types';
import { localeTag, type Language } from '@/lib/i18n';
import { useAdminI18n } from '../i18n';

/** Аудит различает запуски в одну минуту — поэтому секунды, не только часы. */
function formatTimestamp(value: string, lang: Language): string {
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return value;
  }
}

/** Статусные токены темы: up/down семантические, timeout — янтарный warn. */
const STATUS_PILL: Record<AgentRun['status'], string> = {
  success: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  failed: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  running: 'border-agentos-line bg-agentos-bg text-agentos-ink',
  timeout: 'border-agentos-line bg-agentos-bg text-agentos-warn',
};

const STATUS_DOT: Record<AgentRun['status'], string> = {
  success: 'bg-agentos-up',
  failed: 'bg-agentos-down',
  running: 'bg-agentos-up animate-pulse',
  timeout: 'bg-agentos-warn',
};

/**
 * Демо-кнопка — только для разработки и стендов.
 *
 * Next инлайнит NODE_ENV в клиентский бандл на этапе сборки, поэтому в
 * production-сборке этой кнопки не будет вовсе, а не «спрячется» стилями.
 */
const SEED_VISIBLE =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEMO_SEED === '1';

/**
 * Журнал аудита агентов: каждая строка — запись `agent_runs`.
 *
 * Таблица намеренно плоская (Время / Агент / Действие / Статус): это аудит, а
 * не карточки. На узких экранах строки превращаются в список с подписями
 * колонок — горизонтального скролла на 360px быть не должно.
 */
export default function AuditLog() {
  const { lang, t } = useAdminI18n();
  const copy = t.agents.audit;

  const [entries, setEntries] = useState<AgentAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState('');
  const [seedError, setSeedError] = useState('');

  /** Ручное обновление: загрузку показываем явно, чтобы клик был заметен. */
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await fetchAdminAgentAudit();
    if (result.ok) {
      setEntries(result.entries);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  // Первый запрос — без setLoading(true) в теле эффекта: начальное состояние уже
  // true, а синхронный setState в эффекте запрещён react-hooks/set-state-in-effect.
  useEffect(() => {
    let cancelled = false;
    void fetchAdminAgentAudit().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setEntries(result.entries);
      } else {
        setError(result.error);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Заполнение демо-данными: сервер пишет 5 запусков и 2 заявки с недавними
   * датами. После успеха перечитываем журнал, чтобы записи появились сразу, без
   * перезагрузки страницы.
   */
  async function handleSeed() {
    if (seeding) return;

    setSeeding(true);
    setSeedNotice('');
    setSeedError('');

    const result = await seedAdminDemoData();
    setSeeding(false);

    if (result.ok) {
      setSeedNotice(copy.seeded(result.agentRuns, result.leads));
      void load();
      return;
    }

    if (result.disabled) {
      setSeedNotice(copy.seedDisabled);
      return;
    }

    setSeedError(result.error || copy.seedFailed);
  }

  const cellLabel =
    'hidden w-[78px] shrink-0 pt-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle max-sm:block';

  return (
    <section aria-labelledby="admin-heading-audit">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-audit"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || seeding}
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink disabled:opacity-50"
        >
          <RefreshCw size={14} aria-hidden="true" />
          {copy.refresh}
        </button>
      </div>

      {SEED_VISIBLE && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-dashed border-agentos-line bg-agentos-card px-3 py-2">
          <p className="max-w-[560px] text-[11px] leading-[1.5] text-agentos-subtle">
            {copy.seedHint}
          </p>
          <button
            type="button"
            onClick={() => void handleSeed()}
            disabled={seeding}
            aria-busy={seeding}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[11.5px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink disabled:cursor-not-allowed disabled:opacity-60"
          >
            {seeding ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" />
            ) : (
              <Database size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
            {seeding ? copy.seeding : copy.seedButton}
          </button>
        </div>
      )}

      {seedNotice && (
        <p role="status" className="mb-3 text-[12px] leading-[1.5] text-agentos-muted">
          {seedNotice}
        </p>
      )}
      {seedError && (
        <p role="alert" className="mb-3 text-[12px] leading-[1.5] text-agentos-down">
          {t.errors.map(seedError)}
        </p>
      )}

      {error && !loading && (
        <p
          role="alert"
          className="mb-4 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12.5px] text-agentos-down"
        >
          {t.errors.map(error)}
        </p>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
          <ThinkingOrb state="working" size={20} label="Загрузка" /> {copy.loading}
        </p>
      ) : entries.length === 0 ? (
        <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
          <p className="text-[13px] text-agentos-muted">{copy.empty}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-agentos-line bg-agentos-card max-sm:overflow-visible">
          <table className="w-full min-w-[660px] border-collapse text-left max-sm:min-w-0">
            <caption className="sr-only">{copy.heading}</caption>
            <thead className="max-sm:hidden">
              <tr className="border-b border-agentos-line bg-agentos-bg/60">
                <th
                  scope="col"
                  className="py-2.5 pl-5 pr-4 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle"
                >
                  {copy.timestamp}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle"
                >
                  {copy.agent}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle"
                >
                  {copy.action}
                </th>
                <th
                  scope="col"
                  className="py-2.5 pl-4 pr-5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle"
                >
                  {copy.status}
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr
                  key={entry.id}
                  className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40 max-sm:block max-sm:py-1.5"
                >
                  <td className="whitespace-nowrap py-3 pl-5 pr-4 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:whitespace-normal max-sm:px-4 max-sm:pb-1 max-sm:pt-2">
                    <span className={cellLabel}>{copy.timestamp}</span>
                    <time
                      dateTime={entry.createdAt}
                      className="text-[11.5px] tabular-nums text-agentos-muted"
                    >
                      {formatTimestamp(entry.createdAt, lang)}
                    </time>
                  </td>

                  <td className="px-4 py-3 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:px-4 max-sm:py-1">
                    <span className={cellLabel}>{copy.agent}</span>
                    <div className="min-w-0">
                      <p
                        className="truncate text-[12.5px] font-medium text-agentos-ink"
                        title={entry.agentName}
                      >
                        {entry.agentName}
                      </p>
                      <p
                        className="mt-0.5 truncate font-mono text-[10.5px] text-agentos-subtle"
                        title={entry.agentSlug}
                      >
                        {entry.agentSlug}
                      </p>
                    </div>
                  </td>

                  <td className="px-4 py-3 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:px-4 max-sm:py-1">
                    <span className={cellLabel}>{copy.action}</span>
                    <div className="min-w-0">
                      <p className="text-[12px] leading-[1.5] text-agentos-graphite">
                        {copy.actions[entry.action]}
                      </p>
                      {entry.error && (
                        <p
                          className="mt-0.5 line-clamp-2 max-w-[260px] text-[10.5px] leading-[1.5] text-agentos-subtle"
                          title={entry.error}
                        >
                          {entry.error}
                        </p>
                      )}
                    </div>
                  </td>

                  <td className="py-3 pl-4 pr-5 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:px-4 max-sm:py-1">
                    <span className={cellLabel}>{copy.status}</span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] ${STATUS_PILL[entry.status]}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[entry.status]}`}
                        aria-hidden="true"
                      />
                      {copy.statuses[entry.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
