'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bot, Database, DollarSign, Maximize2, Moon, Pause, Play, Sparkles, Sun } from 'lucide-react';

import type { DevConnection, DevSystemStatus } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/components/i18n/language-provider';
import { useTheme } from '@/components/theme-toggle';
import { pillTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Свёрнутый Developer Mode — компактный HUD-островок.
 *
 * Без меняющегося текста: слева состояние (точка связи, агенты в работе, MRR,
 * счётчик решений), справа — быстрые действия: запуск промпта (Sparkles),
 * тема, язык, пауза потока и раскрытие. Всё иконками и числами, «живость» —
 * только микроанимации (пульс точки, подъём изменившегося числа, подскок
 * счётчика). Ширина статична, поэтому островок не дёргается на событиях потока.
 *
 * Тема и язык берутся из тех же хуков, что шапка сайта и админки
 * (`useTheme` → `data-theme`, `useLanguage` → LanguageProvider), поэтому
 * переключение здесь меняет и шторку, и весь интерфейс, и запоминается.
 *
 * Почему несколько кнопок в одной оболочке: вложенные `<button>` невалидны.
 * Левая часть — раскрыть, дальше — отдельные иконочные кнопки с `aria-label`.
 *
 * `layout` остаётся только здесь (анимация появления счётчика). Общей
 * layout-проекции с листом нет: лист перерисовывается каждые ~1.2 с, и проекция
 * заставляла его дёргаться.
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

const ICON_BUTTON =
  'flex h-full items-center px-1.5 text-agentos-islandMuted transition-colors hover:text-agentos-islandInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-islandInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  /** Сколько агентов сейчас в работе (из снимка статуса). */
  agentsRunning: number;
  /** MRR, платные клиенты, пульс и режим хранилища; `null` — метрик ещё нет. */
  system: DevSystemStatus | null;
  /** Сколько миграций не применено; `null` — проверка недоступна. */
  migrationsPending: number | null;
  /** Сколько предложений ждёт решения — счётчик на островке. */
  pendingCount: number;
  /** Поток на паузе: точка гаснет, пульса нет, кнопка показывает Play. */
  paused: boolean;
  onExpand: () => void;
  onTogglePause: () => void;
  /** Открыть лист и поставить курсор в поле цели (Meta-Orchestrator). */
  onCompose: () => void;
}

export default function DevModePill({
  visible,
  connection,
  agentsRunning,
  system,
  migrationsPending,
  pendingCount,
  paused,
  onExpand,
  onTogglePause,
  onCompose,
}: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();
  const [theme, setTheme] = useTheme();
  const { lang, setLang } = useLanguage();

  const dotTone = paused ? 'bg-agentos-islandMuted' : DOT_TONE[connection];
  const connectionLabel = paused ? copy.paused : copy.header.connection[connection];
  const nextThemeLabel = theme === 'dark' ? copy.themeLight : copy.themeDark;

  /**
   * Состояние базы данных одним взглядом:
   *   synced   — Supabase, миграции применены (зелёная точка);
   *   outdated — схема отстаёт от кода (красная: это ломает админские данные);
   *   file     — файловый fallback (янтарная: данные не в базе);
   *   unknown  — метрики или проверка недоступны.
   */
  const dbState: 'synced' | 'outdated' | 'file' | 'unknown' =
    system === null || migrationsPending === null
      ? 'unknown'
      : migrationsPending > 0
        ? 'outdated'
        : system.storageMode === 'file'
          ? 'file'
          : 'synced';
  const dbLabel =
    dbState === 'synced'
      ? copy.status.synced
      : dbState === 'outdated'
        ? copy.status.outdated
        : dbState === 'file'
          ? copy.status.unsynced
          : copy.status.unknown;
  const dbDotTone =
    dbState === 'synced'
      ? 'bg-agentos-up'
      : dbState === 'outdated'
        ? 'bg-agentos-down'
        : 'bg-agentos-warn';

  const accessibleName = [
    copy.title,
    copy.header.agents(agentsRunning),
    system === null ? null : copy.island.mrr(formatMoney(system.mrr)),
    `${copy.status.db}: ${dbLabel}`,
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
            {system !== null && (
              <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-agentos-islandInk">
                <DollarSign size={13} strokeWidth={1.8} className="text-agentos-islandMuted" aria-hidden="true" />
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={system.mrr}
                    initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                    transition={pillTransition(reduceMotion)}
                  >
                    {formatMoney(system.mrr).slice(1)}
                  </motion.span>
                </AnimatePresence>
              </span>
            )}

            {/* База данных: иконка + точка синхронизации (зелёная/красная). */}
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <Database size={13} strokeWidth={1.8} className="text-agentos-islandMuted" />
              <span className={cn('h-1.5 w-1.5 rounded-full', dbDotTone)} />
            </span>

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
            onClick={onCompose}
            aria-label={copy.run.compose}
            title={copy.run.compose}
            className={cn(ICON_BUTTON, 'border-l border-agentos-islandLine')}
          >
            <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setTheme()}
            aria-label={nextThemeLabel}
            title={nextThemeLabel}
            className={ICON_BUTTON}
          >
            {theme === 'dark' ? (
              <Sun size={13} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Moon size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}
            aria-label={copy.languageToggle}
            title={copy.languageToggle}
            className={cn(ICON_BUTTON, 'text-[10px] font-semibold uppercase')}
          >
            {lang}
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? copy.resume : copy.pause}
            title={paused ? copy.resume : copy.pause}
            className={ICON_BUTTON}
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
