'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Maximize2, Sparkles } from 'lucide-react';

import type { DevConnection, DevLogEntry, DevStatusSnapshot } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { DEV_MODE_FLASH_MS, pillTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — «Dynamic Island»: тёмная капсула по центру низа.
 *
 * Почему отдельная поверхность, а не ветка листа: лист — модальный Radix Dialog
 * (портал, фокус-трап, блокировка скролла), капсула — обычная кнопка.
 *
 * `layout` здесь локальный: он анимирует только ширину капсулы при вспышке.
 * Общей layout-проекции с листом нет намеренно — лист перерисовывается каждые
 * ~1.2 с от потока, и проекция заставляла его «дёргаться» и резко расширяться
 * по бокам. Подробности — в комментарии к листу.
 *
 * Центр, а не правый угол: на телефоне это зона большого пальца, а на десктопе —
 * симметрия с листом, который тоже центрируется. Центровка сделана `inset-x-0`
 * + `mx-auto w-fit`, а не `translate-x`, чтобы не спорить с transform'ами
 * framer-motion (layout-проекция пишет свои).
 *
 * Что видно без раскрытия: точка связи, шаг `N/M`, бейдж ожидающих решений и
 * иконка разворота. Плюс две вспышки: строка последнего шага и «критичное
 * предложение» — критичное приоритетнее и на 2 секунды блокирует текстовые.
 *
 * Вспышка не берёт фокус, не ловит клавиши и не двигает разметку: HUD `fixed`,
 * текст `aria-hidden`, для скринридера рядом живёт `role="status"` (polite).
 * `prefers-reduced-motion` выключает вспышки целиком — остаётся счётчик.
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
  /** Поток на паузе: точка гаснет, пульса нет. */
  paused: boolean;
  /** Сколько предложений ждёт решения — бейдж на капсуле. */
  pendingCount: number;
  /** Самое свежее критичное предложение: на него капсула реагирует сильнее. */
  criticalProposalId: string | null;
  onExpand: () => void;
  /** Раскрыть лист и поставить курсор в поле цели (пакет M). */
  onCompose: () => void;
}

export default function DevModePill({
  visible,
  connection,
  status,
  latest,
  paused,
  pendingCount,
  criticalProposalId,
  onExpand,
  onCompose,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

  const [flash, setFlash] = useState<{ id: string; text: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  // Первое значение, уже лежащее в буфере к моменту монтирования, не вспыхивает:
  // вспышка означает «только что случилось», а не «вот что было раньше».
  const logSeenRef = useRef<string | null>(null);
  const criticalSeenRef = useRef<string | null>(null);
  // Пока идёт критичная вспышка, строки лога её не перебивают.
  const criticalUntilRef = useRef(0);

  const latestId = latest?.id ?? null;
  const latestText = latest?.text ?? '';

  const totalSteps = status?.totalSteps ?? 0;
  const currentStep = status ? Math.min(status.currentStep, totalSteps) : 0;
  // Пока снимка нет, шаг не рисуем: «0/0» врал бы о прогрессе.
  const stepLabel = status && totalSteps > 0 ? `${currentStep}/${totalSteps}` : null;
  const connectionLabel = paused ? copy.paused : copy.header.connection[connection];
  const dotTone = paused ? 'bg-agentos-islandMuted' : DOT_TONE[connection];

  const accessibleName = [
    copy.title,
    status && totalSteps > 0 ? copy.header.step(currentStep, totalSteps) : null,
    paused ? copy.paused : null,
    connectionLabel,
    pendingCount > 0 ? copy.pendingCount(pendingCount) : null,
    copy.expand,
  ]
    .filter(Boolean)
    .join('. ');

  const showFlash = useCallback((id: string, text: string) => {
    setFlash({ id, text });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setFlash(null);
    }, DEV_MODE_FLASH_MS);
  }, []);

  // Критичное предложение — самый важный сигнал, поэтому отдельный эффект и
  // приоритет над строками лога.
  useEffect(() => {
    if (!criticalProposalId) return;
    if (criticalSeenRef.current === null) {
      criticalSeenRef.current = criticalProposalId;
      return;
    }
    if (criticalSeenRef.current === criticalProposalId) return;
    criticalSeenRef.current = criticalProposalId;
    if (!visible || reduceMotion) return;

    criticalUntilRef.current = Date.now() + DEV_MODE_FLASH_MS;
    showFlash(`critical-${criticalProposalId}`, copy.criticalAlert);
  }, [copy.criticalAlert, criticalProposalId, reduceMotion, showFlash, visible]);

  useEffect(() => {
    if (!latestId) return;
    if (logSeenRef.current === null) {
      logSeenRef.current = latestId;
      return;
    }
    if (logSeenRef.current === latestId) return;
    logSeenRef.current = latestId;
    if (!visible || reduceMotion) return;
    if (Date.now() < criticalUntilRef.current) return;

    const text = snippetLine(latestText);
    if (text) showFlash(latestId, text);
  }, [latestId, latestText, reduceMotion, showFlash, visible]);

  // Раскрыли лист — вспышки больше не нужны; закрыли вкладку — гасим таймер.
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

      {/*
        Две кнопки в одной визуальной капсуле: вложенные <button> невалидны, а
        один общий тап заставлял бы выбирать между «раскрыть» и «промпт».
        Слева — состояние и раскрытие, справа — быстрый запуск с вводом цели.
      */}
      <AnimatePresence>
        {visible && (
          <motion.div
            key="dev-mode-island"
            // `layout` остаётся только здесь: он анимирует ширину вспышки.
            // Общего layoutId с листом больше нет — проекция на модалке, которая
            // перерисовывается каждые ~1.2 с, давала «прыжки» (см. drawer).
            layout
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
            transition={pillTransition(reduceMotion)}
            // Безопасная зона iPhone: home-indicator иначе перекрывает капсулу.
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
            className="fixed inset-x-0 z-40 mx-auto flex h-9 w-fit items-center rounded-full border border-agentos-islandLine bg-agentos-island text-agentos-islandInk shadow-[0_10px_30px_rgba(10,10,10,0.28)]"
          >
            <button
              type="button"
              onClick={onExpand}
              aria-expanded={false}
              aria-haspopup="dialog"
              aria-label={accessibleName}
              className="flex h-full items-center gap-2 whitespace-nowrap rounded-l-full pl-3 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                dotTone,
                !paused && connection === 'live' && 'motion-safe:animate-pulse',
              )}
              aria-hidden="true"
            />

            {stepLabel && (
              <span className="font-mono text-[10.5px] tabular-nums text-agentos-islandMuted">{stepLabel}</span>
            )}

            {pendingCount > 0 && (
              <span
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-agentos-islandInk px-1 text-[10px] font-semibold leading-none tabular-nums text-agentos-island"
                aria-hidden="true"
              >
                {pendingCount}
              </span>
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
            </button>

            <button
              type="button"
              onClick={onCompose}
              aria-label={copy.run.compose}
              title={copy.run.compose}
              className="flex h-full items-center rounded-r-full border-l border-agentos-islandLine pl-2 pr-3 text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
