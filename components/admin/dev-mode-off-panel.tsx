'use client';

import { useEffect, useRef } from 'react';
import { Power, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Микро-подтверждение отключения Developer Mode.
 *
 * ⏻ на капсуле не должен срабатывать случайно: режим выключается целиком,
 * капсула исчезает, вернуть можно только в «Настройках». Поэтому кнопка Power
 * открывает маленькую панель, а не действует сразу. Панель немодальная (как Aa):
 * Esc и клик вне — отмена, фокус возвращает вызывающая кнопка.
 */

export interface DevModeOffPanelProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DevModeOffPanel({ onConfirm, onCancel }: DevModeOffPanelProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    }

    function handlePointer(event: PointerEvent) {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.target instanceof Node && panel.contains(event.target)) return;
      onCancel();
    }

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('pointerdown', handlePointer, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('pointerdown', handlePointer, true);
    };
  }, [onCancel]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label={copy.transport.powerTitle}
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 3.25rem)' }}
      className="fixed inset-x-0 z-40 mx-auto w-[248px] overflow-hidden rounded-agentos border border-agentos-islandLine bg-agentos-island text-agentos-islandInk shadow-[0_16px_40px_rgba(10,10,10,0.35)]"
    >
      <div className="flex items-center justify-between border-b border-agentos-islandLine px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-agentos-islandMuted">
          <Power size={11} strokeWidth={2} aria-hidden="true" />
          {copy.transport.powerTitle}
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label={copy.close}
          className="flex h-6 w-6 items-center justify-center rounded-control text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk"
        >
          <X size={12} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-1.5 px-3 py-2">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-islandLine px-2.5 text-[11px] text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk"
        >
          {copy.transport.cancel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="inline-flex h-7 items-center whitespace-nowrap rounded-control bg-agentos-islandInk px-2.5 text-[11px] font-medium text-agentos-island transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk"
        >
          {copy.transport.confirmDisable}
        </button>
      </div>

      <p className={cn('border-t border-agentos-islandLine px-3 py-1.5 text-[10px] leading-[1.4] text-agentos-islandMuted')}>
        {copy.transport.disableHint}
      </p>
    </div>
  );
}
