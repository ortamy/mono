'use client';

import type { DevRunPlan } from '@/lib/admin/dev-mode';
import DevModeSurface from './dev-mode-surface';
import DevModeRun from './dev-mode-run';
import { useAdminI18n } from './i18n';

/**
 * «Запуск» — цель, пресеты и карточка плана.
 *
 * Содержимое — существующий `DevModeRun`: форма, три пресета, оценка вызовов и
 * `Approve/Reject` плана. Модалка добавляет только оболочку и заголовок, чтобы
 * запуск не делил окно с потоком и решениями.
 */

export interface DevModeRunModalProps {
  open: boolean;
  onClose: () => void;
  planning: boolean;
  plan: DevRunPlan | null;
  deciding: boolean;
  error: string;
  /** Каждое новое значение фокусирует поле цели. */
  focusToken: number;
  onRun: (goal: string) => void;
  onDecide: (decision: 'approve' | 'reject') => void;
}

export default function DevModeRunModal({
  open,
  onClose,
  planning,
  plan,
  deciding,
  error,
  focusToken,
  onRun,
  onDecide,
}: DevModeRunModalProps) {
  const { t } = useAdminI18n();

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.run.title}
      description={t.devMode.surface.run.description}
      size="sm"
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        <DevModeRun
          planning={planning}
          plan={plan}
          deciding={deciding}
          error={error}
          focusToken={focusToken}
          onRun={onRun}
          onDecide={onDecide}
        />
      </div>
    </DevModeSurface>
  );
}
