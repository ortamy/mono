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
import { usePathname } from 'next/navigation';

import RobotMark from '@/components/brand/robot-mark';
import { publicPath } from '@/lib/site';
import { isAgenticRoute } from '@/lib/widget-route';

/** Что виджет публикует в window (см. public/widget.js, window.MonoWidget). */
type MonoWidgetWindow = Window & {
  MonoWidget?: { open?: () => void };
  __monoWidgetLoaded?: boolean;
  __monoWidgetVersion?: number;
  __monoWidgetOpenPending?: boolean;
  /**
   * Ключ, с которым смонтирован текущий экземпляр widget.js. Скрипт такого
   * поля не знает — его ставит загрузчик, чтобы отличить «тот же контекст» от
   * мягкой навигации на страницу другого клиента.
   */
  __monoWidgetApiKey?: string;
  /** Язык маршрута у текущего экземпляра: у /ka и / ключ общий, а язык — нет. */
  __monoWidgetLang?: string;
  /** Показывать ли тизер: на /ai-search он выключен, чтобы не закрывать CTA. */
  __monoWidgetTeaser?: boolean;
  /**
   * DOM-хост, который сейчас владеет тизером. Нужен, чтобы после снятия
   * виджета старый экземпляр не блокировал показ новому.
   */
  __monoWidgetTeaserHost?: HTMLElement | null;
  /**
   * Контроллер регистрации WebMCP-инструментов (public/widget.js). Скрипт живёт
   * в своём замыкании и не отдаёт метод снятия, поэтому контроллер публикуется
   * на window — иначе при смене клиента/языка инструменты клиники остались бы
   * зарегистрированными на чужой странице.
   */
  __monoWidgetWebmcp?: AbortController;
};

/**
 * Версия клиентского скрипта: бампается, когда меняется UI-протокол.
 *
 * 3 — WebMCP-инструменты на сайте клиента (public/widget.js): дескриптор
 * приходит в /api/widget/config, регистрация живёт в том же скрипте. Без бампа
 * посетители с закэшированным `?v=2` не получили бы новый код и не увидели
 * инструменты — при этом старый скрипт продолжил бы работать.
 */
const WIDGET_SCRIPT_VERSION = 3;

/** Подпись серверной кнопки на языке маршрута: её читает скринридер. */
const LAUNCHER_LABELS = {
  ru: 'Открыть чат',
  ka: 'ჩატის გახსნა',
  en: 'Open chat',
} as const;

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
  /** Путь до скрипта; по умолчанию /widget.js?v=3 с учётом basePath деплоя. */
  src?: string;
  /**
   * Язык маршрута. Уходит в data-lang скрипта: на своих страницах widget.js
   * считает его авторитетным и игнорирует застрявший в localStorage выбор
   * (ru с прошлого визита не должен перебивать /en и /ka). Он же — подпись
   * серверной кнопки, иначе на /en и /ka скринридер читал бы русское
   * «Открыть чат». Смена языка перезагружает скрипт: у /ka и / ключ один.
   */
  lang?: 'ru' | 'ka' | 'en';
  /**
   * Показывать ли проактивный тизер. На /ai-search он выключен: на 390 px
   * подсказка перекрывает CTA аудита. Атрибут читает public/widget.js;
   * смена флага перезагружает скрипт, потому что тизер создаётся при монтировании.
   */
  teaser?: boolean;
};

/**
 * Снимает текущий экземпляр виджета вместе с его разметкой и флагами.
 *
 * public/widget.js одноразовый: он ставит `window.__monoWidgetLoaded` и живёт
 * в замыкании, метода unmount у него нет. Поэтому смену контекста делаем так:
 * убираем хост из Shadow DOM и тег скрипта, сбрасываем флаги — следующий тег
 * выполнит скрипт заново и создаст отдельное замыкание уже с новым ключом.
 * Старые таймеры смотрят в отвязанный DOM и ничего не показывают.
 *
 * Нужно это в двух случаях: мягкая навигация между контекстами (главная →
 * /demo/*, RU → EN, RU → KA — у /ka и / ключ один, поэтому смена языка сама
 * по себе должна перезагружать скрипт) и уход на /admin или /dashboard, где
 * виджета быть не должно.
 */
function teardownWidget(win: MonoWidgetWindow): void {
  document.querySelectorAll('[data-mono-widget]').forEach((node) => node.remove());
  document.querySelectorAll('script[data-mono-widget-loader]').forEach((node) => node.remove());
  delete win.__monoWidgetLoaded;
  delete win.__monoWidgetVersion;
  delete win.__monoWidgetApiKey;
  delete win.__monoWidgetLang;
  delete win.__monoWidgetTeaser;
  delete win.__monoWidgetTeaserHost;
  delete win.MonoWidget;
  // WebMCP: инструменты зарегистрированы от имени клиники. При смене контекста
  // их надо снять — иначе агент увидит «записаться в Dental House» на странице
  // другого клиента. Скрипт доступа к замыканию не даёт, контроллер — на window.
  win.__monoWidgetWebmcp?.abort();
  delete win.__monoWidgetWebmcp;
  // Намерение «открыть чат» относится к снятому виджету: чужой контекст не
  // должен открываться сам на новой странице.
  win.__monoWidgetOpenPending = false;
}

export default function WidgetLauncher({ apiKey, src, lang = 'ru', teaser = true }: Props) {
  const pathname = usePathname();
  const excluded = isAgenticRoute(pathname);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const scriptSrc = withWidgetVersion(src || publicPath('/widget.js'));

  // Скрипт виджета: ставим после гидратации. Голый <script> в разметке страницы
  // при клиентской навигации не выполняется, а useEffect — выполняется всегда.
  //
  // Эффект следит и за сменой контекста: если на странице уже загружен виджет
  // другого ключа или языка, прошлый экземпляр снимается и грузится новый. Так
  // URL остаётся единственным источником правды и при мягкой навигации.
  useEffect(() => {
    if (excluded) return;
    const win = window as MonoWidgetWindow;
    const loader = document.querySelector<HTMLScriptElement>('script[data-mono-widget-loader]');

    // Тот же контекст уже загружен или грузится: Strict Mode, повторный рендер,
    // возврат на ту же страницу. Второй скрипт не нужен. Сравниваем язык и
    // флаг тизера: /ka и / делят ключ, а /ai-search отличается только тизером.
    if (
      win.__monoWidgetApiKey === apiKey &&
      win.__monoWidgetLang === lang &&
      win.__monoWidgetTeaser === teaser
    ) {
      return;
    }
    if (
      loader?.getAttribute('data-api-key') === apiKey &&
      loader.getAttribute('data-lang') === lang &&
      loader.getAttribute('data-teaser') === (teaser ? 'on' : 'off')
    ) {
      return;
    }

    // На странице живёт (или грузится) виджет другого клиента, языка или
    // режима тизера — снимаем его.
    if (win.__monoWidgetLoaded || loader) teardownWidget(win);

    const script = document.createElement('script');
    script.src = scriptSrc;
    script.async = true;
    script.setAttribute('data-api-key', apiKey);
    script.setAttribute('data-lang', lang);
    script.setAttribute('data-teaser', teaser ? 'on' : 'off');
    script.setAttribute('data-mono-widget-loader', '');
    script.setAttribute('data-widget-version', String(WIDGET_SCRIPT_VERSION));
    // Ключ, язык и тизер запоминаем до загрузки: повторный проход эффекта не
    // поставит второй тег.
    win.__monoWidgetApiKey = apiKey;
    win.__monoWidgetLang = lang;
    win.__monoWidgetTeaser = teaser;
    document.body.appendChild(script);

    return () => {
      // Ушли на /admin, /dashboard или на страницу другого клиента/языка: этот
      // экземпляр больше не актуален. Проверка ключа и языка защищает от
      // снятия чужого виджета, если React успел смонтировать следующий раньше
      // очистки.
      if (win.__monoWidgetApiKey !== apiKey || win.__monoWidgetLang !== lang) return;
      teardownWidget(win);
    };
  }, [apiKey, lang, scriptSrc, excluded, teaser]);

  // Как только виджет смонтировался — убираем серверную кнопку, чтобы в углу
  // остался один лаунчер. MutationObserver, а не событие: виджет может
  // смонтироваться раньше гидратации (скрипт из кэша) или позже.
  useEffect(() => {
    if (excluded) return;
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
  }, [excluded]);

  const openChat = useCallback(() => {
    const win = window as MonoWidgetWindow;
    if (win.MonoWidget && typeof win.MonoWidget.open === 'function') {
      win.MonoWidget.open();
      return;
    }
    // Скрипт ещё грузится — виджет откроется сам, как только смонтируется.
    win.__monoWidgetOpenPending = true;
  }, []);

  // Campaign pages have their own conversion path; the floating concierge
  // competes with the audit CTA and opens a different product.
  if (excluded) return null;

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
        aria-label={LAUNCHER_LABELS[lang]}
        onClick={openChat}
        className="fixed bottom-6 right-6 z-[2147483000] flex h-[60px] w-[60px] items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#141417] p-0 text-white shadow-[0_18px_44px_-18px_rgba(0,0,0,0.7)] transition duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#19191e] hover:shadow-[0_24px_52px_-20px_rgba(0,0,0,0.78)] active:translate-y-0 active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none max-[420px]:bottom-4 max-[420px]:right-4"
      >
        <RobotMark size={40} ink="#FFFFFF" cutout="#141417" />
      </button>
    </>
  );
}
