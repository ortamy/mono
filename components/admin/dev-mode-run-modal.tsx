'use client';

import DevModeSurface from './dev-mode-surface';
import { useAdminI18n } from './i18n';

/** «Запуск» — заглушка этапа; поле цели и план переедут сюда из `dev-mode-run.tsx`. */
export interface DevModeRunModalProps {
  open: boolean;
  onClose: () => void;
}

export default function DevModeRunModal({ open, onClose }: DevModeRunModalProps) {
  const { t } = useAdminI18n();

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.run.title}
      description={t.devMode.surface.run.description}
    >
      <p className="px-4 py-6 text-[12.5px] text-agentos-muted">{t.devMode.surface.soon}</p>
    </DevModeSurface>
  );
}
