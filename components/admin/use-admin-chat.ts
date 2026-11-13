'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  clearAdminChatThread,
  createAdminChatThread,
  deleteAdminChatThread,
  fetchAdminChatMessages,
  fetchAdminChatThreads,
  sendAdminChatTurn,
  updateAdminChatThread,
} from '@/lib/admin/client';
// Только тип: серверный модуль чата (Supabase + LLM) в бандл попадать не должен.
import type { AdminChatEntry, AdminChatMode, AdminChatThread } from '@/lib/admin/chat';

/**
 * Состояние комнат чата: список, активная комната, история, ходы модели.
 *
 * Хук отдельный от панели осознанно: это единственное место, где живёт
 * транспорт. Сегодня он ждёт полный ответ POST-запроса и сам крутит автообмен
 * duo; когда появится стриминг, поменяется тело `send`/`discuss`
 * (fetch → SSE-поток), а разметка треда, композер и автоскролл останутся прежними.
 *
 * Автообмен — клиентский цикл, а не серверный воркер: восемь реплик по одному
 * запросу, «Стоп» — это флаг, который прекращает следующие вызовы. Так сервер
 * остаётся stateless, а каждый запрос коротким.
 */

/** Сколько реплик агентов длится один автообмен. Подтверждено с основателем. */
export const ADMIN_CHAT_DISCUSSION_TURNS = 8;

/** Пауза между репликами: без неё обмен выглядит как один слипшийся ответ. */
const DISCUSSION_PAUSE_MS = 1_200;

export interface AdminChatController {
  threads: AdminChatThread[];
  activeThread: AdminChatThread | null;
  messages: AdminChatEntry[];
  loadingRooms: boolean;
  loadingMessages: boolean;
  sending: boolean;
  clearing: boolean;
  deleting: boolean;
  /** Идёт автообмен duo. */
  discussing: boolean;
  /** Сколько реплик автообмена уже пришло в этом прогоне. */
  discussionTurns: number;
  /** Текст последней ошибки; пустая строка — ошибок нет. */
  error: string;
  /** Машинный код ошибки: `llm_credits`, `budget`, `duo_participants`, … */
  errorCode: string | null;
  /** true — API админки недоступен (статическая сборка или сервер без базы). */
  unavailable: boolean;
  /** Сколько секунд ждём ответ модели: видно, что запрос жив, а не завис. */
  elapsedSeconds: number;
  selectThread: (id: string) => Promise<void>;
  createThread: (input: { mode: AdminChatMode; participants?: string[] }) => Promise<boolean>;
  renameThread: (id: string, title: string) => Promise<void>;
  deleteThread: (id: string) => Promise<void>;
  clearActive: () => Promise<void>;
  /** `targetSlug` — явный адресат в duo; без него отвечает последний говоривший. */
  send: (text: string, targetSlug?: string) => Promise<boolean>;
  /** Запустить автообмен duo (до восьми реплик). */
  discuss: () => Promise<void>;
  /** Остановить автообмен после текущего хода. */
  stopDiscussion: () => void;
  /** Перечитать рейл; возвращает актуальный список, чтобы не ждать стейта. */
  reloadThreads: () => Promise<AdminChatThread[]>;
}

function fail(
  setError: (value: string) => void,
  setErrorCode: (value: string | null) => void,
  setUnavailable: (value: boolean) => void,
  message: string,
  code?: string | null,
  unavailable = false,
): void {
  setError(message);
  setErrorCode(code ?? null);
  setUnavailable(unavailable);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useAdminChat(active: boolean): AdminChatController {
  const [threads, setThreads] = useState<AdminChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AdminChatEntry[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [discussing, setDiscussing] = useState(false);
  const [discussionTurns, setDiscussionTurns] = useState(0);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const loadedRef = useRef(false);
  // Ответ мог прийти уже после переключения комнаты: без этих ref'ов история
  // одной комнаты перезаписывала бы тред другой.
  const activeIdRef = useRef<string | null>(null);
  const requestSeq = useRef(0);
  const discussingRef = useRef(false);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Секундомер ожидания. При мёртвых провайдерах ход идёт до минуты, и без
  // счётчика интерфейс выглядит зависшим.
  useEffect(() => {
    if (!sending) {
      setElapsedSeconds(0);
      return;
    }

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);

    return () => window.clearInterval(timer);
  }, [sending]);

  const loadMessages = useCallback(async (threadId: string) => {
    const seq = ++requestSeq.current;
    setLoadingMessages(true);

    const result = await fetchAdminChatMessages(threadId);

    if (seq !== requestSeq.current || activeIdRef.current !== threadId) return;

    if (result.ok) {
      setMessages(result.messages);
      setUnavailable(false);
      setError('');
      setErrorCode(null);
    } else {
      fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
    }

    setLoadingMessages(false);
  }, []);

  const reloadThreads = useCallback(async (): Promise<AdminChatThread[]> => {
    setLoadingRooms(true);

    const result = await fetchAdminChatThreads();

    if (result.ok) {
      setThreads(result.threads);
      setUnavailable(false);
    } else {
      fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
    }

    setLoadingRooms(false);
    return result.ok ? result.threads : [];
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;

    void (async () => {
      const rooms = await reloadThreads();
      if (rooms.length > 0) {
        setActiveId(rooms[0].id);
        activeIdRef.current = rooms[0].id;
        await loadMessages(rooms[0].id);
      }
    })();
  }, [active, loadMessages, reloadThreads]);

  const selectThread = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) return;
      discussingRef.current = false;
      setActiveId(id);
      activeIdRef.current = id;
      setMessages([]);
      setDiscussionTurns(0);
      await loadMessages(id);
    },
    [loadMessages],
  );

  const createThread = useCallback(
    async (input: { mode: AdminChatMode; participants?: string[] }): Promise<boolean> => {
      setError('');
      setErrorCode(null);

      const result = await createAdminChatThread({
        mode: input.mode,
        participants: input.participants,
      });

      if (!result.ok) {
        fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
        return false;
      }

      setThreads((previous) => [result.thread, ...previous]);
      setActiveId(result.thread.id);
      activeIdRef.current = result.thread.id;
      setMessages([]);
      setDiscussionTurns(0);
      return true;
    },
    [],
  );

  const renameThread = useCallback(async (id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;

    const result = await updateAdminChatThread(id, { title: trimmed });
    if (!result.ok) {
      fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
      return;
    }

    setThreads((previous) =>
      previous.map((thread) => (thread.id === id ? { ...thread, title: result.thread.title } : thread)),
    );
  }, []);

  const deleteThread = useCallback(
    async (id: string) => {
      setDeleting(true);
      setError('');

      const result = await deleteAdminChatThread(id);

      setDeleting(false);

      if (!result.ok) {
        fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
        return;
      }

      const remaining = threads.filter((thread) => thread.id !== id);
      setThreads(remaining);

      if (activeIdRef.current === id) {
        const next = remaining[0]?.id ?? null;
        setActiveId(next);
        activeIdRef.current = next;
        setMessages([]);
        if (next) await loadMessages(next);
      }
    },
    [loadMessages, threads],
  );

  const clearActive = useCallback(async () => {
    const threadId = activeIdRef.current;
    if (!threadId) return;

    setClearing(true);
    setError('');

    const result = await clearAdminChatThread(threadId);

    setClearing(false);

    if (!result.ok) {
      fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
      return;
    }

    setMessages([]);
    setThreads((previous) =>
      previous.map((thread) =>
        thread.id === threadId ? { ...thread, lastMessage: null } : thread,
      ),
    );
  }, []);

  /** Добавить реплику в тред и поднять комнату в рейле — как в мессенджерах. */
  const applyReply = useCallback((threadId: string, reply: AdminChatEntry) => {
    setMessages((previous) => [...previous, reply]);
    setThreads((previous) => {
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
      const activeRoom = updated.find((thread) => thread.id === threadId);
      return activeRoom
        ? [activeRoom, ...updated.filter((thread) => thread.id !== threadId)]
        : updated;
    });
  }, []);

  const send = useCallback(
    async (text: string, targetSlug?: string): Promise<boolean> => {
      const threadId = activeIdRef.current;
      const message = text.trim();
      if (!threadId || !message || sending) return false;

      setSending(true);
      setError('');
      setErrorCode(null);

      const result = await sendAdminChatTurn({
        threadId,
        text: message,
        targetSlug,
      });

      setSending(false);

      if (activeIdRef.current !== threadId) return false;

      if (!result.ok) {
        fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
        // Реплика могла сохраниться до отказа модели — показываем то, что
        // реально лежит в базе, чтобы человек не набрал текст заново дважды.
        await loadMessages(threadId);
        return false;
      }

      if (result.user) applyReply(threadId, result.user);
      applyReply(threadId, result.reply);
      return true;
    },
    [applyReply, loadMessages, sending],
  );

  const stopDiscussion = useCallback(() => {
    discussingRef.current = false;
  }, []);

  const discuss = useCallback(async () => {
    const thread = activeThreadOrNull(threads, activeIdRef.current);
    if (!thread || thread.mode !== 'duo' || discussingRef.current || sending) return;

    discussingRef.current = true;
    setDiscussing(true);
    setDiscussionTurns(0);
    setSending(true);
    setError('');
    setErrorCode(null);

    try {
      for (let turn = 0; turn < ADMIN_CHAT_DISCUSSION_TURNS; turn += 1) {
        if (!discussingRef.current) break;
        if (activeIdRef.current !== thread.id) break;

        const result = await sendAdminChatTurn({ threadId: thread.id, continue: true });

        if (!result.ok) {
          fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
          await loadMessages(thread.id);
          break;
        }

        if (activeIdRef.current !== thread.id) break;

        applyReply(thread.id, result.reply);
        setDiscussionTurns(turn + 1);

        if (turn < ADMIN_CHAT_DISCUSSION_TURNS - 1) await sleep(DISCUSSION_PAUSE_MS);
      }
    } finally {
      discussingRef.current = false;
      setDiscussing(false);
      setSending(false);
    }
  }, [applyReply, loadMessages, sending, threads]);

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeId) ?? null,
    [activeId, threads],
  );

  return {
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
    reloadThreads,
  };
}

/** Активная комната по ref, чтобы автообмен не зависел от stale-стейта. */
function activeThreadOrNull(
  threads: AdminChatThread[],
  id: string | null,
): AdminChatThread | null {
  if (!id) return null;
  return threads.find((thread) => thread.id === id) ?? null;
}
