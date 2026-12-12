'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

import { networkLodFor, type NetworkLod } from './layout';

/**
 * Лёгкий pan/zoom для статического графа.
 *
 * Почему не библиотека. Узлы не перетаскиваются, не соединяются и не
 * измеряются: нужен только viewport. `transform` на контенте даёт это без
 * второго граф-движка, а клик-по-узлу остаётся обычным `<button>`.
 *
 * Производительность: панорамирование пишет `transform` напрямую в `ref` и не
 * ререндерит 54 карточки. `setState` вызывается только когда меняется
 * округлённый `%` или порог LOD — и не чаще одного раза на кадр.
 */

export interface PanZoomBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PanZoomOptions {
  contentWidth: number;
  contentHeight: number;
  /** Граф в скрытой вкладке имеет нулевой viewport: fit запускается по `active`. */
  active: boolean;
  minScale?: number;
  maxScale?: number;
  padding?: number;
}

export interface PanZoomApi {
  viewportRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  percent: number;
  lod: NetworkLod;
  isPanning: boolean;
  fit: () => void;
  fitTo: (bounds: PanZoomBounds, maxZoom?: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => void;
}

interface ViewState {
  x: number;
  y: number;
  scale: number;
}

interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

const CLICK_THRESHOLD_PX = 6;
const SUPPRESS_CLICK_MS = 100;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function usePanZoom({
  contentWidth,
  contentHeight,
  active,
  minScale = 0.3,
  maxScale = 2,
  padding = 32,
}: PanZoomOptions): PanZoomApi {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<ViewState>({ x: 0, y: 0, scale: 1 });
  const panRef = useRef<PanState | null>(null);
  const suppressClickUntilRef = useRef(0);
  const interactedRef = useRef(false);
  const syncFrameRef = useRef<number | null>(null);
  const percentRef = useRef(100);
  const lodRef = useRef<NetworkLod>('full');

  const [percent, setPercent] = useState(100);
  const [lod, setLod] = useState<NetworkLod>('full');
  const [isPanning, setIsPanning] = useState(false);

  const applyTransform = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    const { x, y, scale } = viewRef.current;
    content.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  }, []);

  /** Обновить `%` и LOD не чаще одного раза на кадр. */
  const scheduleSync = useCallback(() => {
    if (syncFrameRef.current !== null) return;
    syncFrameRef.current = window.requestAnimationFrame(() => {
      syncFrameRef.current = null;

      const nextPercent = Math.round(viewRef.current.scale * 100);
      if (nextPercent !== percentRef.current) {
        percentRef.current = nextPercent;
        setPercent(nextPercent);
      }

      const nextLod = networkLodFor(viewRef.current.scale);
      if (nextLod !== lodRef.current) {
        lodRef.current = nextLod;
        setLod(nextLod);
      }
    });
  }, []);

  const zoomAtPointer = useCallback(
    (clientX: number, clientY: number, rect: DOMRect, nextScale: number) => {
      const current = viewRef.current;
      const next = clamp(nextScale, minScale, maxScale);
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const worldX = (px - current.x) / current.scale;
      const worldY = (py - current.y) / current.scale;

      viewRef.current = {
        x: px - worldX * next,
        y: py - worldY * next,
        scale: next,
      };
      applyTransform();
      scheduleSync();
    },
    [applyTransform, maxScale, minScale, scheduleSync],
  );

  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (width === 0 || height === 0 || contentWidth <= 0 || contentHeight <= 0) return;

    const next = clamp(
      Math.min(
        (width - padding * 2) / contentWidth,
        (height - padding * 2) / contentHeight,
      ),
      minScale,
      Math.min(maxScale, 1),
    );

    viewRef.current = {
      x: (width - contentWidth * next) / 2,
      y: (height - contentHeight * next) / 2,
      scale: next,
    };
    interactedRef.current = false;
    applyTransform();
    scheduleSync();
  }, [applyTransform, contentHeight, contentWidth, maxScale, minScale, padding, scheduleSync]);

  const fitTo = useCallback(
    (bounds: PanZoomBounds, maxZoom = 1.4) => {
      const viewport = viewportRef.current;
      if (!viewport || bounds.width <= 0 || bounds.height <= 0) return;
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      if (width === 0 || height === 0) return;

      const next = clamp(
        Math.min(
          (width - padding * 2) / bounds.width,
          (height - padding * 2) / bounds.height,
        ),
        minScale,
        Math.min(maxScale, maxZoom),
      );

      viewRef.current = {
        x: width / 2 - (bounds.x + bounds.width / 2) * next,
        y: height / 2 - (bounds.y + bounds.height / 2) * next,
        scale: next,
      };
      interactedRef.current = true;
      applyTransform();
      scheduleSync();
    },
    [applyTransform, maxScale, minScale, padding, scheduleSync],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      interactedRef.current = true;
      zoomAtPointer(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        rect,
        viewRef.current.scale * factor,
      );
    },
    [zoomAtPointer],
  );

  const zoomIn = useCallback(() => zoomBy(1.2), [zoomBy]);
  const zoomOut = useCallback(() => zoomBy(1 / 1.2), [zoomBy]);

  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  }, [fit]);

  // Fit после появления вкладки: в `hidden` viewport имеет нулевые размеры,
  // поэтому одного `fit()` на монтировании недостаточно.
  useEffect(() => {
    if (!active) return;
    const frame = window.requestAnimationFrame(() => fitRef.current());
    return () => window.cancelAnimationFrame(frame);
  }, [active]);

  // Смена размера (окно, сайдбар): fit только пока пользователь не двигал граф.
  useEffect(() => {
    if (!active) return;
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      if (!interactedRef.current) fitRef.current();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [active]);

  // Нативный wheel: только внутри viewport и только `passive: false`, иначе
  // браузер прокрутит страницу вместо зума.
  useEffect(() => {
    if (!active) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      interactedRef.current = true;
      const rect = viewport.getBoundingClientRect();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const factor = Math.exp(-delta * 0.0015);
      zoomAtPointer(event.clientX, event.clientY, rect, viewRef.current.scale * factor);
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [active, zoomAtPointer]);

  useEffect(() => {
    applyTransform();
  }, [applyTransform]);

  useEffect(() => {
    return () => {
      if (syncFrameRef.current !== null) window.cancelAnimationFrame(syncFrameRef.current);
    };
  }, []);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      moved: false,
    };
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;

      const dx = event.clientX - pan.startX;
      const dy = event.clientY - pan.startY;
      if (!pan.moved) {
        if (Math.hypot(dx, dy) < CLICK_THRESHOLD_PX) return;
        pan.moved = true;
        interactedRef.current = true;
        setIsPanning(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }

      viewRef.current = {
        ...viewRef.current,
        x: pan.originX + dx,
        y: pan.originY + dy,
      };
      applyTransform();
    },
    [applyTransform],
  );

  const finishPan = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;

    if (pan.moved) {
      suppressClickUntilRef.current = performance.now() + SUPPRESS_CLICK_MS;
      setIsPanning(false);
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
    panRef.current = null;
  }, []);

  const onPointerUp = finishPan;
  const onPointerCancel = finishPan;

  const onClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (performance.now() >= suppressClickUntilRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return {
    viewportRef,
    contentRef,
    percent,
    lod,
    isPanning,
    fit,
    fitTo,
    zoomIn,
    zoomOut,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onClickCapture,
  };
}
