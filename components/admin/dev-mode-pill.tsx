'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronUp } from 'lucide-react';

import type { DevConnection, DevStatusSnapshot } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { pillTransition } from './dev-mode-motion';

/**
 * Свёрнутый Developer Mode — плавающая пилюля в правом нижнем углу.
 *
 * Почему отдельный компонент, а не ветка в листе: лист — модальный Radix
 * Dialog (портал, фокус-трап, блокировка скролла), пилюля — обычная кнопка.
 * Держать их в одном дереве значило бы тащить модальную семантику в свёрнутое
 * состояние. Переход между ними — не общий `layoutId` (это разные поверхности,
 * см. комментарий в `dev-mode-drawer.tsx`), а кросс-фейд 180 мс: пилюля гаснет
 * и чуть сжимается, лист приезжает снизу. Обе поверхности наследуют одни
 * токены, поэтому переход читается как одна вещь, которая растёт.
 *
 * `AnimatePresence` живёт внутри: провайдер просто перестаёт передавать
 * `visible`, и анимация выхода всё равно успевает проиграться.
 *
 * Пульс — `motion-safe:animate-pulse` и только в состоянии «в эфире»: это
 * прозрачность, а не glow (docs/ui/RULES.md §2), и при `prefers-reduced-motion`
 * Tailwind его не включает. Точка и стрелка декоративные, текст состояния
 * уходит в `aria-label` кнопки.
 */

const DOT_TONE: Record<DevConnection, string> = {
  idle: 'bg-agentos-faint',
  connecting: 'bg-agentos-warn',
  live: 'bg-agentos-up',
  polling: 'bg-agentos-warn',
  offline: 'bg-agentos-down',
};

export interface DevModePillProps {
  visible: boolean;
  connection: DevConnection;
  status: DevStatusSnapshot | null;
  onExpand: () => void;
}

export default function DevModePill({ visible, connection, status, onExpand }: DevModePillProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;
  const reduceMotion = useReducedMotion();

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

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          key="dev-mode-pill"
          type="button"
          onClick={onExpand}
          aria-expanded={false}
          aria-haspopup="dialog"
          aria-label={accessibleName}
          initial={{ opacity: 0, scale: 0.94, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 8 }}
          transition={pillTransition(reduceMotion)}
          className="fixed bottom-4 right-4 z-40 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink shadow-[0_8px_24px_rgba(10,10,10,0.12)] transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              DOT_TONE[connection],
              connection === 'live' && 'motion-safe:animate-pulse',
            )}
            aria-hidden="true"
          />
          <span>{copy.trigger}</span>
          {stepLabel && (
            <span className="font-mono text-[10.5px] tabular-nums text-agentos-muted">{stepLabel}</span>
          )}
          <ChevronUp size={13} strokeWidth={1.8} className="text-agentos-subtle" aria-hidden="true" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
