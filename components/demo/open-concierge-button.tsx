'use client';

/**
 * Кнопка «открыть консьержа» для демо-сайта клиники.
 *
 * Виджет (public/widget.js) публикует window.MonoWidget с open/close/toggle.
 * Пока скрипт не загрузился, кнопка остаётся обычной ссылкой на телефон:
 * без виджета посетитель всё равно должен иметь способ записаться.
 */

type Props = {
  className?: string;
  children: React.ReactNode;
};

export default function OpenConciergeButton({ className, children }: Props) {
  function open() {
    const api = (window as unknown as { MonoWidget?: { open?: () => void } }).MonoWidget;
    api?.open?.();
  }

  return (
    <button type="button" onClick={open} className={className}>
      {children}
    </button>
  );
}
