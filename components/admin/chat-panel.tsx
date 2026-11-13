'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { fetchAdminAgents } from '@/lib/admin/client';
import type { AdminChatMode } from '@/lib/admin/chat';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { ThinkingOrb } from './ThinkingOrb';
import { useAdminChat } from './use-admin-chat';

/**
 * «AI Chat» — комнаты: несколько переписок, история в Supabase.
 *
 * Два режима: direct (ты ↔ модель) и duo (два агента из каталога + ты).
 * Роутер детерминированный, поэтому интерфейс честно показывает, кто говорит
 * следующим, и даёт выбрать адресата вручную.
 *
 * Автообмен запускается кнопкой «Обсудить» и длится до восьми реплик: это
 * инструмент председателя, а не бесконечный фон. «Стоп» прекращает следующие
 * вызовы после текущего.
 *
 * Источник правды — база: реплики не живут в localStorage и не «дорисовываются»
 * после перезагрузки. Поэтому F5 показывает ровно то, что сохранилось.
 */

/** Зеркало ADMIN_CHAT_MAX_MESSAGE_CHARS: сервер всё равно проверит длину. */
const MAX_MESSAGE_LENGTH = 4_000;

const GHOST_BUTTON =
  'inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

const FIELD =
  'h-8 w-full rounded-control border border-agentos-line bg-agentos-card px-2 text-small text-agentos-ink focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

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
  const {
    threads,
    activeThread,
    messages,
    loadingRooms,
    loadingMessages,
    sending,
    clearing,
    deleting,
    discussing,
    discussionTurns,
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
    discuss,
    stopDiscussion,
  } = useAdminChat(active);

  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [target, setTarget] = useState('');
  const [agents, setAgents] = useState<Array<{ slug: string; name: string }>>([]);
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [newMode, setNewMode] = useState<AdminChatMode>('direct');
  const [agentA, setAgentA] = useState('');
  const [agentB, setAgentB] = useState('');
  const [creating, setCreating] = useState(false);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const agentsLoadedRef = useRef(false);

  // Каталог агентов нужен и пикеру комнаты, и подписям участников в треде.
  useEffect(() => {
    if (!active || agentsLoadedRef.current) return;
    agentsLoadedRef.current = true;

    void (async () => {
      const result = await fetchAdminAgents();
      if (!result.ok) return;
      setAgents(
        result.agents
          .map((agent) => ({ slug: agent.slug, name: agent.name }))
          .sort((left, right) => left.name.localeCompare(right.name)),
      );
    })();
  }, [active]);

  // Адресат привязан к комнате: при переключении возвращаемся к «Следующий».
  useEffect(() => {
    setTarget('');
  }, [activeThread?.id]);

  // Автоскролл к последней реплике: без него после ответа модели человек
  // продолжает смотреть на середину треда и не понимает, что пришло новое.
  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, pending, sending, activeThread?.id]);

  const agentName = (slug: string) => agents.find((agent) => agent.slug === slug)?.name ?? slug;

  function errorText(): string {
    if (errorCode === 'llm_credits') return copy.errorBalance;
    if (errorCode === 'llm_timeout') return copy.errorTimeout;
    if (errorCode === 'budget') return copy.errorBudget;
    if (errorCode === 'duo_participants') return copy.errorDuoParticipants;
    if (errorCode === 'continue_direct') return copy.errorContinueDirect;
    return error || copy.errorGeneric;
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    const text = draft.trim();
    if (!text || sending || discussing || !activeThread) return;

    setDraft('');
    setPending(text);

    const ok = await send(text, target || undefined);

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

  function openNewRoom() {
    setNewRoomOpen(true);
    setNewMode('direct');
    setAgentA(agents[0]?.slug ?? '');
    setAgentB(agents[1]?.slug ?? '');
  }

  async function handleCreate() {
    if (creating) return;
    if (newMode === 'duo' && (!agentA || !agentB || agentA === agentB)) return;

    setCreating(true);
    const ok = await createThread({
      mode: newMode,
      participants: newMode === 'duo' ? [agentA, agentB] : [],
    });
    setCreating(false);

    if (!ok) return;
    setNewRoomOpen(false);
    setNewMode('direct');
    setAgentA('');
    setAgentB('');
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

  async function handleDiscuss() {
    if (!activeThread || discussing) return;
    await discuss();
  }

  const isDuo = activeThread?.mode === 'duo';
  const emptyThread = !loadingMessages && messages.length === 0 && !pending && !sending;
  const canCreate = newMode === 'direct' || Boolean(agentA && agentB && agentA !== agentB);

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

      <div className="grid max-w-[1100px] gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
            <span className="text-meta font-medium uppercase text-agentos-subtle">
              {copy.rooms}
            </span>
            <button
              type="button"
              onClick={openNewRoom}
              disabled={loadingRooms}
              className={GHOST_BUTTON}
            >
              {copy.newRoom}
            </button>
          </div>

          {newRoomOpen && (
            <div className="space-y-2 border-b border-agentos-line bg-agentos-soft px-3 py-3">
              <label className="block text-meta text-agentos-muted">
                {copy.modeLabel}
                <select
                  value={newMode}
                  onChange={(event) => setNewMode(event.target.value === 'duo' ? 'duo' : 'direct')}
                  className={cn(FIELD, 'mt-1')}
                >
                  <option value="direct">{copy.modeDirect}</option>
                  <option value="duo">{copy.modeDuo}</option>
                </select>
              </label>

              {newMode === 'duo' && (
                <>
                  <label className="block text-meta text-agentos-muted">
                    {copy.agentA}
                    <select
                      value={agentA}
                      onChange={(event) => setAgentA(event.target.value)}
                      className={cn(FIELD, 'mt-1')}
                    >
                      <option value="">{copy.noAgents}</option>
                      {agents.map((agent) => (
                        <option key={agent.slug} value={agent.slug}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-meta text-agentos-muted">
                    {copy.agentB}
                    <select
                      value={agentB}
                      onChange={(event) => setAgentB(event.target.value)}
                      className={cn(FIELD, 'mt-1')}
                    >
                      <option value="">{copy.noAgents}</option>
                      {agents.map((agent) => (
                        <option key={agent.slug} value={agent.slug}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCreate()}
                  disabled={!canCreate || creating}
                  className="inline-flex h-8 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3 text-meta font-medium text-agentos-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
                >
                  {copy.createRoom}
                </button>
                <button
                  type="button"
                  onClick={() => setNewRoomOpen(false)}
                  className={GHOST_BUTTON}
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          )}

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
                      <span className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-small font-medium">
                          {thread.title}
                        </span>
                        {thread.mode === 'duo' && (
                          <span className="shrink-0 rounded-control border border-agentos-line px-1 text-meta text-agentos-subtle">
                            {copy.modeDuoShort}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-meta text-agentos-muted">
                        {thread.lastMessage ? thread.lastMessage.content : copy.roomEmptyPreview}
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
            <div className="min-w-0">
              <p className="truncate text-small font-medium text-agentos-ink">
                {activeThread ? activeThread.title : copy.noRoomSelected}
              </p>
              {activeThread && activeThread.participants.length > 0 && (
                <p className="mt-0.5 flex flex-wrap items-center gap-1 text-meta text-agentos-muted">
                  <span>{copy.participantsLabel}:</span>
                  {activeThread.participants.map((slug) => (
                    <span
                      key={slug}
                      className="rounded-control border border-agentos-line bg-agentos-soft px-1"
                    >
                      {agentName(slug)}
                    </span>
                  ))}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isDuo && (
                <>
                  {discussing ? (
                    <button
                      type="button"
                      onClick={stopDiscussion}
                      className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-control border border-agentos-down/40 bg-agentos-card px-2 text-meta font-medium text-agentos-down transition-colors hover:border-agentos-down focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30 disabled:opacity-60"
                    >
                      {copy.stop}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDiscuss()}
                      disabled={sending || messages.length === 0}
                      className={GHOST_BUTTON}
                    >
                      {copy.discuss}
                    </button>
                  )}
                  {discussing && (
                    <span className="text-meta text-agentos-subtle">
                      {copy.discussTurns(discussionTurns)}
                    </span>
                  )}
                </>
              )}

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

            {messages.map((message) => {
              const label = message.role === 'user'
                ? copy.userLabel
                : message.authorSlug
                  ? agentName(message.authorSlug)
                  : copy.assistantLabel;
              return (
                <div key={message.id} className="flex flex-col gap-0.5">
                  <span
                    className={cn(
                      'text-meta text-agentos-subtle',
                      message.role === 'user' ? 'text-right' : 'text-left',
                    )}
                  >
                    {label}
                  </span>
                  <ChatBubble
                    role={message.role}
                    text={message.content}
                    label={label}
                  />
                </div>
              );
            })}

            {pending && <ChatBubble role="user" text={pending} label={copy.userLabel} muted />}

            {sending && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-3 py-2 text-meta text-agentos-muted"
              >
                <ThinkingOrb state="working" size={20} label={copy.sending} decorative />
                <span className="tabular-nums">{copy.sendingSeconds(elapsedSeconds)}</span>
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
              disabled={sending || discussing || !activeThread}
              className="w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-meta text-agentos-subtle">{copy.hint}</span>
                {isDuo && (
                  <label className="flex items-center gap-1 text-meta text-agentos-muted">
                    {copy.targetLabel}
                    <select
                      value={target}
                      onChange={(event) => setTarget(event.target.value)}
                      disabled={sending || discussing}
                      className="h-7 rounded-control border border-agentos-line bg-agentos-card px-1.5 text-meta text-agentos-ink focus:border-agentos-ink focus:outline-none"
                    >
                      <option value="">{copy.targetAuto}</option>
                      {(activeThread?.participants ?? []).map((slug) => (
                        <option key={slug} value={slug}>
                          {agentName(slug)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={sending || discussing || !activeThread || draft.trim().length === 0}
                className="inline-flex h-8 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-meta font-medium text-agentos-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
              >
                {sending ? copy.sending : copy.send}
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
