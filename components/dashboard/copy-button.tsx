'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';

type CopyState = 'idle' | 'copied' | 'error';

/**
 * Копирование в буфер обмена с запасным путём.
 *
 * `navigator.clipboard` доступен только в защищённом контексте (https или
 * localhost). Сайт открывается и по http на локальной сети, и статикой с
 * файловой системы, поэтому при отказе API пробуем старый `execCommand`:
 * без него кнопка молча не работала бы именно там, где кабинет показывают.
 */
async function writeToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Нет разрешения или контекст небезопасный — идём дальше.
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.top = '0';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(field);
    return copied;
  } catch {
    return false;
  }
}

interface CopyButtonProps {
  value: string;
  label: string;
  copiedLabel?: string;
  variant?: 'primary' | 'outline';
  /** Компактная квадратная кнопка: для угла рамки с кодом. */
  iconOnly?: boolean;
  /** Растянуть на всю ширину контейнера: для кнопки под кодом. */
  block?: boolean;
  className?: string;
  /**
   * Вызывается только после успешного копирования. Кабинет отмечает этим шаг
   * онбординга: сам факт копирования — единственный сигнал «скрипт у клиента».
   */
  onCopied?: () => void;
}

/** Кнопка копирования: три состояния с понятным откатом, если буфер недоступен. */
export function CopyButton({
  value,
  label,
  copiedLabel,
  variant = 'primary',
  iconOnly = false,
  block = false,
  className,
  onCopied,
}: CopyButtonProps) {
  const { t } = useDashboardI18n();
  /** Текст состояния «скопировано»: переопределяется пропом, иначе берётся из словаря. */
  const copiedText = copiedLabel ?? t.copy.copied;
  const [state, setState] = useState<CopyState>('idle');
  const [isCopying, setIsCopying] = useState(false);
  const resetTimer = useRef<number | null>(null);
  const copyingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  async function handleCopy() {
    // Состояние обновляется асинхронно: ref не даёт запустить второе копирование
    // повторным кликом, пока первое ещё пишет в буфер.
    if (copyingRef.current) return;
    copyingRef.current = true;
    setIsCopying(true);

    try {
      const copied = await writeToClipboard(value);
      setState(copied ? 'copied' : 'error');
      // Только успех: ошибка буфера не должна закрывать шаг онбординга.
      if (copied) onCopied?.();
    } finally {
      copyingRef.current = false;
      setIsCopying(false);
    }

    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setState('idle'), 2400);
  }

  const isError = state === 'error';
  const isCopied = state === 'copied';

  return (
    <span
      className={cn(
        iconOnly ? 'inline-flex' : 'inline-flex flex-col items-start gap-1',
        block && 'flex w-full',
        className,
      )}
    >
      <button
        type="button"
        onClick={handleCopy}
        disabled={isCopying}
        aria-busy={isCopying}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? (isCopied ? copiedText : label) : undefined}
        className={cn(
          'inline-flex items-center justify-center whitespace-nowrap rounded-control text-[13px] font-medium transition-all duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
          'active:scale-[0.98]',
          iconOnly ? 'h-8 w-8 p-0' : 'h-9 gap-1.5 px-3.5',
          block && !iconOnly && 'w-full',
          isError
            ? 'border border-agentos-line bg-agentos-card text-agentos-down hover:bg-agentos-soft'
            : variant === 'primary'
              ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
              : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft',
        )}
      >
        {isCopied ? (
          <Check size={iconOnly ? 15 : 14} strokeWidth={2} aria-hidden="true" />
        ) : isError && iconOnly ? (
          <CircleAlert size={15} strokeWidth={1.8} aria-hidden="true" />
        ) : (
          <Copy size={iconOnly ? 15 : 14} strokeWidth={1.7} aria-hidden="true" />
        )}
        {!iconOnly && (isError ? t.copy.failed : isCopied ? copiedText : label)}
      </button>
      <span role="status" className="sr-only">
        {isCopied ? t.copy.announceCopied : isError ? t.copy.announceFailed : ''}
      </span>
    </span>
  );
}
