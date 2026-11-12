'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  clearAdminChatMessages,
  fetchAdminChatHistory,
  sendAdminChatMessage,
} from '@/lib/admin/client';
// Только тип: серверный модуль чата (Supabase + LLM) в бандл попадать не должен.
import type { AdminChatEntry } from '@/lib/admin/chat';

/**
 * Состояние чата админки: история, отправка, очистка.
 *
 * Хук отдельный от панели осознанно: это единственное место, где живёт
 * транспорт. Сегодня он ждёт полный ответ POST-запроса; когда у War Room
 * появится стриминг, поменяется тело `send` (fetch → SSE-поток), а разметка
 * треда, композер и автоскролл останутся прежними.
 *
 * Загрузка — только при первом открытии вкладки: панели в админке остаются
 * смонтированными (`hidden`), поэтому без флага `active` чат ходил бы в API на
 * каждой странице панели.
 */

export interface AdminChatController {
  messages: AdminChatEntry[];
  loading: boolean;
  sending: boolean;
  clearing: boolean;
  /** Текст последней ошибки; пустая строка — ошибок нет. */
  error: string;
  /** true — API админки недоступен (статическая сборка или сервер без базы). */
  unavailable: boolean;
  send: (text: string) => Promise<boolean>;
  clear: () => Promise<void>;
  reload: () => Promise<void>;
}

export function useAdminChat(active: boolean): AdminChatController {
  const [messages, setMessages] = useState<AdminChatEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const loadedRef = useRef(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');

    const result = await fetchAdminChatHistory();

    if (result.ok) {
      setMessages(result.messages);
      setUnavailable(false);
    } else {
      setError(result.error);
      setUnavailable(Boolean(result.unavailable));
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void reload();
  }, [active, reload]);

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const message = text.trim();
      if (!message || sending) return false;

      setSending(true);
      setError('');

      const result = await sendAdminChatMessage(message);

      setSending(false);

      if (!result.ok) {
        setError(result.error);
        // Реплика могла сохраниться до падения модели — показываем то, что
        // реально лежит в базе, чтобы человек не набрал текст заново дважды.
        void reload();
        return false;
      }

      setMessages((previous) => [...previous, result.user, result.reply]);
      return true;
    },
    [reload, sending],
  );

  const clear = useCallback(async () => {
    setClearing(true);
    setError('');

    const result = await clearAdminChatMessages();

    setClearing(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setMessages([]);
  }, []);

  return { messages, loading, sending, clearing, error, unavailable, send, clear, reload };
}
