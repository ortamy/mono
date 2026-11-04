'use client';

import DevModeSurface from './dev-mode-surface';
import { useAdminI18n } from './i18n';

/** «Живое превью» — заглушка этапа; iframe переедет сюда из `dev-mode-preview.tsx`. */
export interface DevModePreviewModalProps {
  open: boolean;
  onClose: () => void;
}

export default function DevModePreviewModal({ open, onClose }: DevModePreviewModalProps) {
  const { t } = useAdminI18n();

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.preview.title}
      description={t.devMode.surface.preview.description}
      size="wide"
    >
      <p className="px-4 py-6 text-[12.5px] text-agentos-muted">{t.devMode.surface.soon}</p>
    </DevModeSurface>
  );
}
