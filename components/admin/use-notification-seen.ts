'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminNotification } from '@/lib/admin/notifications';

/**
 * «Прочитано» для ленты уведомлений: один watermark в localStorage.
 *
 * Почему не `is_read` в `admin_actions`. Журнал — неизменяемый аудит (его читают
 * метрики и Watchdog, он растёт тысячами строк), а вход в админку один
 * (`ADMIN_LOGIN`), поэтому флаг «прочитано» был бы всё равно глобальным. Один
 * timestamp дешевле: нет миграции, нет пишущего роута и нет обновления строк на
 * каждое открытие вкладки.
 *
 * Семантика — «увидено», а не «подтверждено по одному»: при открытии вкладки
 * watermark сдвигается к самому новому событию, а id непрочитанных на этот
 * момент строк остаются подсвеченными до конца сессии. Часы клиента не
 * участвуют: сравниваются серверные ISO-времена, поэтому расхождение часов не
 * пометит будущие события прочитанными.
 *
 * Первый визит: базой становится самое новое событие. Иначе в первый же день
 * бейдж показал бы «100 непрочитанных» и перестал бы что-либо значить.
 */

/** Ключ версионирован: смена формата не должна читать старое значение. */
const STORAGE_KEY = 'mono.admin.notifications.seenAt';

function readSeenAt(): string | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    return Number.isFinite(Date.parse(value)) ? value : null;
  } catch {
    // Приватный режим или запрет хранилища — считаем, что базы нет.
    return null;
  }
}

function writeSeenAt(value: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Запись не критична: бейдж просто останется прежним до перезагрузки.
  }
}

export interface NotificationSeenState {
  /** Сколько событий новее watermark: это число и рисует бейдж в навигации. */
  unreadCount: number;
  /** Id строк, которые были непрочитанными в момент открытия вкладки. */
  highlightedIds: ReadonlySet<string>;
  /** Сдвинуть watermark к самому новому событию и снять бейдж. */
  markSeen: () => void;
}

export function useNotificationSeen(
  notifications: readonly AdminNotification[],
): NotificationSeenState {
  // `undefined` — ключ ещё не прочитан. До гидратации бейдж не рисуем, чтобы
  // серверный HTML и первый клиентский рендер совпали.
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined);
  const [highlightedIds, setHighlightedIds] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    // Таймер, а не setState в теле эффекта: браузерный localStorage недоступен
    // на сервере, а правило react-hooks/set-state-in-effect запрещает
    // синхронный setState прямо в эффекте.
    const timer = setTimeout(() => setSeenAt(readSeenAt()), 0);
    return () => clearTimeout(timer);
  }, []);

  const newestAt = notifications.length > 0 ? notifications[0].at : null;

  // Первый визит: фиксируем базу, не подсвечивая всю ленту.
  useEffect(() => {
    if (seenAt !== null || newestAt === null) return;
    const timer = setTimeout(() => {
      writeSeenAt(newestAt);
      setSeenAt(newestAt);
    }, 0);
    return () => clearTimeout(timer);
  }, [seenAt, newestAt]);

  const unreadCount = useMemo(() => {
    if (!seenAt || notifications.length === 0) return 0;
    return notifications.filter((item) => item.at > seenAt).length;
  }, [notifications, seenAt]);

  const markSeen = useCallback(() => {
    if (!newestAt) return;

    // Снимок «новых» до сдвига: после него подсветке уже неоткуда взяться.
    const fresh = seenAt ? notifications.filter((item) => item.at > seenAt) : [];
    setHighlightedIds(new Set(fresh.map((item) => item.id)));

    writeSeenAt(newestAt);
    // Watermark не откатывается назад, даже если лента пришла с более старым
    // верхним событием (пересеяли демо-данные, часы сервера «ушли» назад).
    setSeenAt((current) => (current && current > newestAt ? current : newestAt));
  }, [notifications, seenAt, newestAt]);

  return { unreadCount, highlightedIds, markSeen };
}
