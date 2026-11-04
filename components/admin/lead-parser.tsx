'use client';

/**
 * UI парсера чат-виджетов — внутренний инструмент админки.
 *
 * Живёт только в /admin (вкладка «Лиды (Парсер)» и /admin/leads). Из
 * клиентского кабинета ссылка убрана, а /api/parser дополнительно требует
 * admin_token: страница — не единственная защита.
 *
 * Слева — список URL, справа — таблица результатов. Вся тяжёлая работа
 * происходит в /api/parser: браузер не может скачивать чужие страницы из-за
 * CORS, поэтому клиент только отправляет список и показывает ответ.
 *
 * Проверка последовательная (по 1 секунде на сайт), поэтому для 20 адресов
 * ожидание может быть долгим — таймер в кнопке показывает, что процесс жив.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CircleAlert, Globe, Loader2, Search } from 'lucide-react';

import {
  MAX_PARSER_URLS,
  WIDGET_LABELS,
  normalizeWidgetUrl,
  type ParserResponse,
  type ParserRow,
  type ParserStatus,
} from '@/lib/chat-widgets';
import type { Language } from '@/lib/i18n';
import { publicPath } from '@/lib/site';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import type { AdminMessages } from '@/lib/admin-i18n';
import { Card } from './ui';

const EXAMPLE_URLS = [
  'https://astradentalclinic.com/',
  'https://biltmore.ge/',
  'https://google.com',
].join('\n');

/** Точки статуса; подписи — из словаря, чтобы строка переводилась на рендере. */
const STATUS_DOTS: Record<ParserStatus, string> = {
  success: 'bg-agentos-up',
  empty: 'bg-agentos-faint',
  error: 'bg-agentos-down',
};

type Phase = 'idle' | 'running' | 'done';

interface ParsedInput {
  urls: string[];
  invalid: string[];
}

/** Разбирает textarea: одна строка — один URL, дубликаты схлопываются. */
function parseInput(value: string): ParsedInput {
  const seen = new Set<string>();
  const urls: string[] = [];
  const invalid: string[] = [];

  value.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const url = normalizeWidgetUrl(trimmed);
    if (!url) {
      invalid.push(trimmed);
      return;
    }
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  });

  return { urls, invalid };
}

function prettyUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

function formatElapsed(ms: number, t: AdminMessages): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return t.leadParser.seconds(String(seconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatDuration(ms: number, lang: Language, t: AdminMessages): string {
  if (ms < 1000) return t.leadParser.underOneSecond;
  const decimal = lang === 'en' ? '.' : ',';
  return t.leadParser.seconds((ms / 1000).toFixed(1).replace('.', decimal));
}

export default function ChatWidgetsFinder() {
  const { lang, t } = useAdminI18n();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [rows, setRows] = useState<ParserRow[]>([]);
  const [formError, setFormError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [notice, setNotice] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);

  // Уход со страницы не должен оставлять висящий fetch и интервал.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const parsedInput = parseInput(text);
  const urlCount = parsedInput.urls.length;
  const overLimit = urlCount > MAX_PARSER_URLS;
  const isRunning = phase === 'running';

  const foundCount = rows.filter((row) => row.status === 'success').length;
  const emptyCount = rows.filter((row) => row.status === 'empty').length;
  const errorCount = rows.filter((row) => row.status === 'error').length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isRunning) return;

    if (parsedInput.invalid.length > 0) {
      const preview = parsedInput.invalid.slice(0, 3).join(', ');
      setFormError(t.leadParser.invalidUrls(preview, parsedInput.invalid.length > 3));
      return;
    }
    if (urlCount === 0) {
      setFormError(t.leadParser.emptyError);
      return;
    }
    if (overLimit) {
      setFormError(t.leadParser.limitError(MAX_PARSER_URLS));
      return;
    }

    const urls = parsedInput.urls;
    setFormError('');
    setRequestError('');
    setNotice('');
    setRows([]);
    setPhase('running');
    setElapsedMs(0);

    startedAtRef.current = Date.now();
    timerRef.current = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, 250);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(publicPath('/api/parser/'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ urls }),
        signal: controller.signal,
        cache: 'no-store',
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(t.leadParser.apiUnavailable(response.status));
      }

      const payload = (await response.json()) as ParserResponse;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || t.leadParser.apiError(response.status));
      }

      setRows(payload.rows);
      setPhase('done');

      if (!payload.saved) {
        setNotice(t.leadParser.notSaved(payload.saveError ?? t.leadParser.saveError));
      } else if (payload.savedCount > 0) {
        setNotice(t.leadParser.saved(payload.savedCount));
      }
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        setRequestError(t.leadParser.cancelled);
        setPhase('idle');
        setRows([]);
      } else {
        setRequestError(caught instanceof Error ? caught.message : t.leadParser.failed);
        setPhase('idle');
      }
    } finally {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      abortRef.current = null;
    }
  }

  function cancel() {
    abortRef.current?.abort();
  }

  function reset() {
    setRows([]);
    setPhase('idle');
    setRequestError('');
    setNotice('');
    setElapsedMs(0);
  }

  return (
    <div className="space-y-4">
      <p className="sr-only" role="status" aria-live="polite">
        {phase === 'done'
          ? t.leadParser.summary(rows.length, foundCount, errorCount)
          : ''}
      </p>

      {phase === 'done' && rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label={t.leadParser.checked} value={rows.length} />
          <Metric label={t.leadParser.withWidget} value={foundCount} />
          <Metric label={t.leadParser.withoutWidget} value={emptyCount} />
          <Metric label={t.leadParser.errors} value={errorCount} tone={errorCount > 0 ? 'down' : undefined} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
        <Card>
          <form onSubmit={handleSubmit} className="p-5 sm:p-6" noValidate>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">{t.leadParser.formTitle}</h2>
              <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
                {t.leadParser.formSubtitle}
              </p>
            </div>
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium tabular-nums',
                overLimit
                  ? 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down'
                  : 'border-agentos-line bg-agentos-bg text-agentos-subtle',
              )}
            >
              {urlCount} / {MAX_PARSER_URLS}
            </span>
          </div>

          <label htmlFor="parser-urls" className="sr-only">
            {t.leadParser.urlsAria}
          </label>
          <textarea
            id="parser-urls"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (formError) setFormError('');
            }}
            spellCheck={false}
            rows={9}
            placeholder={'https://company.ge\nhttps://hotel.ge\nhttps://google.com'}
            aria-describedby="parser-hint"
            aria-invalid={formError ? true : undefined}
            disabled={isRunning}
            className="mt-4 block min-h-[210px] w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3.5 py-3 font-mono text-[12.5px] leading-[1.75] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p id="parser-hint" className="text-[11px] leading-[1.5] text-agentos-subtle">
              {t.leadParser.hint}
            </p>
            <button
              type="button"
              onClick={() => {
                setText(EXAMPLE_URLS);
                setFormError('');
              }}
              disabled={isRunning}
              className="-my-1 rounded-[3px] py-1 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:opacity-50"
            >
              {t.leadParser.insertExample}
            </button>
          </div>

          {formError && (
            <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-[1.5] text-agentos-down" role="alert">
              <CircleAlert size={13} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={isRunning}
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-70"
          >
            {isRunning ? (
              <>
                <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                {t.leadParser.checking(formatElapsed(elapsedMs, t))}
              </>
            ) : (
              <>
                <Search size={15} strokeWidth={1.8} aria-hidden="true" />
                {t.leadParser.start}
              </>
            )}
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={cancel}
              className="mt-2 h-9 w-full rounded-control border border-agentos-line text-[12px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {t.common.cancel}
            </button>
          )}

          <p className="mt-4 border-t border-agentos-line pt-3 text-[11px] leading-[1.6] text-agentos-subtle">
            {t.leadParser.signatures}
          </p>
          </form>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">{t.leadParser.results}</h2>
              {isRunning && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10.5px] text-agentos-muted">
                  <Loader2 size={11} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                  <span role="status">{t.leadParser.inProgress}</span>
                </span>
              )}
              {phase === 'done' && (
                <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10.5px] tabular-nums text-agentos-subtle">
                  {t.leadParser.siteCount(rows.length)}
                </span>
              )}
            </div>
            {phase === 'done' && rows.length > 0 && (
              <button
                type="button"
                onClick={reset}
                className="-my-1 rounded-[3px] py-1 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {t.leadParser.clear}
              </button>
            )}
          </div>

          {notice && !isRunning && (
            <p className="border-b border-agentos-line bg-agentos-soft/50 px-5 py-2 text-[11px] leading-[1.5] text-agentos-muted sm:px-6">
              {notice}
            </p>
          )}

          {requestError && (
            <div
              role="alert"
              className="flex items-start gap-2 border-b border-agentos-line bg-agentos-down/5 px-5 py-3 text-[12px] leading-[1.6] text-agentos-down sm:px-6"
            >
              <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{requestError}</span>
            </div>
          )}

          {isRunning ? (
            <SkeletonResults count={Math.min(Math.max(urlCount, 1), 3)} />
          ) : rows.length > 0 ? (
            <ResultsTable rows={rows} />
          ) : (
            <EmptyState />
          )}
        </Card>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: 'down' }) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
      <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">{label}</p>
      <p
        className={cn(
          'mt-1 text-[22px] font-semibold leading-none tracking-[-0.8px] tabular-nums',
          tone === 'down' && value > 0 ? 'text-agentos-down' : 'text-agentos-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function SkeletonResults({ count }: { count: number }) {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-5 py-4 sm:px-6">
          <div className="h-3.5 flex-1 animate-pulse rounded bg-agentos-soft" />
          <div className="h-5 w-20 animate-pulse rounded-full bg-agentos-soft" />
          <div className="h-3.5 w-16 animate-pulse rounded bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  const { t } = useAdminI18n();

  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Search size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{t.leadParser.emptyTitle}</p>
      <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-[1.6] text-agentos-muted">
        {t.leadParser.emptyText}
      </p>
    </div>
  );
}

function ResultsTable({ rows }: { rows: ParserRow[] }) {
  const { t } = useAdminI18n();

  return (
    <div className="overflow-x-auto max-sm:overflow-visible">
      <table className="w-full min-w-[600px] border-collapse text-left max-sm:min-w-0">
        <caption className="sr-only">{t.leadParser.tableCaption}</caption>
        <thead className="max-sm:hidden">
          <tr className="border-b border-agentos-line bg-agentos-bg/60">
            <th
              scope="col"
              className="px-5 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-6"
            >
              {t.leadParser.thUrl}
            </th>
            <th
              scope="col"
              className="px-5 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-6"
            >
              {t.leadParser.thWidget}
            </th>
            <th
              scope="col"
              className="px-5 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-6"
            >
              {t.leadParser.thStatus}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ResultRow key={row.url} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultRow({ row }: { row: ParserRow }) {
  const { lang, t } = useAdminI18n();
  const dot = STATUS_DOTS[row.status];

  return (
    <tr className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40 max-sm:block max-sm:py-1.5">
      <td className="px-5 py-3.5 sm:px-6 max-sm:block max-sm:px-4 max-sm:pb-1 max-sm:pt-2">
        <div className="flex items-start gap-2.5">
          <Globe size={14} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-faint" aria-hidden="true" />
          <div className="min-w-0">
            <a
              href={row.url}
              target="_blank"
              rel="noreferrer"
              title={row.url}
              className="block break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {prettyUrl(row.url)}
            </a>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] text-agentos-subtle">
              {row.httpStatus ? <span>HTTP {row.httpStatus}</span> : null}
              {typeof row.durationMs === 'number' ? <span>{formatDuration(row.durationMs, lang, t)}</span> : null}
            </p>
          </div>
        </div>
      </td>

      <td className="px-5 py-3.5 sm:px-6 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:px-4 max-sm:py-1">
        <span className="hidden w-[64px] shrink-0 pt-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle max-sm:block">
          {t.leadParser.widget}
        </span>
        {row.widgets.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {row.widgets.map((widget) => (
              <span
                key={widget}
                className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] font-medium text-agentos-graphite"
              >
                {WIDGET_LABELS[widget]}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-[12px] text-agentos-faint">—</span>
        )}
      </td>

      <td className="px-5 py-3.5 sm:px-6 max-sm:flex max-sm:items-start max-sm:gap-3 max-sm:px-4 max-sm:py-1">
        <span className="hidden w-[64px] shrink-0 pt-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle max-sm:block">
          {t.leadParser.thStatus}
        </span>
        <div className="flex items-start gap-1.5">
          <span className={cn('mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full', dot)} aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-agentos-graphite">{t.leadParser.statuses[row.status]}</p>
            {row.error && (
              <p
                className="mt-0.5 max-w-[220px] text-[10.5px] leading-[1.5] text-agentos-subtle"
                title={row.error}
              >
                {row.error}
              </p>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}
