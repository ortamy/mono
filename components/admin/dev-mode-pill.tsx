'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Maximize2 } from 'lucide-react';

import type { DevConnection, DevLogEntry, DevStatusSnapshot } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { DEV_MODE_FLASH_MS, pillTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — «Dynamic Island»: тёмная капсула поверх контента.
 *
 * Почему отдельная поверхность, а не ветка листа: лист — модальный Radix Dialog
 * (портал, фокус-трап, блокировка скролла), капсула — обычная кнопка. Обе несут
 * общий `layoutId="dev-mode-island"`, поэтому раскрытие читается как рост одной
 * капсулы в лист: framer проецирует новую поверхность из последнего прямоугольника
 * старой (см. `dev-mode-drawer.tsx`).
 *
 * Вспышка. Новый шаг агента приходит из потока; пока лист свёрнут, капсула на
 * две секунды расширяется и показывает одну строку. Ширину анимирует `layout`
 * (капсула меняет размер сама), поэтому нет ни ручного измерения, ни второго
 * анимационного механизма. Вспышка не берёт фокус, не ловит клавиши и не
 * меняет разметку страницы: капсула `fixed`, а текст — `aria-hidden`; для
 * скринридера рядом живёт `role="status"` (polite), который не перебивает ввод.
 * `prefers-reduced-motion` выключает вспышку целиком — остаётся счётчик шага.
 */

const DOT_TONE: Record<DevConnection, string> = {
  idle: 'bg-agentos-island-muted',
  connecting: 'bg-agentos-warn',
  live: 'bg-agentos-up',
  polling: 'bg-agentos-warn',
  offline: 'bg-agentos-down',
};

/** Одна строка для капсулы: без переносов и без «markdown» из отчёта. */
function snippetLine(text: string, limit = 34): string {
  const line = text.split('\n').map((part) => part.trim()).find((part) => part.length > 0) ?? '';
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
}

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  status: DevStatusSnapshot | null;
  /** Последняя строка потока: по смене id капсула понимает, что шаг завершился. */
  latest: DevLogEntry | null;
  onExpand: () => void;
}

export default function DevModePill({
  visible,
  connection,
  status,
  latest,
  onExpand,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

  const [flash, setFlash] = useState<{ id: string; text: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  // Первую строку, уже лежащую в буфере к моменту монтирования, не показываем:
  // вспышка означает «шаг только что завершился», а не «вот что было раньше».
  const seenRef = useRef<string | null>(null);

  const latestId = latest?.id ?? null;
  const latestText = latest?.text ?? '';

  const totalSteps = status?.totalSteps ?? 0;
  const currentStep = status ? Math.min(status.currentStep, totalSteps) : 0;
  // Пока снимка нет, шаг не рисуем: «0/0» врал бы о прогрессе.
  const stepLabel = status && totalSteps > 0 ? `${currentStep}/${totalSteps}` : null;
  const connectionLabel = copy.header.connection[connection];

  const accessibleName = [
    copy.title,
    status && totalSteps > 0 ? copy.header.step(currentStep, totalSteps) : null,
    connectionLabel,
    copy.expand,
  ]
    .filter(Boolean)
    .join('. ');

  useEffect(() => {
    if (!latestId) return;
    if (seenRef.current === null) {
      seenRef.current = latestId;
      return;
    }
    if (!visible || reduceMotion) return;

    const text = snippetLine(latestText);
    if (!text) return;

    setFlash({ id: latestId, text });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setFlash(null);
    }, DEV_MODE_FLASH_MS);
  }, [latestId, latestText, reduceMotion, visible]);

  // Раскрыли лист — вспышка больше не нужна; закрыли вкладку — гасим таймер.
  useEffect(() => {
    if (visible) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setFlash(null);
  }, [visible]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <>
      {/*
        Живой регион живёт ВНЕ кнопки: `role="status"` внутри button смешивается
        с её доступным именем, а polite-объявление не должно перебивать ввод.
      */}
      <span className="sr-only" role="status" aria-live="polite">
        {flash?.text ?? ''}
      </span>

      <AnimatePresence>
        {visible && (
          <motion.button
            key="dev-mode-island"
            type="button"
            layoutId="dev-mode-island"
            layout
            // `initial={false}`: капсула не должна проигрывать вход при каждом
            // возврате из листа — её геометрию проецирует layoutId.
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
            transition={pillTransition(reduceMotion)}
            onClick={onExpand}
            aria-expanded={false}
            aria-haspopup="dialog"
            aria-label={accessibleName}
            className="fixed bottom-4 right-4 z-40 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-agentos-islandLine bg-agentos-island px-3 text-agentos-islandInk shadow-[0_10px_30px_rgba(10,10,10,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                DOT_TONE[connection],
                connection === 'live' && 'motion-safe:animate-pulse',
              )}
              aria-hidden="true"
            />

            {stepLabel && (
              <span className="font-mono text-[10.5px] tabular-nums text-agentos-islandMuted">{stepLabel}</span>
            )}

            <AnimatePresence initial={false}>
              {flash && (
                <motion.span
                  key={flash.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={pillTransition(reduceMotion)}
                  className="max-w-[240px] truncate text-[11px] leading-none text-agentos-islandInk"
                  aria-hidden="true"
                >
                  {flash.text}
                </motion.span>
              )}
            </AnimatePresence>

            <Maximize2
              size={13}
              strokeWidth={1.8}
              className="text-agentos-islandMuted"
              aria-hidden="true"
            />
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
