'use client';

import { useState, type KeyboardEvent } from 'react';
import { ExternalLink, Loader2, Send } from 'lucide-react';

import { closeHitlSession, replyToHitl } from '@/lib/admin/client';
import type { AdminWaitingSession } from '@/lib/admin/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Мини-форма ответа на обращение в блоке «Ждут менеджера».
 *
 * Зачем в админке, если есть Telegram: очередь показывает причины и последнюю
 * реплику, но не давала ни одного действия. Менеджер видел «ждёт 12 минут» и
 * уходил в мессенджер искать нужный чат среди десятков других.
 *
 * Ответ доставляется тем же путём, что ответ из Telegram (`appendManagerMessage`
 * → сессия → поллинг виджета), поэтому клиент реально получает сообщение.
 *
 * Ссылка на тред строится только для супергрупп (`-100…`): у обычного чата в
 * Telegram нет адресуемой ссылки на сообщение, и поддельная ссылка была бы хуже
 * её отсутствия.
 */

function telegramThreadUrl(session: AdminWaitingSession): string | null {
  const chatId = session.telegramChatId ?? '';
  const ids = session.telegramMessageIds ?? [];
  const messageId = ids.length > 0 ? ids[ids.length - 1] : null;

  if (!chatId.startsWith('-100') || !messageId || !Number.isFinite(messageId)) return null;
  // -1001234567890 → c/1234567890: так Telegram адресует сообщения супергрупп.
  return `https://t.me/c/${chatId.slice(4)}/${messageId}`;
}

export function HitlActions({
  session,
  onChanged,
}: {
  session: AdminWaitingSession;
  /** Перезагрузить обзор: очередь и счётчики «требует внимания». */
  onChanged: () => void;
}) {
  const { t } = useAdminI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'reply' | 'close' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const threadUrl = telegramThreadUrl(session);

  async function handleReply() {
    const clean = text.trim();
    if (!clean || busy) return;

    setBusy('reply');
    setError('');
    setNotice('');

    const result = await replyToHitl({ sessionId: session.sessionId, text: clean });
    setBusy(null);

    if (!result.ok) {
      setError(result.error);
      // 409 — сессию закрыли или ответили из Telegram. Обновляем очередь,
      // чтобы строка не висела с уже неактуальным состоянием.
      if (result.status === 409) onChanged();
      return;
    }

    setText('');
    setNotice(t.ops.hitl.sent);
    onChanged();
  }

  async function handleClose() {
    if (busy) return;

    setBusy('close');
    setError('');
    setNotice('');

    const result = await closeHitlSession(session.sessionId);
    setBusy(null);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setNotice(t.ops.hitl.closed);
    onChanged();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter отправляет, Shift+Enter — перенос строки: менеджер отвечает коротко,
    // и тянуться к кнопке мышью на каждую реплику не должен.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleReply();
    }
  }

  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-agentos-subtle">
        {session.code && (
          <span className="rounded-[3px] border border-agentos-line bg-agentos-bg px-1.5 py-0.5 font-mono">
            {t.ops.hitl.code(session.code)}
          </span>
        )}
        <span>{t.ops.hitl.waiting(session.waitingMinutes ?? 0)}</span>
        {threadUrl && (
          <a
            href={threadUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded-[3px] underline underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {t.ops.hitl.openTelegram}
            <ExternalLink size={10} strokeWidth={1.8} aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="flex items-start gap-1.5">
        <label htmlFor={`hitl-reply-${session.sessionId}`} className="sr-only">
          {t.ops.hitl.replyPlaceholder}
        </label>
        <textarea
          id={`hitl-reply-${session.sessionId}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          maxLength={4000}
          placeholder={t.ops.hitl.replyPlaceholder}
          disabled={busy !== null}
          className="min-h-[32px] w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-2 py-1.5 text-[11.5px] leading-[1.5] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => void handleReply()}
          disabled={!text.trim() || busy !== null}
          className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-control border border-agentos-ink/20 bg-agentos-ink px-2 text-[11px] font-medium text-white whitespace-nowrap transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'reply' ? (
            <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={12} strokeWidth={1.8} aria-hidden="true" />
          )}
          {t.ops.hitl.send}
        </button>
        <button
          type="button"
          onClick={() => void handleClose()}
          disabled={busy !== null}
          className="inline-flex h-[32px] shrink-0 items-center rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-muted whitespace-nowrap transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50"
        >
          {busy === 'close' ? (
            <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : null}
          {t.ops.hitl.close}
        </button>
      </div>

      {notice && (
        <p className="text-[10.5px] leading-[1.45] text-agentos-upText" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className={cn('text-[10.5px] leading-[1.45] text-agentos-down')} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
