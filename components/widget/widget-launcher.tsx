'use client';

/**
 * Кнопка запуска AI-консьержа + загрузчик public/widget.js.
 *
 * Раньше страницы подключали виджет голым `<script src="/widget.js" defer>`.
 * Из этого выходили две проблемы:
 *
 *  1. Кнопка физически появлялась только после загрузки и выполнения ~190 КБ
 *     скрипта — на медленной сети это секунды, а до этого в углу пусто.
 *     Теперь разметка кнопки рендерится на сервере вместе со страницей и видна
 *     с первого кадра: ни скрипт, ни /api/widget/config её не задерживают.
 *
 *  2. При клиентской навигации Next.js вставляет <script> из RSC-дерева в DOM,
 *     но не выполняет его. Виджет стартовал только после перезагрузки страницы.
 *     Теперь скрипт ставит useEffect — он срабатывает и при мягкой навигации.
 *
 * Виджет при старте прячет эту кнопку и показывает свой лаунчер в Shadow DOM
 * (public/widget.js, mount()), поэтому кнопка не дублируется. Клик до загрузки
 * скрипта запоминается в window.__monoWidgetOpenPending: виджет откроет чат
 * сразу после монтирования, и посетителю не придётся кликать второй раз.
 */

import { useCallback, useEffect, useRef } from 'react';

import RobotMark from '@/components/brand/robot-mark';
import { publicPath } from '@/lib/site';

/** Что виджет публикует в window (см. public/widget.js, window.MonoWidget). */
type MonoWidgetWindow = Window & {
  MonoWidget?: { open?: () => void };
  __monoWidgetLoaded?: boolean;
  __monoWidgetOpenPending?: boolean;
};

/** Версия клиентского скрипта: бампается, когда меняется UI-протокол. */
const WIDGET_SCRIPT_VERSION = 2;

/**
 * Версионированный URL скрипта. Старые вставки без `?v=` продолжают жить на
 * закэшированном `widget.js`; новые страницы получают версию, которую понимает
 * текущий сервер. Если вызывающий код уже передал `v`, не дублируем.
 */
function withWidgetVersion(src: string): string {
  if (/[?&]v=/.test(src)) return src;
  return `${src}${src.includes('?') ? '&' : '?'}v=${WIDGET_SCRIPT_VERSION}`;
}

type Props = {
  /** Публичный ключ из личного кабинета: с ним виджет запрашивает конфиг. */
  apiKey: string;
  /** Путь до скрипта; по умолчанию /widget.js?v=2 с учётом basePath деплоя. */
  src?: string;
  /**
   * Язык серверной кнопки-заглушки. Сам интерфейс виджета выбирает язык сам:
   * сначала localStorage (`mono_widget_lang`), затем атрибут lang страницы,
   * затем ru; выбранный язык уходит в /api/widget/config как ?lang=…, чтобы
   * приветствие и быстрые кнопки пришли на нём же. Здесь — только доступная
   * подпись кнопки, иначе на /en скринридер читал бы русское «Открыть чат».
   */
  lang?: 'ru' | 'en';
};

export default function WidgetLauncher({ apiKey, src, lang = 'ru' }: Props) {
  const launcherRef = useRef<HTMLButtonElement>(null);
  const scriptSrc = withWidgetVersion(src || publicPath('/widget.js'));

  // Скрипт виджета: ставим после гидратации. Голый <script> в разметке страницы
  // при клиентской навигации не выполняется, а useEffect — выполняется всегда.
  useEffect(() => {
    const win = window as MonoWidgetWindow;
    if (win.__monoWidgetLoaded) return;
    // Тот же компонент в Strict Mode или второй экземпляр на странице:
    // не грузим один и тот же скрипт дважды.
    if (document.querySelector('script[data-mono-widget-loader]')) return;

    const script = document.createElement('script');
    script.src = scriptSrc;
    script.async = true;
    script.setAttribute('data-api-key', apiKey);
    script.setAttribute('data-mono-widget-loader', '');
    script.setAttribute('data-widget-version', String(WIDGET_SCRIPT_VERSION));
    document.body.appendChild(script);
  }, [apiKey, scriptSrc]);

  // Как только виджет смонтировался — убираем серверную кнопку, чтобы в углу
  // остался один лаунчер. MutationObserver, а не событие: виджет может
  // смонтироваться раньше гидратации (скрипт из кэша) или позже.
  useEffect(() => {
    const placeholder = launcherRef.current;
    if (!placeholder) return;

    const hideIfWidgetReady = () => {
      if (!document.querySelector('[data-mono-widget]')) return false;
      // Именно display, а не атрибут hidden: tailwind-класс flex перебивает
      // браузерный стиль [hidden]{display:none}.
      placeholder.style.display = 'none';
      return true;
    };

    if (hideIfWidgetReady()) return;

    const observer = new MutationObserver(() => {
      if (hideIfWidgetReady()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);

  const openChat = useCallback(() => {
    const win = window as MonoWidgetWindow;
    if (win.MonoWidget && typeof win.MonoWidget.open === 'function') {
      win.MonoWidget.open();
      return;
    }
    // Скрипт ещё грузится — виджет откроется сам, как только смонтируется.
    win.__monoWidgetOpenPending = true;
  }, []);

  return (
    <>
      {/* Ранний старт загрузки скрипта: инлайновый загрузчик в useEffect
          сработает только после гидратации, а preload начинает скачивание
          сразу при разборе HTML. */}
      <link rel="preload" as="script" href={scriptSrc} />
      <button
        ref={launcherRef}
        type="button"
        data-mono-launcher=""
        aria-label={lang === 'en' ? 'Open chat' : 'Открыть чат'}
        onClick={openChat}
        className="fixed bottom-6 right-6 z-[2147483000] flex h-[60px] w-[60px] items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#141417] p-0 text-white shadow-[0_18px_44px_-18px_rgba(0,0,0,0.7)] transition duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#19191e] hover:shadow-[0_24px_52px_-20px_rgba(0,0,0,0.78)] active:translate-y-0 active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none max-[420px]:bottom-4 max-[420px]:right-4"
      >
        <RobotMark size={40} ink="#FFFFFF" cutout="#141417" />
      </button>
    </>
  );
}
