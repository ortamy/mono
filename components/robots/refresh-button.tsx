'use client';

import { useState, useTransition } from 'react';
import { RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThinkingOrb } from '../admin/ThinkingOrb';

/**
 * Кнопка «Обновить».
 *
 * Данные статические — страницу публикует GitHub Pages, — поэтому обновление
 * пока означает перезагрузку документа: работающие часы сессии меняют только
 * подпись под кнопкой, а список действий приходит с сервера.
 *
 * Переход в состоянии "pending" заканчивается перезагрузкой, и анимация
 * успевает отработать до ухода страницы; если браузер вернёт документ из
 * bfcache, состояние сбросится само.
 */
export default function RefreshButton() {
  const [isPending, startTransition] = useTransition();
  const [clicked, setClicked] = useState(false);

  function handleRefresh() {
    setClicked(true);
    startTransition(() => {
      window.location.reload();
    });
  }

  return (
    <button
      type="button"
      onClick={handleRefresh}
      aria-label="Обновить данные"
      className={cn(
        'inline-flex h-9 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-3.5',
        'text-[12px] font-medium text-agentos-ink transition-colors duration-200',
        'hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
        'disabled:pointer-events-none disabled:opacity-60',
      )}
      disabled={isPending}
    >
      {(isPending || clicked) ? (
        <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
      ) : (
        <RotateCw size={13} strokeWidth={1.9} aria-hidden="true" />
      )}
      {isPending ? 'Обновление' : 'Обновить'}
    </button>
  );
}
