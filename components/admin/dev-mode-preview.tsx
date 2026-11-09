'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RotateCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import {
  DEV_MODE_PREVIEW_PATHS,
  devPreviewPath,
  type DevModePreviewPath,
  type DevPreviewFocus,
} from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Живое превью Developer Mode.
 *
 * Сайт открыт в same-origin iframe: CSP это разрешает (`frame-src 'self'`,
 * `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), а один origin даёт
 * главное — доступ к `contentWindow.document`. Поэтому подсветка и «призрачный»
 * текст правки рисуются прямо в документе превью, без `postMessage` и без
 * слушателя на публичных страницах: внутреннему инструменту не нужен код,
 * который исполняется у посетителей сайта.
 *
 * Что здесь НЕ происходит: файл не переписывается, `content/` и `data/` не
 * меняются, git не трогается. Правка живёт до перезагрузки iframe — это
 * обещание листа, а не побочный эффект.
 *
 * Позиции и цвета оверлея — только токены (`var(--agentos-*)`). В документе
 * сайта они объявлены глобально (`components/ui/tokens.css` в корневом layout),
 * поэтому подсветка совпадает с темой, но не хардкодит палитру.
 */

interface DevModePreviewProps {
  focus: DevPreviewFocus | null;
  /** Язык уже известен: Intl-форматирование здесь не нужно, но подписи — из словаря. */
  className?: string;
}

export default function DevModePreview({ focus, className }: DevModePreviewProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode.preview;
  const reduceMotion = useReducedMotion();

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [path, setPath] = useState<DevModePreviewPath>('/');
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [missing, setMissing] = useState(false);

  // Мобильный lite-режим: iframe грузится только по тапу. `isDesktop` считается
  // после монтирования, чтобы первый клиентский рендер совпал с серверным —
  // иначе hydration mismatch, а телефон тянул бы второй рендер сайта сразу.
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const showFrame = isDesktop || mobileOpen;

  // Выбранное предложение переключает превью на свою страницу. Ключ — id, а не
  // объект: повторный выбор того же предложения не должен сбрасывать iframe.
  const focusId = focus?.id;
  const focusPath = focus?.path;

  useEffect(() => {
    if (!focusId) return;
    setPath(devPreviewPath(focusPath));
  }, [focusId, focusPath]);

  useEffect(() => {
    if (!loaded || !focus) {
      setMissing(false);
      return;
    }

    const frame = iframeRef.current;
    if (!frame) return;

    let cleanup: (() => void) | undefined;

    try {
      const doc = frame.contentDocument;
      if (!doc) {
        setMissing(true);
        return;
      }

      // `querySelector<HTMLElement>`: стили есть только у Element-типа, а
      // оверлею нужны именно inline-стили (внешний CSS в чужой документ не
      // добавить, и он бы конфликтовал с темой сайта).
      const element = doc.querySelector<HTMLElement>(focus.selector);
      if (!element) {
        setMissing(true);
        return;
      }

      setMissing(false);
      element.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: reduceMotion ? 'auto' : 'smooth',
      });

      const previousOutline = element.style.outline;
      const previousOffset = element.style.outlineOffset;
      element.style.outline = '2px solid var(--agentos-ink)';
      element.style.outlineOffset = '4px';

      // «Призрачный» текст правки: textContent, а не innerHTML — строка пришла
      // с сервера и HTML-разметкой не является.
      const ghost = doc.createElement('div');
      ghost.setAttribute('data-dev-mode-overlay', 'true');
      ghost.textContent = focus.after;
      ghost.style.position = 'fixed';
      ghost.style.left = '12px';
      ghost.style.right = '12px';
      ghost.style.bottom = '12px';
      ghost.style.zIndex = '2147483647';
      ghost.style.pointerEvents = 'none';
      ghost.style.background = 'var(--agentos-card)';
      ghost.style.color = 'var(--agentos-ink)';
      ghost.style.border = '1px solid var(--agentos-line)';
      ghost.style.borderRadius = '8px';
      ghost.style.padding = '8px 10px';
      ghost.style.font = '500 12px/1.4 Inter, Arial, sans-serif';
      doc.body.appendChild(ghost);

      cleanup = () => {
        element.style.outline = previousOutline;
        element.style.outlineOffset = previousOffset;
        ghost.remove();
      };
    } catch {
      // Документ чужого origin или ещё не готов — это не баг превью.
      setMissing(true);
    }

    return cleanup;
  }, [focus, loaded, reduceMotion, reloadKey]);

  function handlePathChange(next: string) {
    setPath(devPreviewPath(next));
    setLoaded(false);
  }

  function handleReload() {
    setLoaded(false);
    setReloadKey((value) => value + 1);
  }

  return (
    <section className={cn('flex min-h-0 flex-col gap-2', className)}>
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold tracking-[-0.2px] text-agentos-ink">{copy.heading}</h3>
          <p className="text-[11px] leading-[1.4] text-agentos-subtle">{copy.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <label className="sr-only" htmlFor="dev-mode-preview-path">
            {copy.pathLabel}
          </label>
          <select
            id="dev-mode-preview-path"
            value={path}
            onChange={(event) => handlePathChange(event.target.value)}
            className="h-7 rounded-control border border-agentos-line bg-agentos-bg px-1.5 text-[11px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink"
          >
            {DEV_MODE_PREVIEW_PATHS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <RotateCw size={12} strokeWidth={1.8} aria-hidden="true" />
            {copy.reload}
          </button>
          {/*
            На телефоне iframe не грузится, пока его не попросили: второй рендер
            сайта — самый дорогой элемент листа. На десктопе тумблер скрыт и
            превью открыто сразу.
          */}
          <button
            type="button"
            onClick={() => setMobileOpen((value) => !value)}
            aria-expanded={mobileOpen}
            className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 lg:hidden"
          >
            {mobileOpen ? copy.hide : copy.show}
          </button>
        </div>
      </header>

      <div
        className={cn(
          'relative min-h-[200px] flex-1 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg',
          !showFrame && 'hidden',
        )}
      >
        {!loaded && showFrame && (
          <p
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-[12px] text-agentos-muted"
          >
            <ThinkingOrb state="working" size={20} label="Загрузка" />
            {copy.loading}
          </p>
        )}
        {showFrame && (
          <iframe
            key={reloadKey}
            ref={iframeRef}
            src={path}
            title={copy.heading}
            onLoad={() => setLoaded(true)}
            className="h-full w-full bg-agentos-bg"
          />
        )}
      </div>

      {missing && (
        <p role="status" className="text-[11px] leading-[1.4] text-agentos-muted">
          {copy.missing}
        </p>
      )}
      <p className="text-[10.5px] leading-[1.4] text-agentos-faint">{copy.demoNote}</p>
    </section>
  );
}
