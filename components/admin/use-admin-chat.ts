'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  clearAdminChatThread,
  createAdminChatThread,
  deleteAdminChatThread,
  fetchAdminChatMessages,
  fetchAdminChatThreads,
  sendAdminChatTurn,
  summarizeAdminChatThread,
  updateAdminChatThread,
} from '@/lib/admin/client';
// Только тип: серверный модуль чата (Supabase + LLM) в бандл попадать не должен.
import type { AdminChatEntry, AdminChatMode, AdminChatThread } from '@/lib/admin/chat';

/**
 * Состояние комнат чата: список, две видимые панели, история, ходы модели.
 *
 * Этап 4 добавил split-view: на десктопе рядом живут две комнаты, каждая со
 * своим состоянием — одна может «думать», вторая ждать. Поэтому история и
 * флаги хранятся не одним массивом, а по `threadId`: иначе автообмен в левой
 * панели перезаписывал бы тред правой.
 *
 * Транспорт остаётся здесь: когда появится стриминг, поменяется тело
 * `send`/`discuss` (fetch → SSE), а разметка и композер — нет.
 *
 * Автообмен — клиентский цикл, не серверный воркер: сервер считает ходы по
 * истории и держит потолок, а браузер решает, когда остановиться. Поэтому
 * «Пауза» и «Стоп» — это состояние клиента, а не отмена генерации на сервере.
 */

/** Сколько реплик агентов длится один автообмен. Серверный лимит — те же 10. */
export const ADMIN_CHAT_DISCUSSION_TURNS = 10;

/** Автозапуск по словам «обсудите/спор/дискуссия»: 3 реплики всего. */
export const ADMIN_CHAT_TRIGGER_TURNS = 3;

/** Пауза между репликами: без неё обмен выглядит как один слипшийся ответ. */
const DISCUSSION_PAUSE_MS = 1_200;

/** Ключ localStorage: до какого времени комната прочитана на этом устройстве. */
const READ_KEY_PREFIX = 'mono:admin-chat:read:';
/** Ключ localStorage: кого исключили из дискуссии в комнате. */
const MUTED_KEY_PREFIX = 'mono:admin-chat:muted:';

function readMuted(threadId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${MUTED_KEY_PREFIX}${threadId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((slug): slug is string => typeof slug === 'string' && slug.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeMuted(threadId: string, slugs: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${MUTED_KEY_PREFIX}${threadId}`, JSON.stringify(slugs));
  } catch {
    // Приватный режим: исключение действует до перезагрузки, это не критично.
  }
}

/** Состояние автономного обсуждения в панели: медиаплеер, не булев флаг. */
export type AdminChatDiscussionState = 'idle' | 'running' | 'pausing' | 'paused';

export interface AdminChatPaneState {
  messages: AdminChatEntry[];
  /** История хотя бы раз загружена: отличает «пусто» от «ещё не читали». */
  loaded: boolean;
  loading: boolean;
  /** Ждём ответа модели (автоход или ответ человеку). */
  sending: boolean;
  /** Отправляется реплика человека: композер блокируется только на это время. */
  humanSending: boolean;
  discussion: AdminChatDiscussionState;
  discussionTurns: number;
  discussionMax: number;
  error: string;
  errorCode: string | null;
  /** Момент начала текущего хода: из него считается счётчик секунд. */
  startedAt: number | null;
}

export interface AdminChatPane extends AdminChatPaneState {
  thread: AdminChatThread | null;
  /** Секунды ожидания ответа модели. */
  elapsedSeconds: number;
}

export interface AdminChatController {
  threads: AdminChatThread[];
  activeThread: AdminChatThread | null;
  activeId: string | null;
  splitId: string | null;
  splitEnabled: boolean;
  /** Комнаты, в которых есть непрочитанный ответ агента. */
  unread: Record<string, boolean>;
  loadingRooms: boolean;
  /** Ошибка операций над списком комнат (создание, переименование, удаление). */
  error: string;
  errorCode: string | null;
  /** true — API админки недоступен (статическая сборка или сервер без базы). */
  unavailable: boolean;
  /** Идёт автообмен хотя бы в одной панели. */
  discussionActive: boolean;
  /** Кого исключили из дискуссии в комнате (localStorage, без БД). */
  mutedFor: (threadId: string) => string[];
  /** Выключить/вернуть агента в дискуссию; последнего активного выключить нельзя. */
  toggleMuted: (threadId: string, slug: string) => void;
  pane: (threadId: string | null) => AdminChatPane;
  selectThread: (id: string) => Promise<void>;
  chooseSplit: (id: string) => Promise<void>;
  toggleSplit: () => void;
  createThread: (input: { mode: AdminChatMode; participants?: string[] }) => Promise<boolean>;
  renameThread: (id: string, title: string) => Promise<void>;
  deleteThread: (id: string) => Promise<void>;
  clearThread: (id: string) => Promise<void>;
  /** `targetSlug` — явный адресат в duo; без него отвечает keyword-роутер. */
  send: (threadId: string, text: string, targetSlug?: string) => Promise<boolean>;
  /**
   * Play: запустить/продолжить автообмен. `maxTurns` — потолок прогона,
   * `completed` — сколько реплик уже пришло (например, ответ на триггер).
   */
  play: (threadId: string, options?: { maxTurns?: number; completed?: number }) => Promise<void>;
  /** Pause: дождаться текущего ответа и остановиться. */
  pause: (threadId: string) => void;
  /** Stop: прервать ожидание и перечитать тред (серверную генерацию не отменяет). */
  stop: (threadId: string) => void;
  /** Собрать «Итог комнаты» одной репликой и сохранить его в тред. */
  summarize: (threadId: string, lang: 'ru' | 'en') => Promise<boolean>;
  reloadThreads: () => Promise<AdminChatThread[]>;
}

const EMPTY_PANE: AdminChatPaneState = {
  messages: [],
  loaded: false,
  loading: false,
  sending: false,
  humanSending: false,
  discussion: 'idle',
  discussionTurns: 0,
  discussionMax: ADMIN_CHAT_DISCUSSION_TURNS,
  error: '',
  errorCode: null,
  startedAt: null,
};

function readMarker(threadId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`${READ_KEY_PREFIX}${threadId}`);
  } catch {
    return null;
  }
}

function writeMarker(threadId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${READ_KEY_PREFIX}${threadId}`, new Date().toISOString());
  } catch {
    // Приватный режим и переполнение хранилища: непрочитанные просто не появятся.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useAdminChat(active: boolean): AdminChatController {
  const [threads, setThreads] = useState<AdminChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [splitId, setSplitId] = useState<string | null>(null);
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [panes, setPanes] = useState<Record<string, AdminChatPaneState>>({});
  const [readAt, setReadAt] = useState<Record<string, string>>({});
  const [mutedByThread, setMutedByThread] = useState<Record<string, string[]>>({});
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [tick, setTick] = useState(0);

  const loadedRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);
  const splitIdRef = useRef<string | null>(null);
  const threadsRef = useRef<AdminChatThread[]>([]);
  const panesRef = useRef<Record<string, AdminChatPaneState>>({});
  const seqRef = useRef<Record<string, number>>({});
  const discussionRef = useRef<string | null>(null);
  /** Управляющие флаги прогона: обновляются синхронно, в отличие от state. */
  const runRef = useRef<{
    threadId: string;
    pauseRequested: boolean;
    stopRequested: boolean;
  } | null>(null);
  /** AbortController активного автохода: Stop прерывает ожидание на клиенте. */
  const abortRef = useRef<Record<string, AbortController>>({});
  /** Ждущие отправки человека: разрешаются, когда цикл ушёл в паузу. */
  const pauseWaitersRef = useRef<Record<string, Array<() => void>>>({});

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    splitIdRef.current = splitId;
  }, [splitId]);

  // Исключения живут в localStorage: сервер получает их списком в каждом ходе,
  // поэтому схема БД не нужна. Читаем лениво для видимых комнат.
  useEffect(() => {
    const ids = [activeId, splitId].filter((id): id is string => Boolean(id));
    if (ids.length === 0) return;

    setMutedByThread((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const id of ids) {
        if (next[id]) continue;
        next[id] = readMuted(id);
        changed = true;
      }
      return changed ? next : previous;
    });
  }, [activeId, splitId]);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  // Один тикер на все панели: счётчики секунд тикают вместе, даже если ходов два.
  const anySending = Object.values(panes).some((pane) => pane.sending);
  useEffect(() => {
    if (!anySending) return;

    const timer = window.setInterval(() => setTick((value) => value + 1), 500);
    return () => window.clearInterval(timer);
  }, [anySending]);

  const patchPane = useCallback((threadId: string, patch: Partial<AdminChatPaneState>) => {
    setPanes((previous) => {
      const current = previous[threadId] ?? EMPTY_PANE;
      const next = { ...previous, [threadId]: { ...current, ...patch } };
      panesRef.current = next;
      return next;
    });
  }, []);

  const bumpThread = useCallback((threadId: string, reply: AdminChatEntry) => {    setThreads((previous) => {
      const updated = previous.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              lastMessage: {
                role: reply.role,
                content: reply.content,
                authorSlug: reply.authorSlug,
                createdAt: reply.createdAt,
              },
            }
          : thread,
      );
      const room = updated.find((thread) => thread.id === threadId);
      return room ? [room, ...updated.filter((thread) => thread.id !== threadId)] : updated;
    });
  }, []);

  /** Локально сдвинуть счётчик бюджета: сервер уже записал расход. */
  const bumpUsage = useCallback((threadId: string, tokens: number) => {
    if (!Number.isFinite(tokens) || tokens <= 0) return;
    setThreads((previous) => {
      const next = previous.map((thread) =>
        thread.id === threadId
          ? { ...thread, tokensUsed: thread.tokensUsed + Math.trunc(tokens) }
          : thread,
      );
      threadsRef.current = next;
      return next;
    });
  }, []);

  const appendEntry = useCallback(
    (threadId: string, entry: AdminChatEntry) => {
      setPanes((previous) => {
        const current = previous[threadId] ?? EMPTY_PANE;
        const next = {
          ...previous,
          [threadId]: { ...current, messages: [...current.messages, entry] },
        };
        panesRef.current = next;
        return next;
      });
      bumpThread(threadId, entry);
    },
    [bumpThread],
  );

  const markRead = useCallback((threadId: string) => {
    writeMarker(threadId);
    setReadAt((previous) => ({
      ...previous,
      [threadId]: new Date().toISOString(),
    }));
  }, []);

  const loadMessages = useCallback(async (threadId: string) => {
    const seq = (seqRef.current[threadId] ?? 0) + 1;
    seqRef.current[threadId] = seq;

    patchPane(threadId, { loading: true, error: '', errorCode: null });

    const result = await fetchAdminChatMessages(threadId);

    if (seqRef.current[threadId] !== seq) return;

    if (result.ok) {
      patchPane(threadId, {
        messages: result.messages,
        loaded: true,
        loading: false,
      });
      setUnavailable(false);
      markRead(threadId);
    } else {
      patchPane(threadId, {
        loading: false,
        loaded: true,
        error: result.error,
        errorCode: result.code ?? null,
      });
      if (result.unavailable) setUnavailable(true);
    }
  }, [markRead, patchPane]);

  const reloadThreads = useCallback(async (): Promise<AdminChatThread[]> => {
    setLoadingRooms(true);

    const result = await fetchAdminChatThreads();

    if (result.ok) {
      setThreads(result.threads);
      threadsRef.current = result.threads;
      setUnavailable(false);
    } else {
      setError(result.error);
      setErrorCode(result.code ?? null);
      if (result.unavailable) setUnavailable(true);
    }

    setLoadingRooms(false);
    return result.ok ? result.threads : [];
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;

    void (async () => {
      const rooms = await reloadThreads();
      if (rooms.length === 0) return;

      setActiveId(rooms[0].id);
      activeIdRef.current = rooms[0].id;
      await loadMessages(rooms[0].id);
    })();
  }, [active, loadMessages, reloadThreads]);

  const selectThread = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) return;

      // Если комната, которую выбрали, уже открыта второй панелью — меняем их
      // местами, а не показываем одно и то же дважды.
      if (splitIdRef.current === id) {
        const previousPrimary = activeIdRef.current;
        setSplitId(previousPrimary);
        splitIdRef.current = previousPrimary;
      }

      setActiveId(id);
      activeIdRef.current = id;
      await loadMessages(id);
    },
    [loadMessages],
  );

  const chooseSplit = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) return;
      setSplitEnabled(true);
      setSplitId(id);
      splitIdRef.current = id;
      await loadMessages(id);
    },
    [loadMessages],
  );

  const toggleSplit = useCallback(() => {
    const next = !splitEnabled;
    setSplitEnabled(next);

    if (next && !splitIdRef.current) {
      const candidate = threadsRef.current.find((thread) => thread.id !== activeIdRef.current);
      if (candidate) {
        setSplitId(candidate.id);
        splitIdRef.current = candidate.id;
        void loadMessages(candidate.id);
      }
    }
  }, [loadMessages, splitEnabled]);

  const createThread = useCallback(
    async (input: { mode: AdminChatMode; participants?: string[] }): Promise<boolean> => {
      setError('');
      setErrorCode(null);

      const result = await createAdminChatThread({
        mode: input.mode,
        participants: input.participants,
      });

      if (!result.ok) {
        setError(result.error);
        setErrorCode(result.code ?? null);
        if (result.unavailable) setUnavailable(true);
        return false;
      }

      setThreads((previous) => {
        const next = [result.thread, ...previous];
        threadsRef.current = next;
        return next;
      });
      setActiveId(result.thread.id);
      activeIdRef.current = result.thread.id;
      patchPane(result.thread.id, { ...EMPTY_PANE, loaded: true });
      return true;
    },
    [patchPane],
  );

  const renameThread = useCallback(async (id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;

    const result = await updateAdminChatThread(id, { title: trimmed });
    if (!result.ok) {
      setError(result.error);
      setErrorCode(result.code ?? null);
      if (result.unavailable) setUnavailable(true);
      return;
    }

    setThreads((previous) => {
      const next = previous.map((thread) =>
        thread.id === id ? { ...thread, title: result.thread.title } : thread,
      );
      threadsRef.current = next;
      return next;
    });
  }, []);

  const deleteThread = useCallback(
    async (id: string) => {
      setError('');

      const result = await deleteAdminChatThread(id);
      if (!result.ok) {
        setError(result.error);
        setErrorCode(result.code ?? null);
        if (result.unavailable) setUnavailable(true);
        return;
      }

      const remaining = threadsRef.current.filter((thread) => thread.id !== id);
      setThreads(remaining);
      threadsRef.current = remaining;

      if (activeIdRef.current === id) {
        const next = remaining[0]?.id ?? null;
        setActiveId(next);
        activeIdRef.current = next;

        // Вторая панель не должна показывать ту же комнату, что и первая.
        if (splitIdRef.current === next) {
          const alternative = remaining.find((thread) => thread.id !== next)?.id ?? null;
          setSplitId(alternative);
          splitIdRef.current = alternative;
        }

        if (next) await loadMessages(next);
      }
      if (splitIdRef.current === id) {
        const next = remaining.find((thread) => thread.id !== activeIdRef.current)?.id ?? null;
        setSplitId(next);
        splitIdRef.current = next;
      }
    },
    [loadMessages],
  );

  const clearThread = useCallback(
    async (id: string) => {
      const result = await clearAdminChatThread(id);
      if (!result.ok) {
        patchPane(id, { error: result.error, errorCode: result.code ?? null });
        if (result.unavailable) setUnavailable(true);
        return;
      }

      patchPane(id, { messages: [] });
      setThreads((previous) => {
        const next = previous.map((thread) =>
          thread.id === id ? { ...thread, lastMessage: null } : thread,
        );
        threadsRef.current = next;
        return next;
      });
    },
    [patchPane],
  );

  const mutedFor = useCallback(
    (threadId: string): string[] => mutedByThread[threadId] ?? readMuted(threadId),
    [mutedByThread],
  );

  const toggleMuted = useCallback(
    (threadId: string, slug: string) => {
      const thread = threadsRef.current.find((candidate) => candidate.id === threadId);
      if (!thread) return;

      const current = mutedByThread[threadId] ?? readMuted(threadId);
      const isMuted = current.includes(slug);
      const active = thread.participants.filter((participant) => !current.includes(participant));

      // Последнего активного агента не выключаем: комната не должна замолчать
      // без явного удаления участника.
      if (!isMuted && active.length <= 1) return;

      const next = isMuted
        ? current.filter((participant) => participant !== slug)
        : [...current, slug];

      writeMuted(threadId, next);
      setMutedByThread((previous) => ({ ...previous, [threadId]: next }));
    },
    [mutedByThread],
  );

  const resolvePauseWaiters = useCallback((threadId: string) => {
    const waiters = pauseWaitersRef.current[threadId];
    if (!waiters) return;
    delete pauseWaitersRef.current[threadId];
    for (const resolve of waiters) resolve();
  }, []);

  /**
   * Дождаться, пока цикл уйдёт в паузу.
   *
   * Нужен отправке человека во время Play: сначала Pause, потом ждём текущий
   * ответ, и только затем POST с новой репликой. Параллельных запросов нет —
   * иначе порядок в треде может стать ложным.
   */
  const waitForPause = useCallback((threadId: string): Promise<void> => {
    const run = runRef.current;
    if (!run || run.threadId !== threadId) return Promise.resolve();

    return new Promise<void>((resolve) => {
      const waiters = pauseWaitersRef.current[threadId] ?? [];
      waiters.push(resolve);
      pauseWaitersRef.current[threadId] = waiters;
    });
  }, []);

  const play = useCallback(
    async (threadId: string, options: { maxTurns?: number; completed?: number } = {}) => {
      const thread = threadsRef.current.find((candidate) => candidate.id === threadId);
      if (!thread || thread.mode !== 'duo') return;
      if (runRef.current) return;

      const pane = panesRef.current[threadId] ?? EMPTY_PANE;

      const maxTurns = Math.max(
        1,
        Math.min(ADMIN_CHAT_DISCUSSION_TURNS, options.maxTurns ?? ADMIN_CHAT_DISCUSSION_TURNS),
      );
      const completed = Math.min(
        options.completed ?? (pane.discussion === 'paused' ? pane.discussionTurns : 0),
        maxTurns,
      );

      discussionRef.current = threadId;
      runRef.current = { threadId, pauseRequested: false, stopRequested: false };
      patchPane(threadId, {
        discussion: 'running',
        discussionTurns: completed,
        discussionMax: maxTurns,
        sending: true,
        humanSending: false,
        startedAt: Date.now(),
        error: '',
        errorCode: null,
      });

      let failed = false;

      try {
        for (let turn = completed; turn < maxTurns; turn += 1) {
          const run = runRef.current;
          if (!run || run.threadId !== threadId || run.stopRequested || run.pauseRequested) break;

          const controller = new AbortController();
          abortRef.current[threadId] = controller;

          const result = await sendAdminChatTurn({
            threadId,
            continue: true,
            exclude: mutedFor(threadId),
            signal: controller.signal,
          });

          if (abortRef.current[threadId] === controller) delete abortRef.current[threadId];

          const runAfter = runRef.current;
          if (!runAfter || runAfter.threadId !== threadId || runAfter.stopRequested) break;
          if (runAfter.pauseRequested) break; // Pause после текущего ответа

          if (!result.ok) {
            if (result.code === 'aborted') break;
            failed = true;
            patchPane(threadId, {
              error: result.error,
              errorCode: result.code ?? null,
              sending: false,
              startedAt: null,
            });
            if (result.unavailable) setUnavailable(true);
            await loadMessages(threadId);
            break;
          }

          appendEntry(threadId, result.reply);
          markRead(threadId);
          bumpUsage(threadId, result.meta.promptTokens + result.meta.completionTokens);
          patchPane(threadId, {
            discussionTurns: turn + 1,
            startedAt: turn + 1 < maxTurns ? Date.now() : null,
          });

          if (runAfter.pauseRequested) break;
          if (turn + 1 < maxTurns) await sleep(DISCUSSION_PAUSE_MS);
        }
      } finally {
        delete abortRef.current[threadId];
        const run = runRef.current;
        const wasStopped = !run || run.threadId !== threadId || run.stopRequested;

        if (runRef.current?.threadId === threadId) runRef.current = null;
        if (discussionRef.current === threadId) discussionRef.current = null;

        if (wasStopped || failed) {
          patchPane(threadId, {
            discussion: 'idle',
            sending: false,
            startedAt: null,
            ...(wasStopped ? { discussionTurns: 0 } : {}),
          });
        } else {
          // Естественный конец прогона или Pause: остаёмся в паузе, счётчик цел.
          patchPane(threadId, { discussion: 'paused', sending: false, startedAt: null });
        }

        resolvePauseWaiters(threadId);
      }
    },
    [
      appendEntry,
      bumpUsage,
      loadMessages,
      markRead,
      mutedFor,
      patchPane,
      resolvePauseWaiters,
    ],
  );

  const pause = useCallback(
    (threadId: string) => {
      const run = runRef.current;
      if (run && run.threadId === threadId && !run.stopRequested) {
        run.pauseRequested = true;
        patchPane(threadId, { discussion: 'pausing' });
      }
    },
    [patchPane],
  );

  const stop = useCallback(
    (threadId: string) => {
      const run = runRef.current;
      if (run && run.threadId === threadId) run.stopRequested = true;
      abortRef.current[threadId]?.abort();
      delete abortRef.current[threadId];

      patchPane(threadId, {
        discussion: 'idle',
        sending: false,
        startedAt: null,
        discussionTurns: 0,
      });
      resolvePauseWaiters(threadId);

      // Сервер мог успеть записать ответ до отмены — подтягиваем тред.
      void loadMessages(threadId);
    },
    [loadMessages, patchPane, resolvePauseWaiters],
  );

  const send = useCallback(
    async (threadId: string, text: string, targetSlug?: string): Promise<boolean> => {
      const message = text.trim();
      const pane = panesRef.current[threadId];
      if (!threadId || !message || pane?.humanSending) return false;

      // Реплика во время Play: Pause, ждём текущий ответ, только потом POST.
      const run = runRef.current;
      const interrupted = Boolean(run && run.threadId === threadId && !run.stopRequested);
      if (interrupted) {
        pause(threadId);
        await waitForPause(threadId);
        // Вмешательство человека начинает новый прогон: счётчик прошлого не тащим.
        patchPane(threadId, { discussion: 'idle', discussionTurns: 0 });
      }

      patchPane(threadId, {
        humanSending: true,
        error: '',
        errorCode: null,
      });

      const result = await sendAdminChatTurn({
        threadId,
        text: message,
        targetSlug,
        exclude: mutedFor(threadId),
      });

      patchPane(threadId, { humanSending: false });

      if (!result.ok) {
        if (result.code === 'aborted') return false;
        patchPane(threadId, { error: result.error, errorCode: result.code ?? null });
        if (result.unavailable) setUnavailable(true);
        // Реплика могла сохраниться до отказа модели — показываем то, что
        // реально лежит в базе, чтобы человек не набрал текст заново дважды.
        await loadMessages(threadId);
        return false;
      }

      if (result.user) appendEntry(threadId, result.user);
      appendEntry(threadId, result.reply);
      bumpUsage(threadId, result.meta.promptTokens + result.meta.completionTokens);
      markRead(threadId);

      // «Обсудите/спор/дискуссия»: первый ответ уже есть, добираем до трёх.
      if (result.meta.suggestPlay) {
        void play(threadId, {
          maxTurns: Math.max(ADMIN_CHAT_TRIGGER_TURNS, result.meta.playTurns || ADMIN_CHAT_TRIGGER_TURNS),
          completed: 1,
        });
      }

      return true;
    },
    [
      appendEntry,
      bumpUsage,
      loadMessages,
      markRead,
      mutedFor,
      pause,
      patchPane,
      play,
      waitForPause,
    ],
  );

  const summarize = useCallback(
    async (threadId: string, lang: 'ru' | 'en'): Promise<boolean> => {
      const paneState = panesRef.current[threadId];
      if (!threadId || paneState?.sending) return false;

      patchPane(threadId, {
        sending: true,
        startedAt: Date.now(),
        error: '',
        errorCode: null,
      });

      const result = await summarizeAdminChatThread({ threadId, lang });

      patchPane(threadId, { sending: false, startedAt: null });

      if (!result.ok) {
        patchPane(threadId, { error: result.error, errorCode: result.code ?? null });
        if (result.unavailable) setUnavailable(true);
        return false;
      }

      appendEntry(threadId, result.reply);
      bumpUsage(threadId, result.meta.promptTokens + result.meta.completionTokens);
      markRead(threadId);
      return true;
    },
    [appendEntry, bumpUsage, markRead, patchPane],
  );

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeId) ?? null,
    [activeId, threads],
  );

  const unread = useMemo(() => {
    const result: Record<string, boolean> = {};
    for (const thread of threads) {
      const last = thread.lastMessage;
      if (!last || last.role !== 'assistant') continue;
      const seen = readAt[thread.id] ?? readMarker(thread.id);
      if (!seen || new Date(last.createdAt).getTime() > new Date(seen).getTime()) {
        result[thread.id] = true;
      }
    }
    return result;
  }, [readAt, threads]);

  const pane = useCallback(
    (threadId: string | null): AdminChatPane => {
      if (!threadId) {
        return { ...EMPTY_PANE, thread: null, elapsedSeconds: 0 };
      }
      const state = panes[threadId] ?? EMPTY_PANE;
      return {
        ...state,
        thread: threads.find((thread) => thread.id === threadId) ?? null,
        elapsedSeconds: state.startedAt
          ? Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000))
          : 0,
      };
    },
    // `tick` в зависимостях: без него секундомер в панели не обновлялся бы.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panes, threads, tick],
  );

  return {
    threads,
    activeThread,
    activeId,
    splitId,
    splitEnabled,
    unread,
    loadingRooms,
    error,
    errorCode,
    unavailable,
    discussionActive:
      Boolean(discussionRef.current) ||
      Object.values(panes).some((pane) => pane.discussion !== 'idle'),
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
    reloadThreads,
  };
}
