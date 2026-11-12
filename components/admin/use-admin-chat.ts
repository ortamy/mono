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
import type { AdminChatEntry, AdminChatThread } from '@/lib/admin/chat';

/**
 * Состояние комнат чата: список, активная комната, история, ход модели.
 *
 * Хук отдельный от панели осознанно: это единственное место, где живёт
 * транспорт. Сегодня он ждёт полный ответ POST-запроса; когда появится
 * стриминг, поменяется тело `send` (fetch → SSE-поток), а разметка треда,
 * композер и автоскролл останутся прежними.
 *
 * Загрузка — только при первом открытии вкладки: панели в админке остаются
 * смонтированными (`hidden`), поэтому без флага `active` чат ходил бы в API на
 * каждой странице панели.
 */

export interface AdminChatController {
  threads: AdminChatThread[];
  activeThread: AdminChatThread | null;
  messages: AdminChatEntry[];
  loadingRooms: boolean;
  loadingMessages: boolean;
  sending: boolean;
  clearing: boolean;
  deleting: boolean;
  /** Текст последней ошибки; пустая строка — ошибок нет. */
  error: string;
  /** Машинный код ошибки: `llm_credits`, `budget`, `duo_not_ready`, … */
  errorCode: string | null;
  /** true — API админки недоступен (статическая сборка или сервер без базы). */
  unavailable: boolean;
  /** Сколько секунд ждём ответ модели: видно, что запрос жив, а не завис. */
  elapsedSeconds: number;
  selectThread: (id: string) => Promise<void>;
  createThread: () => Promise<void>;
  renameThread: (id: string, title: string) => Promise<void>;
  deleteThread: (id: string) => Promise<void>;
  clearActive: () => Promise<void>;
  send: (text: string) => Promise<boolean>;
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

export function useAdminChat(active: boolean): AdminChatController {
  const [threads, setThreads] = useState<AdminChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AdminChatEntry[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const loadedRef = useRef(false);
  // Ответ мог прийти уже после переключения комнаты: без этих ref'ов история
  // одной комнаты перезаписывала бы тред другой.
  const activeIdRef = useRef<string | null>(null);
  const requestSeq = useRef(0);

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
        await loadMessages(rooms[0].id);
      }
    })();
  }, [active, loadMessages, reloadThreads]);

  const selectThread = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) return;
      setActiveId(id);
      activeIdRef.current = id;
      setMessages([]);
      await loadMessages(id);
    },
    [loadMessages],
  );

  const createThread = useCallback(async () => {
    setError('');
    setErrorCode(null);

    const result = await createAdminChatThread();

    if (!result.ok) {
      fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
      return;
    }

    setThreads((previous) => [result.thread, ...previous]);
    setActiveId(result.thread.id);
    activeIdRef.current = result.thread.id;
    setMessages([]);
  }, []);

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

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const threadId = activeIdRef.current;
      const message = text.trim();
      if (!threadId || !message || sending) return false;

      setSending(true);
      setError('');
      setErrorCode(null);

      const result = await sendAdminChatTurn({ threadId, text: message });

      setSending(false);

      if (activeIdRef.current !== threadId) return false;

      if (!result.ok) {
        fail(setError, setErrorCode, setUnavailable, result.error, result.code, result.unavailable);
        // Реплика могла сохраниться до отказа модели — показываем то, что
        // реально лежит в базе, чтобы человек не набрал текст заново дважды.
        await loadMessages(threadId);
        return false;
      }

      setMessages((previous) => [...previous, result.user, result.reply]);
      setThreads((previous) => {
        const updated = previous.map((thread) =>
          thread.id === threadId
            ? {
                ...thread,
                lastMessage: {
                  role: result.reply.role,
                  content: result.reply.content,
                  authorSlug: result.reply.authorSlug,
                  createdAt: result.reply.createdAt,
                },
              }
            : thread,
        );
        // Комната, в которой был ход, уезжает наверх рейла — как в мессенджерах.
        const active = updated.find((thread) => thread.id === threadId);
        return active ? [active, ...updated.filter((thread) => thread.id !== threadId)] : updated;
      });

      return true;
    },
    [loadMessages, sending],
  );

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
    reloadThreads,
  };
}
