'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { useAdminChat } from './use-admin-chat';

/**
 * «AI Chat» — переписка основателя с моделью.
 *
 * MVP, а не War Room: один тред, никаких комнат, участников и стриминга. Чего
 * здесь сознательно нет — фейковых кнопок «добавить агента» и перечёркнутых
 * аватаров: неработающий контрол в интерфейсе врёт сильнее, чем его отсутствие.
 * Будущая фаза обозначена одной честной строкой со ссылкой на бэклог.
 *
 * Источник правды — база: реплики не живут в localStorage и не «дорисовываются»
 * после перезагрузки. Поэтому F5 показывает ровно то, что сохранилось.
 *
 * Пока ответа нет, в треде видны две вещи: своя реплика (приглушённая) и
 * «Думает…». Это честнее спиннера: человек видит, что именно улетело в модель.
 */

/** Зеркало ADMIN_CHAT_MAX_MESSAGE_CHARS: сервер всё равно проверит длину. */
const MAX_MESSAGE_LENGTH = 4_000;

function ChatBubble({
  role,
  text,
  label,
  muted,
}: {
  role: 'user' | 'assistant';
  text: string;
  label: string;
  muted?: boolean;
}) {
  const isUser = role === 'user';

  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-agentos px-3.5 py-2.5 text-small',
          isUser
            ? 'bg-agentos-ink text-agentos-bg'
            : 'border border-agentos-line bg-agentos-soft text-agentos-ink',
          muted && 'opacity-70',
        )}
      >
        <span className="sr-only">{label}: </span>
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    </div>
  );
}

export default function ChatPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.chat;
  const { messages, loading, sending, clearing, error, unavailable, send, clear } =
    useAdminChat(active);

  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const threadRef = useRef<HTMLDivElement | null>(null);

  // Автоскролл к последней реплике: без него после ответа модели человек
  // продолжает смотреть на середину треда и не понимает, что пришло новое.
  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, pending, sending]);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    const text = draft.trim();
    if (!text || sending) return;

    setDraft('');
    setPending(text);

    const ok = await send(text);

    setPending('');
    // Не потеряли текст при сбое: возвращаем его в поле, чтобы не набирать заново.
    if (!ok) setDraft(text);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;

    event.preventDefault();
    void submit();
  }

  async function handleClear() {
    if (sending || clearing) return;
    if (typeof window !== 'undefined' && !window.confirm(copy.clearConfirm)) return;
    await clear();
  }

  const emptyThread = !loading && messages.length === 0 && !pending && !sending;

  return (
    <section aria-labelledby="admin-heading-chat">
      <div className="mb-4 max-w-[640px]">
        <h2 id="admin-heading-chat" className="text-lead font-semibold text-agentos-ink">
          {copy.heading}
        </h2>
        <p className="mt-1 text-caption leading-relaxed text-agentos-muted">{copy.subtitle}</p>
      </div>

      {error && (
        <p
          role="alert"
          className="mb-3 max-w-[860px] rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-caption leading-relaxed text-agentos-down"
        >
          {error}
        </p>
      )}

      {unavailable && (
        <p className="mb-3 max-w-[860px] rounded-agentos border border-agentos-line bg-agentos-soft px-4 py-3 text-caption leading-relaxed text-agentos-muted">
          {copy.unavailable}
        </p>
      )}

      <div className="flex max-w-[860px] flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
        <div
          ref={threadRef}
          role="log"
          aria-live="polite"
          aria-label={copy.heading}
          className="flex max-h-[52vh] min-h-[320px] flex-col gap-3 overflow-y-auto px-4 py-4"
        >
          {loading && messages.length === 0 && (
            <p className="text-caption text-agentos-muted">{copy.loading}</p>
          )}

          {emptyThread && (
            <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
              <p className="text-small font-medium text-agentos-ink">{copy.empty}</p>
              <p className="max-w-[420px] text-caption text-agentos-muted">{copy.emptyHint}</p>
            </div>
          )}

          {messages.map((message) => (
            <ChatBubble
              key={message.id}
              role={message.role}
              text={message.content}
              label={message.role === 'user' ? copy.userLabel : copy.assistantLabel}
            />
          ))}

          {pending && (
            <ChatBubble
              role="user"
              text={pending}
              label={copy.userLabel}
              muted
            />
          )}

          {sending && (
            <ChatBubble
              role="assistant"
              text={copy.sending}
              label={copy.assistantLabel}
              muted
            />
          )}
        </div>

        <form
          onSubmit={(event) => void submit(event)}
          className="border-t border-agentos-line px-4 py-3"
        >
          <label htmlFor="admin-chat-input" className="sr-only">
            {copy.placeholder}
          </label>
          <textarea
            id="admin-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={copy.placeholder}
            disabled={sending}
            className="w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-meta text-agentos-subtle">{copy.hint}</span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={sending || clearing || messages.length === 0}
                className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
              >
                {copy.clear}
              </button>

              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                className="inline-flex h-8 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-meta font-medium text-agentos-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
              >
                {sending ? copy.sending : copy.send}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/*
        Единственное место, где видно будущее: строка и ссылка, без контролов.
        Phase 5 заморожена до $10,000 MRR — об этом говорит бэклог, а не
        выключенная кнопка в чате.
      */}
      <p className="mt-3 max-w-[860px] text-meta text-agentos-subtle">
        {copy.note}{' '}
        <Link
          href="/admin/backlog/"
          className="font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copy.noteLink}
        </Link>
      </p>
    </section>
  );
}
