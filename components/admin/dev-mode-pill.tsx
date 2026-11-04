'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bot, DollarSign, Maximize2, Pause, Play } from 'lucide-react';

import type { DevConnection } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { pillTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — компактный HUD-островок с главными метриками.
 *
 * Принцип: **никакого меняющегося текста**. Основателю важно за один взгляд
 * понять три вещи — сколько агентов работает, сколько денег в MRR и ждёт ли
 * чего-то человек. Поэтому в островке только иконки и числа, а «живость» дают
 * короткие анимации: точка пульсирует в эфире, изменившееся число мягко
 * поднимается на 4 px, счётчик ожидающих «подпрыгивает» при новом предложении.
 *
 * Всё статично по ширине (кроме появления счётчика), поэтому островок не
 * «дышит» и не прыгает при каждом событии потока: строки лога и вспышки
 * остались в листе, где для них есть место.
 *
 * Почему две кнопки в одной оболочке: вложенные `<button>` невалидны. Левая
 * часть — раскрыть лист, правая — пауза/продолжить поток.
 *
 * `layout` остаётся только здесь: он анимирует появление счётчика. Общей
 * layout-проекции с листом нет — модалка перерисовывается каждые ~1.2 с, и
 * проекция заставляла её дёргаться (см. комментарий в `dev-mode-drawer.tsx`).
 */

const DOT_TONE: Record<DevConnection, string> = {
  idle: 'bg-agentos-island-muted',
  connecting: 'bg-agentos-warn',
  live: 'bg-agentos-up',
  polling: 'bg-agentos-warn',
  offline: 'bg-agentos-down',
};

/** Компактная сумма: без копеек, с разделителями. */
function formatMoney(value: number): string {
  return `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`;
}

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  /** Сколько агентов сейчас в работе (из снимка статуса). */
  agentsRunning: number;
  /** MRR в USD; `null` — метрики ещё не пришли или недоступны. */
  mrr: number | null;
  /** Сколько предложений ждёт решения — счётчик на островке. */
  pendingCount: number;
  /** Поток на паузе: точка гаснет, пульса нет, кнопка показывает Play. */
  paused: boolean;
  onExpand: () => void;
  onTogglePause: () => void;
}

export default function DevModePill({
  visible,
  connection,
  agentsRunning,
  mrr,
  pendingCount,
  paused,
  onExpand,
  onTogglePause,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

  const dotTone = paused ? 'bg-agentos-islandMuted' : DOT_TONE[connection];
  const connectionLabel = paused ? copy.paused : copy.header.connection[connection];

  const accessibleName = [
    copy.title,
    copy.header.agents(agentsRunning),
    mrr === null ? null : copy.island.mrr(formatMoney(mrr)),
    pendingCount > 0 ? copy.pendingCount(pendingCount) : null,
    connectionLabel,
    copy.expand,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="dev-mode-island"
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

            {/* Агенты в работе: иконка + число, без подписи. */}
            <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-agentos-islandInk">
              <Bot size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={agentsRunning}
                  initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                  transition={pillTransition(reduceMotion)}
                >
                  {agentsRunning}
                </motion.span>
              </AnimatePresence>
            </span>

            {/* MRR: главная цифра для основателя. */}
            {mrr !== null && (
              <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-agentos-islandInk">
                <DollarSign size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={mrr}
                    initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                    transition={pillTransition(reduceMotion)}
                  >
                    {formatMoney(mrr).slice(1)}
                  </motion.span>
                </AnimatePresence>
              </span>
            )}

            {pendingCount > 0 && (
              <motion.span
                key={pendingCount}
                initial={{ scale: reduceMotion ? 1 : 1.15 }}
                animate={{ scale: 1 }}
                transition={pillTransition(reduceMotion)}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-agentos-islandInk px-1 text-[10px] font-semibold leading-none tabular-nums text-agentos-island"
                aria-hidden="true"
              >
                {pendingCount}
              </motion.span>
            )}

            <Maximize2 size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? copy.resume : copy.pause}
            title={paused ? copy.resume : copy.pause}
            className="flex h-full items-center rounded-r-full border-l border-agentos-islandLine pl-2 pr-3 text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {paused ? (
              <Play size={13} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Pause size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
