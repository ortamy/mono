'use client';

import DevModeSurface from './dev-mode-surface';
import { useAdminI18n } from './i18n';

/**
 * «Нужно решение» — заглушка этапа: оболочка и стейт-машина уже работают,
 * содержимое (карточки, дифф, approve/reject) переедет сюда из удалённого листа
 * следующим шагом.
 */
export interface DevModeHitlModalProps {
  open: boolean;
  onClose: () => void;
}

export default function DevModeHitlModal({ open, onClose }: DevModeHitlModalProps) {
  const { t } = useAdminI18n();

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.hitl.title}
      description={t.devMode.surface.hitl.description}
    >
      <p className="px-4 py-6 text-[12.5px] text-agentos-muted">{t.devMode.surface.soon}</p>
    </DevModeSurface>
  );
}
