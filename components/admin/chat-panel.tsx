'use client';

import Link from 'next/link';
import { Check, Pause, Play, Square } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { fetchAdminAgents } from '@/lib/admin/client';
import type { AdminChatEntry, AdminChatMode, AdminChatThread } from '@/lib/admin/chat';
import { cn } from '@/lib/utils';
import { AgentGlyph } from './agents/agent-icon';
import { useAdminI18n } from './i18n';
import { ThinkingOrb } from './ThinkingOrb';
import { useAdminChat, type AdminChatPane } from './use-admin-chat';

/**
 * «AI Chat» — комнаты: несколько переписок, история в Supabase.
 *
 * Этап 4: split-view. На десктопе рядом открываются две комнаты (рейл + две
 * панели), на мобильном остаётся одна — две колонки там нечитаемы. Каждая
 * панель живёт своей жизнью: своя история, свой автообмен, свой счётчик
 * ожидания. Рейл показывает обе («активная» и «вторая») и точку непрочитанного.
 *
 * Источник правды — база: реплики не живут в localStorage и не «дорисовываются»
 * после перезагрузки. В localStorage только отметка «прочитано до», потому что
 * это состояние конкретного браузера, а не переписки.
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

function paneErrorText(
  copy: ReturnType<typeof useAdminI18n>['t']['chat'],
  pane: AdminChatPane,
): string {
  if (pane.errorCode === 'llm_credits') return copy.errorBalance;
  if (pane.errorCode === 'llm_timeout') return copy.errorTimeout;
  if (pane.errorCode === 'budget') return copy.errorBudget;
  if (pane.errorCode === 'duo_participants') return copy.errorDuoParticipants;
  if (pane.errorCode === 'continue_direct') return copy.errorContinueDirect;
  if (pane.errorCode === 'run_limit') return copy.errorRunLimit;
  if (pane.errorCode === 'repeat_limit') return copy.errorRepeatLimit;
  return pane.error || copy.errorGeneric;
}

/**
 * Тред в markdown: заголовок, участники, авторы реплик.
 *
 * Экспорт считает браузер — серверу незачем знать про буфер обмена и имена
 * файлов, а данные уже пришли в тред.
 */
function threadMarkdown(input: {
  title: string;
  participants: string[];
  messages: AdminChatEntry[];
  copy: ReturnType<typeof useAdminI18n>['t']['chat'];
  agentName: (slug: string) => string;
}): string {
  const lines: string[] = [`# ${input.title}`, ''];

  if (input.participants.length > 0) {
    lines.push(
      `${input.copy.participantsLabel}: ${input.participants.map(input.agentName).join(', ')}`,
      '',
    );
  }

  for (const message of input.messages) {
    const author = message.role === 'user'
      ? input.copy.userLabel
      : message.authorSlug
        ? input.agentName(message.authorSlug)
        : input.copy.assistantLabel;
    lines.push(`**${author}:** ${message.content}`, '');
  }

  return lines.join('\n').trimEnd() + '\n';
}

function markdownFilename(title: string): string {
  const safe = title
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9 _-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return `${safe || 'chat'}.md`;
}

function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Ожидаемый следующий говоривший для индикатора «Сейчас говорит».
 *
 * Это только подсказка для UI: авторитет — сервер (`meta.speaker`). Правило
 * повторяет round-robin роутера: следующий активный после последнего
 * говорившего. Если разойдётся — покажем чуть другую подпись, но не сломаем ход.
 */
function expectedNextSpeaker(
  participants: readonly string[],
  messages: readonly AdminChatEntry[],
  muted: readonly string[],
): string | null {
  const active = participants.filter((slug) => !muted.includes(slug));
  if (active.length === 0) return null;
  if (active.length === 1) return active[0];

  let last: string | null = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === 'assistant' && message.authorSlug) {
      last = message.authorSlug;
      break;
    }
  }

  if (!last) return active[0];
  const position = active.indexOf(last);
  return position === -1 ? active[0] : active[(position + 1) % active.length];
}

/** Одна панель комнаты: шапка, тред, композер. */
function ChatPane({
  pane,
  copy,
  agentName,
  isSplit,
  splitOptions,
  onChooseSplit,
  onSend,
  onPlay,
  onPause,
  onSummarize,
  onStop,
  onRename,
  onClear,
  onDelete,
  muted,
  onToggleMuted,
  discussionBusy,
}: {
  pane: AdminChatPane;
  copy: ReturnType<typeof useAdminI18n>['t']['chat'];
  agentName: (slug: string) => string;
  isSplit: boolean;
  splitOptions: AdminChatThread[];
  onChooseSplit: (id: string) => void;
  onSend: (text: string, target?: string) => Promise<boolean>;
  onPlay: () => Promise<void>;
  onPause: () => void;
  onSummarize: () => Promise<void>;
  onStop: () => void;
  onRename: () => void;
  onClear: () => void;
  onDelete: () => void;
  /** Агенты, исключённые из дискуссии (localStorage комнаты). */
  muted: string[];
  onToggleMuted: (slug: string) => void;
  discussionBusy: boolean;
}) {
  const thread = pane.thread;
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [target, setTarget] = useState('');
  const threadRef = useRef<HTMLDivElement | null>(null);

  // Адресат привязан к комнате: при её смене возвращаемся к «Следующий».
  useEffect(() => {
    setTarget('');
  }, [thread?.id]);

  useEffect(() => {
    if (target && muted.includes(target)) setTarget('');
  }, [muted, target]);

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [pane.messages.length, pending, pane.sending, thread?.id]);

  const isDuo = thread?.mode === 'duo';
  const empty = pane.loaded && pane.messages.length === 0 && !pending && !pane.sending;
  /** Модель думает (автоход или ответ человеку) — блокирует «дорогие» действия. */
  const busy = pane.sending || pane.humanSending;
  const isRunning = pane.discussion === 'running' || pane.discussion === 'pausing';
  const isPaused = pane.discussion === 'paused';
  const activeParticipants = (thread?.participants ?? []).filter((slug) => !muted.includes(slug));
  const expectedSpeaker = thread && isRunning
    ? expectedNextSpeaker(thread.participants, pane.messages, muted)
    : null;
  // Отдельное имя — чтобы счётчик в разметке читался так же, как в тесте
  // политики загрузки (`tests/loaders.test.mts`): «орб + секунды».
  const elapsedSeconds = pane.elapsedSeconds;

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    const text = draft.trim();
    if (!text || pane.humanSending || !thread) return;

    setDraft('');
    setPending(text);

    const ok = await onSend(text, target || undefined);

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

  function handleExport() {
    if (!thread) return;
    downloadMarkdown(
      markdownFilename(thread.title),
      threadMarkdown({
        title: thread.title,
        participants: thread.participants,
        messages: pane.messages,
        copy,
        agentName,
      }),
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
      {pane.error && (
        <p
          role="alert"
          className="border-b border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-caption leading-relaxed text-agentos-down"
        >
          {paneErrorText(copy, pane)}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-small font-medium text-agentos-ink">
            {thread ? thread.title : copy.noRoomSelected}
          </p>
          {thread && thread.participants.length > 0 && (
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-meta text-agentos-muted">
              <span>{copy.participantsLabel}:</span>
              {thread.participants.map((slug) => {
                const name = agentName(slug);
                const isMuted = muted.includes(slug);

                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => onToggleMuted(slug)}
                    aria-pressed={!isMuted}
                    title={isMuted ? copy.includeHint : copy.excludeHint}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-control border px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                      isMuted
                        ? 'border-agentos-line bg-agentos-card text-agentos-subtle line-through'
                        : 'border-agentos-line bg-agentos-soft text-agentos-muted hover:text-agentos-ink',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-control border',
                        isMuted
                          ? 'border-agentos-line bg-agentos-card text-agentos-subtle'
                          : 'border-agentos-line bg-agentos-card text-agentos-ink',
                      )}
                    >
                      <AgentGlyph slug={slug} size={12} />
                    </span>
                    {name}
                  </button>
                );
              })}
            </p>
          )}
          {thread && (
            <p className="mt-0.5 text-meta tabular-nums text-agentos-subtle">
              {copy.budgetLabel(thread.tokensUsed, thread.tokenBudget)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isSplit && (
            <label className="flex items-center gap-1 text-meta text-agentos-muted">
              {copy.secondRoom}
              <select
                value={thread?.id ?? ''}
                onChange={(event) => onChooseSplit(event.target.value)}
                className="h-7 max-w-[140px] rounded-control border border-agentos-line bg-agentos-card px-1.5 text-meta text-agentos-ink focus:border-agentos-ink focus:outline-none"
              >
                {splitOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          {isDuo && (
            <>
              {isRunning ? (
                <button
                  type="button"
                  onClick={onPause}
                  disabled={pane.discussion === 'pausing'}
                  aria-label={copy.pause}
                  title={copy.pauseHint}
                  className={cn(GHOST_BUTTON, 'w-7 justify-center px-0')}
                >
                  <Pause size={14} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onPlay()}
                  disabled={
                    busy ||
                    discussionBusy ||
                    !thread ||
                    pane.messages.length === 0 ||
                    activeParticipants.length === 0
                  }
                  aria-label={isPaused ? copy.resume : copy.discuss}
                  title={isPaused ? copy.resume : copy.discuss}
                  className={cn(GHOST_BUTTON, 'w-7 justify-center px-0')}
                >
                  <Play size={14} aria-hidden="true" />
                </button>
              )}

              {pane.discussion !== 'idle' && (
                <>
                  <button
                    type="button"
                    onClick={onStop}
                    aria-label={copy.stop}
                    title={copy.stopHint}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-agentos-down/40 bg-agentos-card text-agentos-down transition-colors hover:border-agentos-down focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
                  >
                    <Square size={12} aria-hidden="true" />
                  </button>
                  <span className="text-meta tabular-nums text-agentos-subtle">
                    {copy.discussTurns(pane.discussionTurns, pane.discussionMax)}
                  </span>
                </>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => void onSummarize()}
            disabled={!thread || busy || discussionBusy || pane.messages.length === 0}
            className={GHOST_BUTTON}
          >
            {copy.summarize}
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={!thread || pane.messages.length === 0}
            className={GHOST_BUTTON}
          >
            {copy.exportThread}
          </button>

          <button
            type="button"
            onClick={onRename}
            disabled={!thread}
            className={GHOST_BUTTON}
          >
            {copy.rename}
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={!thread || busy || pane.messages.length === 0}
            className={GHOST_BUTTON}
          >
            {copy.clear}
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={!thread}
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
        className="flex max-h-[52vh] min-h-[240px] flex-col gap-3 overflow-y-auto px-4 py-4"
      >
        {!thread && (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-small font-medium text-agentos-ink">{copy.selectRoomHint}</p>
          </div>
        )}

        {thread && pane.loading && pane.messages.length === 0 && (
          <p className="text-caption text-agentos-muted">{copy.loadingMessages}</p>
        )}

        {thread && empty && (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-small font-medium text-agentos-ink">{copy.emptyRoom}</p>
            <p className="max-w-[420px] text-caption text-agentos-muted">{copy.emptyRoomHint}</p>
            {isDuo && (
              <p className="max-w-[420px] text-caption text-agentos-muted">{copy.duoHint}</p>
            )}
          </div>
        )}

        {pane.messages.map((message) => {
          const label = message.role === 'user'
            ? copy.userLabel
            : message.authorSlug
              ? agentName(message.authorSlug)
              : copy.assistantLabel;
          return (
            <div key={message.id} className="flex flex-col gap-0.5">
              <span
                className={cn(
                  'flex items-center gap-1 text-meta text-agentos-subtle',
                  message.role === 'user' ? 'justify-end' : 'justify-start',
                )}
              >
                {message.role === 'assistant' && message.authorSlug && (
                  <AgentGlyph slug={message.authorSlug} size={12} />
                )}
                {label}
              </span>
              <ChatBubble role={message.role} text={message.content} label={label} />
            </div>
          );
        })}

        {pending && <ChatBubble role="user" text={pending} label={copy.userLabel} muted />}

        {pane.sending && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-3 py-2 text-meta text-agentos-muted"
          >
            <ThinkingOrb state="working" size={20} label={copy.sending} decorative />
            {expectedSpeaker && (
              <span className="min-w-0 truncate">
                {copy.speakingNow(agentName(expectedSpeaker))}
              </span>
            )}
            <span className="tabular-nums">{copy.sendingSeconds(elapsedSeconds)}</span>
          </div>
        )}
      </div>

      <form
        onSubmit={(event) => void submit(event)}
        className="border-t border-agentos-line px-4 py-3"
      >
        <label htmlFor={`admin-chat-input-${isSplit ? 'split' : 'main'}`} className="sr-only">
          {copy.placeholder}
        </label>
        <textarea
          id={`admin-chat-input-${isSplit ? 'split' : 'main'}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={thread ? copy.placeholder : copy.noRoomSelected}
          disabled={pane.humanSending || !thread}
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
                  disabled={busy}
                  className="h-7 rounded-control border border-agentos-line bg-agentos-card px-1.5 text-meta text-agentos-ink focus:border-agentos-ink focus:outline-none"
                >
                  <option value="">{copy.targetAuto}</option>
                  {(thread?.participants ?? [])
                    .filter((slug) => !muted.includes(slug))
                    .map((slug) => (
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
            disabled={pane.humanSending || !thread || draft.trim().length === 0}
            className="inline-flex h-8 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-meta font-medium text-agentos-bg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {pane.humanSending ? copy.sending : copy.send}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ChatPanel({ active }: { active: boolean }) {
  const { t, lang } = useAdminI18n();
  const copy = t.chat;
  const {
    threads,
    activeId,
    splitId,
    splitEnabled,
    unread,
    loadingRooms,
    error,
    errorCode,
    unavailable,
    discussionActive,
    mutedFor,
    toggleMuted,
    pane,
    selectThread,
    chooseSplit,
    toggleSplit,
    createThread,
    renameThread,
    deleteThread,
    clearThread,
    send,
    play,
    pause,
    stop,
    summarize,
  } = useAdminChat(active);

  const [agents, setAgents] = useState<Array<{ slug: string; name: string }>>([]);
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [newMode, setNewMode] = useState<AdminChatMode>('direct');
  const [teamPick, setTeamPick] = useState<string[]>([]);
  const [agentSearch, setAgentSearch] = useState('');
  const [creating, setCreating] = useState(false);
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

  const agentName = (slug: string) => agents.find((agent) => agent.slug === slug)?.name ?? slug;
  const summaryLang: 'ru' | 'en' = lang === 'en' ? 'en' : 'ru';
  const activePane = pane(activeId);
  const splitPane = pane(splitId);
  const canSplit = threads.length >= 2;
  const splitOptions = threads.filter((thread) => thread.id !== activeId);

  async function handleCreate() {
    if (creating) return;

    const teamParticipants = newMode === 'duo' ? teamPick : [];

    if (newMode === 'duo' && teamParticipants.length < 2) return;

    setCreating(true);
    const ok = await createThread({ mode: newMode, participants: teamParticipants });
    setCreating(false);

    if (!ok) return;
    setNewRoomOpen(false);
    setNewMode('direct');
    setTeamPick([]);
    setAgentSearch('');
  }

  async function handleRename(threadId: string, currentTitle: string) {
    const next = window.prompt(copy.renamePrompt, currentTitle);
    if (next === null) return;
    await renameThread(threadId, next);
  }

  async function handleDelete(threadId: string) {
    if (!window.confirm(copy.deleteConfirm)) return;
    await deleteThread(threadId);
  }

  async function handleClear(threadId: string) {
    if (!window.confirm(copy.clearConfirm)) return;
    await clearThread(threadId);
  }

  function openNewRoom() {
    setNewRoomOpen(true);
    setNewMode('direct');
    setTeamPick([]);
    setAgentSearch('');
  }

  /**
   * Сразу открыть форму комнаты команды.
   *
   * Без этого режим «Команда» спрятан под селектом в форме и выглядит как
   * «чата с агентами нет»: основатель видит только direct-комнату и не
   * понимает, где спор. Кнопка «Дуэт» — один клик до формы с выбранной парой;
   * третьего агента можно добавить в самой форме.
   */
  function openDuet() {
    setNewRoomOpen(true);
    setNewMode('duo');
    setTeamPick(agents.slice(0, 2).map((agent) => agent.slug));
    setAgentSearch('');
  }

  const normalizedSearch = agentSearch.trim().toLowerCase();
  const filteredAgents = agents.filter(
    (agent) =>
      !normalizedSearch ||
      agent.name.toLowerCase().includes(normalizedSearch) ||
      agent.slug.toLowerCase().includes(normalizedSearch),
  );

  const canCreate = newMode === 'direct' || teamPick.length >= 2;

  /** Выбрать/снять агента; больше трёх в команду не пускаем. */
  function toggleTeamPick(slug: string) {
    setTeamPick((previous) => {
      if (previous.includes(slug)) return previous.filter((item) => item !== slug);
      if (previous.length >= 3) return previous;
      return [...previous, slug];
    });
  }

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
          {errorCode === 'llm_credits'
            ? copy.errorBalance
            : errorCode === 'budget'
              ? copy.errorBudget
              : error || copy.errorGeneric}
        </p>
      )}

      {unavailable && (
        <p className="mb-3 max-w-[860px] rounded-agentos border border-agentos-line bg-agentos-soft px-4 py-3 text-caption leading-relaxed text-agentos-muted">
          {copy.unavailable}
        </p>
      )}

      <div className="grid max-w-[1400px] gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
            <span className="text-meta font-medium uppercase text-agentos-subtle">
              {copy.rooms}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleSplit}
                disabled={!canSplit}
                title={canSplit ? undefined : copy.splitNeedsTwo}
                className={cn(GHOST_BUTTON, 'hidden lg:inline-flex')}
              >
                {splitEnabled ? copy.splitOff : copy.splitOn}
              </button>
              <button
                type="button"
                onClick={openDuet}
                disabled={loadingRooms || agents.length < 2}
                title={agents.length < 2 ? copy.noAgents : copy.duoHint}
                className={GHOST_BUTTON}
              >
                {copy.duet}
              </button>
              <button
                type="button"
                onClick={openNewRoom}
                disabled={loadingRooms}
                className={GHOST_BUTTON}
              >
                {copy.newRoom}
              </button>
            </div>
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
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-meta text-agentos-subtle">{copy.teamModeHint}</span>
                    <span className="text-meta tabular-nums text-agentos-muted">
                      {copy.teamPicked(teamPick.length, 3)}
                    </span>
                  </div>

                  <input
                    type="search"
                    value={agentSearch}
                    onChange={(event) => setAgentSearch(event.target.value)}
                    placeholder={copy.searchAgent}
                    aria-label={copy.searchAgent}
                    className={FIELD}
                  />

                  <ul className="max-h-[220px] space-y-1 overflow-y-auto rounded-control border border-agentos-line bg-agentos-card p-1">
                    {filteredAgents.map((agent) => {
                      const selected = teamPick.includes(agent.slug);
                      const full = teamPick.length >= 3 && !selected;

                      return (
                        <li key={agent.slug}>
                          <button
                            type="button"
                            onClick={() => toggleTeamPick(agent.slug)}
                            disabled={full}
                            aria-pressed={selected}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                              selected
                                ? 'bg-agentos-soft text-agentos-ink'
                                : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                              full && 'opacity-40',
                            )}
                          >
                            <AgentGlyph slug={agent.slug} size={14} />
                            <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                            {selected && <Check size={14} aria-hidden="true" className="shrink-0" />}
                          </button>
                        </li>
                      );
                    })}

                    {filteredAgents.length === 0 && (
                      <li className="px-2 py-2 text-meta text-agentos-subtle">
                        {copy.agentSearchEmpty}
                      </li>
                    )}
                  </ul>
                </div>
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

          <div className="max-h-[46vh] flex-1 overflow-y-auto p-1.5 lg:max-h-[60vh]">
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
                const isPrimary = thread.id === activeId;
                const isSecondary = splitEnabled && thread.id === splitId;
                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      onClick={() => void selectThread(thread.id)}
                      aria-current={isPrimary ? 'true' : undefined}
                      className={cn(
                        'w-full rounded-control px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                        isPrimary
                          ? 'bg-agentos-soft text-agentos-ink'
                          : 'text-agentos-ink hover:bg-agentos-soft',
                        isSecondary && !isPrimary && 'ring-1 ring-agentos-line',
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        {unread[thread.id] && (
                          <span
                            aria-label={copy.unreadLabel}
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-ink"
                          />
                        )}
                        <span className="min-w-0 flex-1 truncate text-small font-medium">
                          {thread.title}
                        </span>
                        {thread.participants.length > 0 && (
                          <span className="flex shrink-0 items-center gap-0.5 text-agentos-subtle">
                            {thread.participants.slice(0, 3).map((slug) => (
                              <AgentGlyph key={slug} slug={slug} size={13} />
                            ))}
                          </span>
                        )}
                        {splitEnabled && thread.id === splitId && (
                          <span className="shrink-0 text-meta text-agentos-subtle">
                            {copy.secondRoomBadge}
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

        <div className={cn('grid min-w-0 gap-4', splitEnabled && splitId && 'lg:grid-cols-2')}>
          <ChatPane
            pane={activePane}
            copy={copy}
            agentName={agentName}
            isSplit={false}
            splitOptions={[]}
            onChooseSplit={() => {}}
            onSend={(text, target) => send(activeId ?? '', text, target)}
            onPlay={() => play(activeId ?? '')}
            onPause={() => {
              if (activeId) pause(activeId);
            }}
            onSummarize={async () => {
              if (activeId) await summarize(activeId, summaryLang);
            }}
            onStop={() => {
              if (activeId) stop(activeId);
            }}
            onRename={() => {
              if (activePane.thread) void handleRename(activePane.thread.id, activePane.thread.title);
            }}
            onClear={() => {
              if (activePane.thread) void handleClear(activePane.thread.id);
            }}
            onDelete={() => {
              if (activePane.thread) void handleDelete(activePane.thread.id);
            }}
            muted={activeId ? mutedFor(activeId) : []}
            onToggleMuted={(slug) => {
              if (activeId) toggleMuted(activeId, slug);
            }}
            discussionBusy={discussionActive && activePane.discussion === 'idle'}
          />

          {splitEnabled && splitId && (
            <div className="hidden min-w-0 lg:block">
              <ChatPane
                pane={splitPane}
                copy={copy}
                agentName={agentName}
                isSplit
                splitOptions={splitOptions}
                onChooseSplit={(id) => void chooseSplit(id)}
                onSend={(text, target) => send(splitId, text, target)}
                onPlay={() => play(splitId)}
            onPause={() => pause(splitId)}
                onSummarize={async () => {
                  await summarize(splitId, summaryLang);
                }}
                onStop={() => {
                  if (splitId) stop(splitId);
                }}
                onRename={() => {
                  if (splitPane.thread) void handleRename(splitPane.thread.id, splitPane.thread.title);
                }}
                onClear={() => {
                  if (splitPane.thread) void handleClear(splitPane.thread.id);
                }}
                onDelete={() => {
                  if (splitPane.thread) void handleDelete(splitPane.thread.id);
                }}
                muted={splitId ? mutedFor(splitId) : []}
                onToggleMuted={(slug) => {
                  if (splitId) toggleMuted(splitId, slug);
                }}
                discussionBusy={discussionActive && splitPane.discussion === 'idle'}
              />
            </div>
          )}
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
