'use client';

import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, RefreshCw, TriangleAlert } from 'lucide-react';

import { sessionToken } from '@/lib/accounts/browser';
import { Card } from './ui';
import { useDashboardI18n } from './i18n';
import { LoadingState } from '@/components/ui/loading-state';

/**
 * Реальные диалоги клиента (P0-03, вторая часть).
 *
 * Источник — GET /api/account/dialogs: сервер группирует account_chat_logs
 * аккаунта по dialogId. Никаких моков Dental House здесь нет: если диалогов
 * нет, показываем пустое состояние, а не чужие «Анна Ковалёва, 142 диалога».
 *
 * Переписку целиком не тянем: список лёгкий, полный журнал — отдельный запрос.
 * Поэтому строка показывает последнюю реплику и число сообщений.
 */

interface DialogDto {
  id: string;
  messages: number;
  lastMessage: string;
  lastRole: 'user' | 'assistant';
  lastAt: string;
  firstAt: string;
}

const COPY = {
  ru: {
    kicker: 'Диалоги',
    total: (n: number) => `Всего: ${n}`,
    loading: 'Загружаем диалоги…',
    error: 'Не удалось загрузить диалоги.',
    retry: 'Повторить',
    emptyTitle: 'Диалогов пока нет',
    emptyText:
      'Как только посетитель напишет в виджете на сайте, разговор появится здесь: последняя реплика, число сообщений и время. Скрипт установки — на вкладке «Обзор».',
    messages: (n: number) => `${n} сообщ.`,
    client: 'клиент',
    agent: 'консьерж',
  },
  en: {
    kicker: 'Conversations',
    total: (n: number) => `Total: ${n}`,
    loading: 'Loading conversations…',
    error: 'Could not load conversations.',
    retry: 'Retry',
    emptyTitle: 'No conversations yet',
    emptyText:
      'As soon as a visitor writes in the website widget, the conversation appears here: last reply, message count and time. The install snippet is on the Overview tab.',
    messages: (n: number) => `${n} msg`,
    client: 'client',
    agent: 'concierge',
  },
} as const;

function formatTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function RealDialogsPanel() {
  const { lang } = useDashboardI18n();
  const copy = COPY[lang];
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialogs, setDialogs] = useState<DialogDto[]>([]);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    const token = sessionToken();
    if (!token) {
      setStatus('error');
      return;
    }

    setStatus('loading');
    try {
      const response = await fetch('/api/account/dialogs/', {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const payload: unknown = await response.json().catch(() => null);
      const data =
        payload && typeof payload === 'object'
          ? (payload as { ok?: boolean; dialogs?: DialogDto[]; total?: number })
          : null;
      if (!response.ok || data?.ok !== true) throw new Error('dialogs failed');

      setDialogs(Array.isArray(data.dialogs) ? data.dialogs : []);
      setTotal(typeof data.total === 'number' ? data.total : (data.dialogs?.length ?? 0));
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
        <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{copy.kicker}</span>
        <span className="text-[11px] tabular-nums text-agentos-subtle">{copy.total(total)}</span>
      </div>

      {status === 'loading' ? (
        <div className="space-y-3 px-5 py-5 sm:px-6" aria-busy="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-12 animate-pulse rounded-[8px] bg-agentos-soft" aria-hidden="true" />
          ))}
          <p className="text-[12px] text-agentos-subtle"><LoadingState label={copy.loading} /></p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="flex flex-wrap items-center gap-3 px-5 py-6 sm:px-6">
          <p className="flex items-center gap-2 text-[13px] text-agentos-graphite">
            <TriangleAlert size={15} strokeWidth={1.7} className="shrink-0 text-agentos-down" aria-hidden="true" />
            {copy.error}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
            {copy.retry}
          </button>
        </div>
      ) : null}

      {status === 'ready' && dialogs.length === 0 ? (
        <div className="px-5 py-10 text-center sm:px-6">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-agentos-muted">
            <MessageSquare size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.2px] text-agentos-ink">{copy.emptyTitle}</h3>
          <p className="mx-auto mt-2 max-w-[460px] text-[13px] leading-[1.6] text-agentos-muted">{copy.emptyText}</p>
        </div>
      ) : null}

      {status === 'ready' && dialogs.length > 0 ? (
        <ul className="divide-y divide-agentos-line">
          {dialogs.map((dialog) => (
            <li key={dialog.id} className="px-5 py-3.5 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 text-[13.5px] leading-[1.55] text-agentos-ink">
                  <span className="mr-2 rounded-[4px] border border-agentos-line px-1.5 py-0.5 text-[10.5px] uppercase tracking-[0.06em] text-agentos-subtle">
                    {dialog.lastRole === 'user' ? copy.client : copy.agent}
                  </span>
                  <span className="line-clamp-2">{dialog.lastMessage}</span>
                </p>
                <span className="shrink-0 text-[11px] tabular-nums text-agentos-subtle">{formatTime(dialog.lastAt, locale)}</span>
              </div>
              <p className="mt-1.5 text-[11.5px] text-agentos-subtle">{copy.messages(dialog.messages)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
