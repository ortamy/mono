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

type WidgetWindow = Window & {
  MonoWidget?: { open?: () => void };
  __monoWidgetOpenPending?: boolean;
};

export default function OpenConciergeButton({ className, children }: Props) {
  function open() {
    const win = window as unknown as WidgetWindow;
    if (win.MonoWidget?.open) {
      win.MonoWidget.open();
      return;
    }
    // Скрипт виджета ещё грузится: запоминаем намерение, и виджет откроет чат
    // сразу после монтирования (см. components/widget/widget-launcher.tsx).
    win.__monoWidgetOpenPending = true;
  }

  return (
    <button type="button" onClick={open} className={className}>
      {children}
    </button>
  );
}
