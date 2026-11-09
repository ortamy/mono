'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CircleAlert, MessagesSquare, RefreshCw, X } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { fetchAdminDialogs, fetchAdminThread } from '@/lib/admin/client';
import type { AdminChatMessage, AdminDialogRow } from '@/lib/admin/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Диалоги»: последние разговоры бота из `account_chat_logs` и legacy
 * `chat_logs`.
 *
 * Список и расшифровка — два запроса: список лёгкий, а сообщения тянуть для ста
 * диалогов сразу незачем. Расшифровка открывается модалкой, потому что
 * администратор читает её поверх таблицы и возвращается к списку без потери
 * прокрутки.
 */

/** Дата без времени из БД (`YYYY-MM-DD`) — полдень локального времени. */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function momentLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DialogsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [dialogs, setDialogs] = useState<AdminDialogRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeRow, setActiveRow] = useState<AdminDialogRow | null>(null);
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState('');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);
  const threadRef = useRef(0);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');

    const result = await fetchAdminDialogs({ limit: 100 });

    if (requestRef.current !== requestId) return;

    if (result.ok) {
      setDialogs(result.dialogs);
      loadedRef.current = true;
    } else {
      setError(result.error);
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    void load(loadedRef.current ? 'refresh' : 'initial');
  }, [active, load]);

  function closeThread() {
    // Ответ, пришедший после закрытия, не должен открыть модалку заново.
    threadRef.current += 1;
    setActiveRow(null);
    setMessages([]);
    setThreadError('');
    setThreadLoading(false);
  }

  async function openThread(row: AdminDialogRow) {
    threadRef.current += 1;
    const threadId = threadRef.current;

    setActiveRow(row);
    setMessages([]);
    setThreadError('');
    setThreadLoading(true);

    const result = await fetchAdminThread({ accountId: row.accountId, dialogId: row.dialogId });

    if (threadRef.current !== threadId) return;

    if (result.ok) {
      setMessages(result.messages);
    } else {
      setThreadError(result.error);
    }

    setThreadLoading(false);
  }

  const rows = dialogs ?? [];
  const firstLoad = dialogs === null;

  return (
    <section aria-labelledby="admin-heading-dialogs">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-dialogs" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            {t.ops.dialogs.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.ops.dialogs.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load(dialogs === null ? 'initial' : 'refresh')}
          disabled={refreshing || loading}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
            )}
          {t.common.refresh}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() => void load(dialogs === null ? 'initial' : 'refresh')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading && dialogs === null ? (
        <Card className="mt-4 overflow-hidden">
          <DialogsSkeleton />
        </Card>
      ) : firstLoad ? null : rows.length === 0 ? (
        <Card className="mt-4 overflow-hidden">
          <EmptyState title={t.ops.dialogs.empty} description={t.ops.dialogs.emptyHint} />
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <caption className="sr-only">{t.ops.dialogs.heading}</caption>
              <thead>
                <tr className="border-b border-agentos-line bg-agentos-bg/60">
                  <Th>{t.ops.dialogs.thStarted}</Th>
                  <Th>{t.ops.dialogs.thClient}</Th>
                  <Th>{t.ops.dialogs.thMessages}</Th>
                  <Th>{t.ops.dialogs.thLast}</Th>
                  <Th className="text-right">{t.ops.dialogs.openThread}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={`${row.accountId}:${row.dialogId}`}
                    className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                      {momentLabel(row.startedAt, lang)}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                        {row.accountName.trim() || row.accountEmail || '—'}
                      </p>
                      <p className="mt-0.5 break-all text-[10.5px] text-agentos-subtle">{row.accountEmail}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                      {t.ops.dialogs.messagesCount(row.messageCount)}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="line-clamp-2 max-w-[340px] break-words text-[11.5px] leading-[1.5] text-agentos-muted">
                        {row.lastMessage.trim() || '—'}
                      </p>
                      <p className="mt-0.5 text-[10px] text-agentos-subtle">
                        {row.lastRole === 'user' ? t.ops.dialogs.visitor : t.ops.dialogs.bot}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">
                      <button
                        type="button"
                        onClick={() => void openThread(row)}
                        className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        {t.ops.dialogs.openThread}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-agentos-line sm:hidden">
            {rows.map((row) => (
              <li key={`${row.accountId}:${row.dialogId}`} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                      {row.accountName.trim() || row.accountEmail || '—'}
                    </p>
                    <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">
                      {momentLabel(row.startedAt, lang)}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] tabular-nums text-agentos-graphite">
                    {t.ops.dialogs.messagesCount(row.messageCount)}
                  </span>
                </div>

                <p className="line-clamp-2 mt-2 break-words text-[11.5px] leading-[1.5] text-agentos-muted">
                  {row.lastMessage.trim() || '—'}
                </p>

                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void openThread(row)}
                    className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {t.ops.dialogs.openThread}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Dialog.Root
        open={activeRow !== null}
        onOpenChange={(open) => {
          if (!open) closeThread();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
            <div className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
              <div className="min-w-0">
                <Dialog.Title className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {t.ops.dialogs.threadTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 truncate text-[11.5px] text-agentos-muted">
                  {activeRow ? `${activeRow.accountName.trim() || activeRow.accountEmail} · ` : ''}
                  {t.ops.dialogs.messagesCount(activeRow?.messageCount ?? 0)}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={t.ops.dialogs.closeThread}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={15} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {threadLoading ? (
                <p className="inline-flex items-center gap-2 text-[12px] text-agentos-muted">
                  <ThinkingOrb state="working" size={20} label="Загрузка" />
                  {t.ops.dialogs.threadLoading}
                </p>
              ) : threadError ? (
                <p role="alert" className="text-[12px] leading-[1.55] text-agentos-down">
                  {t.errors.map(threadError)}
                </p>
              ) : messages.length === 0 ? (
                <p className="text-[12px] text-agentos-muted">{t.ops.dialogs.threadEmpty}</p>
              ) : (
                <ul className="space-y-3">
                  {messages.map((message) => (
                    <li key={message.id} className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium',
                            message.role === 'user'
                              ? 'border-agentos-line bg-agentos-bg text-agentos-graphite'
                              : 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink',
                          )}
                        >
                          {message.role === 'user' ? t.ops.dialogs.visitor : t.ops.dialogs.bot}
                        </span>
                        <span className="text-[10.5px] tabular-nums text-agentos-subtle">
                          {momentLabel(message.createdAt, lang)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap break-words rounded-agentos border border-agentos-line bg-agentos-bg px-3 py-2 text-[12.5px] leading-[1.6] text-agentos-ink">
                        {message.message}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end border-t border-agentos-line px-5 py-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {t.ops.dialogs.closeThread}
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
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

function DialogsSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-28 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-40 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3 w-16 animate-pulse rounded bg-agentos-soft" />
          <div className="ml-auto h-8 w-20 animate-pulse rounded-control bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <MessagesSquare size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[400px] text-[12.5px] leading-[1.6] text-agentos-muted">{description}</p>
    </div>
  );
}
