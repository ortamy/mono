'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { ThinkingOrb } from './ThinkingOrb';
import { useAdminChat } from './use-admin-chat';

/**
 * «AI Chat» — комнаты: несколько переписок с моделью, история в Supabase.
 *
 * MVP-структура: рейл комнат + тред. Режим двух агентов (duo) пока выключен на
 * сервере, поэтому здесь нет выбора агентов — только честная строка о том, что
 * обсуждение двух ролей придёт следующим этапом.
 *
 * Источник правды — база: реплики не живут в localStorage и не «дорисовываются»
 * после перезагрузки. Поэтому F5 показывает ровно то, что сохранилось.
 *
 * Пока ответа нет, видны своя реплика, орб ожидания и счётчик секунд: при мёртвых
 * провайдерах ход идёт до таймаута, и без счётчика интерфейс выглядит зависшим.
 * Орб — стандарт загрузки проекта (`ThinkingOrb`), текст статуса остаётся только
 * для скринридера: визуально ожидание показывает анимация, а не слово.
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

const GHOST_BUTTON =
  'inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

export default function ChatPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.chat;
  const {
    threads,
    activeThread,
    messages,
    loadingRooms,
    loadingMessages,
    sending,
    clearing,
    deleting,
    error,
    errorCode,
    unavailable,
    elapsedSeconds,
    selectThread,
    createThread,
    renameThread,
    deleteThread,
    clearActive,
    send,
  } = useAdminChat(active);

  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const threadRef = useRef<HTMLDivElement | null>(null);

  // Автоскролл к последней реплике: без него после ответа модели человек
  // продолжает смотреть на середину треда и не понимает, что пришло новое.
  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, pending, sending, activeThread?.id]);

  function errorText(): string {
    if (errorCode === 'llm_credits') return copy.errorBalance;
    if (errorCode === 'llm_timeout') return copy.errorTimeout;
    if (errorCode === 'budget') return copy.errorBudget;
    if (errorCode === 'duo_not_ready') return copy.errorDuo;
    return error || copy.errorGeneric;
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    const text = draft.trim();
    if (!text || sending || !activeThread) return;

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

  async function handleCreate() {
    await createThread();
  }

  async function handleRename() {
    if (!activeThread) return;
    const next = window.prompt(copy.renamePrompt, activeThread.title);
    if (next === null) return;
    await renameThread(activeThread.id, next);
  }

  async function handleDelete() {
    if (!activeThread || deleting) return;
    if (!window.confirm(copy.deleteConfirm)) return;
    await deleteThread(activeThread.id);
  }

  async function handleClear() {
    if (!activeThread || sending || clearing) return;
    if (!window.confirm(copy.clearConfirm)) return;
    await clearActive();
  }

  const emptyThread = !loadingMessages && messages.length === 0 && !pending && !sending;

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
          {errorText()}
        </p>
      )}

      {unavailable && (
        <p className="mb-3 max-w-[860px] rounded-agentos border border-agentos-line bg-agentos-soft px-4 py-3 text-caption leading-relaxed text-agentos-muted">
          {copy.unavailable}
        </p>
      )}

      <div className="grid max-w-[1100px] gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
            <span className="text-meta font-medium uppercase text-agentos-subtle">
              {copy.rooms}
            </span>
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={loadingRooms}
              className={GHOST_BUTTON}
            >
              {copy.newRoom}
            </button>
          </div>

          <div className="max-h-[46vh] flex-1 overflow-y-auto p-1.5 lg:max-h-[52vh]">
            {loadingRooms && threads.length === 0 && (
              <p className="px-2 py-3 text-caption text-agentos-muted">{copy.loadingRooms}</p>
            )}

            {!loadingRooms && threads.length === 0 && (
              <div className="px-2 py-3">
                <p className="text-small font-medium text-agentos-ink">{copy.emptyRooms}</p>
                <p className="mt-1 text-meta text-agentos-muted">{copy.emptyRoomsHint}</p>
              </div>
            )}

            <ul className="space-y-1">
              {threads.map((thread) => {
                const isActive = thread.id === activeThread?.id;
                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      onClick={() => void selectThread(thread.id)}
                      aria-current={isActive ? 'true' : undefined}
                      className={cn(
                        'w-full rounded-control px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                        isActive
                          ? 'bg-agentos-soft text-agentos-ink'
                          : 'text-agentos-ink hover:bg-agentos-soft',
                      )}
                    >
                      <span className="block truncate text-small font-medium">{thread.title}</span>
                      <span className="mt-0.5 block truncate text-meta text-agentos-muted">
                        {thread.lastMessage
                          ? thread.lastMessage.content
                          : copy.roomEmptyPreview}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        <div className="flex min-h-0 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
            <span className="min-w-0 truncate text-small font-medium text-agentos-ink">
              {activeThread ? activeThread.title : copy.noRoomSelected}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleRename()}
                disabled={!activeThread}
                className={GHOST_BUTTON}
              >
                {copy.rename}
              </button>
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={!activeThread || sending || clearing || messages.length === 0}
                className={GHOST_BUTTON}
              >
                {copy.clear}
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={!activeThread || deleting}
                className={GHOST_BUTTON}
              >
                {copy.deleteRoom}
              </button>
            </div>
          </div>

          <div
            ref={threadRef}
            role="log"
            aria-live="polite"
            aria-label={copy.heading}
            className="flex max-h-[52vh] min-h-[320px] flex-col gap-3 overflow-y-auto px-4 py-4"
          >
            {!activeThread && !loadingRooms && (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
                <p className="text-small font-medium text-agentos-ink">{copy.emptyRooms}</p>
                <p className="max-w-[420px] text-caption text-agentos-muted">{copy.emptyRoomsHint}</p>
              </div>
            )}

            {activeThread && loadingMessages && messages.length === 0 && (
              <p className="text-caption text-agentos-muted">{copy.loadingMessages}</p>
            )}

            {activeThread && emptyThread && (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
                <p className="text-small font-medium text-agentos-ink">{copy.emptyRoom}</p>
                <p className="max-w-[420px] text-caption text-agentos-muted">{copy.emptyRoomHint}</p>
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

            {pending && <ChatBubble role="user" text={pending} label={copy.userLabel} muted />}

            {sending && (
              <div className="flex justify-start">
                <div
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-3.5 py-2.5 text-small text-agentos-muted"
                >
                  <ThinkingOrb state="working" size={20} label={copy.sending} decorative />
                  {/* Секунды тикают каждую секунду: скринридеру — один статус, не счётчик. */}
                  <span aria-hidden="true" className="tabular-nums">
                    {copy.sendingSeconds(elapsedSeconds)}
                  </span>
                  <span className="sr-only">{copy.sending}</span>
                </div>
              </div>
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
              placeholder={activeThread ? copy.placeholder : copy.noRoomSelected}
              disabled={sending || !activeThread}
              className="w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-meta text-agentos-subtle">{copy.hint}</span>

              <button
                type="submit"
                disabled={sending || !activeThread || draft.trim().length === 0}
                className={cn(
                  'inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-control px-3.5 text-meta font-medium transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60',
                  // Пока ответа нет, главный акцент уходит в тред: кнопка становится
                  // нейтральной поверхностью, на которой орб читается в обеих темах.
                  sending
                    ? 'border border-agentos-line bg-agentos-card'
                    : 'bg-agentos-ink text-agentos-bg hover:opacity-90',
                )}
              >
                {sending ? (
                  <>
                    <span className="sr-only">{copy.sending}</span>
                    <ThinkingOrb state="working" size={20} label={copy.sending} decorative />
                  </>
                ) : (
                  copy.send
                )}
              </button>
            </div>
          </form>
        </div>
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
