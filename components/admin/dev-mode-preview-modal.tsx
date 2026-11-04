'use client';

import type { DevPreviewFocus } from '@/lib/admin/dev-mode';
import DevModeSurface from './dev-mode-surface';
import DevModePreview from './dev-mode-preview';
import { useAdminI18n } from './i18n';

/**
 * «Живое превью» — iframe поверх админки.
 *
 * iframe монтируется только вместе с модалкой: закрытие размонтирует компонент
 * и освобождает память телефона. `focus` приходит из HITL («Показать»):
 * превью скроллит к элементу и рисует призрачный текст правки, не меняя сайт.
 */

export interface DevModePreviewModalProps {
  open: boolean;
  onClose: () => void;
  focus: DevPreviewFocus | null;
}

export default function DevModePreviewModal({ open, onClose, focus }: DevModePreviewModalProps) {
  const { t } = useAdminI18n();

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.preview.title}
      description={t.devMode.surface.preview.description}
      size="wide"
    >
      <div className="min-h-0 flex-1 overflow-hidden">
        <DevModePreview focus={focus} className="h-full" />
      </div>
    </DevModeSurface>
  );
}
