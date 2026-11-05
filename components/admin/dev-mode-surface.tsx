'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { overlayTransition, sheetTransition } from './dev-mode-motion';
import { useAdminI18n } from './i18n';

/**
 * Оболочка модалок Developer Mode.
 *
 * Одна на все четыре поверхности (`stream`, `hitl`, `run`, `preview`): Radix
 * Dialog даёт фокус-трап, закрытие по Esc и возврат фокуса, а мы добавляем
 * только вид — на мобиле нижний лист до 92vh, от `sm` — центрированная карточка.
 * Анимация — только прозрачность: трансформы заняты CSS-центровкой, и любая
 * layout-проекция здесь снова дала бы «прыжки» на живых данных.
 *
 * Закрытие: Esc, оверлей и кнопка `X` — все три ведут в один `onClose`, поэтому
 * стейт-машина в провайдере остаётся единственным источником истины.
 */

export type DevModeSurfaceSize = 'sm' | 'md' | 'wide';

/**
 * Тон поверхности.
 *
 * `default` — обычная карточка админки. `glass` — стеклянная поверхность
 * витрины Marketplace (docs/ui/GLASS.md): blur, внутренний блик и 1 px кромка
 * из токенов `--mono-glass-*`. Одна оболочка на оба мира, чтобы фокус-трап,
 * Esc и bottom-sheet на мобиле не расходились в двух реализациях.
 */
export type DevModeSurfaceTone = 'default' | 'glass';

export interface DevModeSurfaceProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  size?: DevModeSurfaceSize;
  /** Дополнительные действия в шапке (пауза, «к решениям» и т. п.). */
  actions?: ReactNode;
  /** Визуальный слой: обычная карточка или стекло витрины. */
  tone?: DevModeSurfaceTone;
  /**
   * Подпись кнопки закрытия. По умолчанию — из словаря админки; витрина
   * передаёт свою локализованную подпись, иначе на /en/marketplace крестик
   * объявлялся бы по-русски.
   */
  closeLabel?: string;
  children: ReactNode;
}

const SIZE: Record<DevModeSurfaceSize, string> = {
  sm: 'sm:w-[520px]',
  md: 'sm:w-[640px]',
  wide: 'sm:w-[960px]',
};

export default function DevModeSurface({
  open,
  onClose,
  title,
  description,
  size = 'sm',
  tone = 'default',
  closeLabel,
  actions,
  children,
}: DevModeSurfaceProps) {
  const { t } = useAdminI18n();
  const reduceMotion = useReducedMotion();
  const label = closeLabel ?? t.devMode.close;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={overlayTransition(reduceMotion)}
                className="fixed inset-0 z-[70] bg-agentos-scrim"
              />
            </Dialog.Overlay>

            <Dialog.Content asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
                transition={sheetTransition(reduceMotion)}
                style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.5rem)' }}
                className={cn(
                  'fixed inset-x-0 bottom-0 z-[71] flex max-h-[92vh] flex-col overflow-hidden rounded-t-[20px] text-agentos-ink shadow-[0_24px_80px_rgba(10,10,10,0.28)] outline-none',
                  'sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:max-h-[80vh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-agentos',
                  // Стекло — отдельная подложка, а не класс на самом контейнере:
                  // `.glass-panel` задаёт `position: relative` и перебивал `fixed`,
                  // из-за чего модалка уезжала в конец документа. Подложка
                  // растянута по контейнеру и обрезается его `overflow-hidden`,
                  // поэтому кромка и блик остаются на месте.
                  tone === 'glass'
                    ? 'bg-transparent'
                    : 'border-t border-agentos-line bg-agentos-card sm:border',
                  SIZE[size],
                )}
              >
                {tone === 'glass' ? (
                  <>
                    {/* Плотная подложка под стеклом: модалка лежит поверх
                        текста страницы, и чистого blur(24px) не хватало —
                        абзацы просвечивали сквозь тарифы. Стекло остаётся
                        сверху, поэтому блик и кромка не теряются. */}
                    {/* Цвет токена задан через var(), а opacity-модификатор
                        Tailwind к таким значениям не применяется — слой
                        оставался прозрачным. Поэтому плотность задаётся
                        opacity на самом слое. */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 -z-20"
                      style={{ backgroundColor: 'var(--agentos-card)', opacity: 0.92 }}
                    />
                    <span
                      aria-hidden="true"
                      className="glass-panel pointer-events-none absolute inset-0 -z-10"
                    />
                  </>
                ) : null}

                <div aria-hidden="true" className="flex h-4 shrink-0 items-center justify-center sm:hidden">
                  <span className="h-1 w-10 rounded-full bg-agentos-faint" />
                </div>

                <header className="flex shrink-0 items-start justify-between gap-3 border-b border-agentos-line px-4 py-2.5">
                  <div className="min-w-0">
                    <Dialog.Title className="text-[14px] font-semibold tracking-[-0.3px] text-agentos-ink">
                      {title}
                    </Dialog.Title>
                    <Dialog.Description className="mt-0.5 text-[11.5px] leading-[1.45] text-agentos-muted">
                      {description}
                    </Dialog.Description>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {actions}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={label}
                      title={label}
                      className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <X size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </div>
                </header>

                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
