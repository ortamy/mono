'use client';

/**
 * Мост между серверными отчётами и публичным блоком SoV.
 *
 * `AuditVisibility` использует `useId`, поэтому в серверную печатную страницу
 * его нельзя импортировать напрямую. Тонкая клиентская обёртка решает две
 * задачи:
 *   1. даёт серверному `/admin/print/aeo/[id]` безопасную границу клиента;
 *   2. отличает «поля нет» (старый отчёт v1/v2) от «поле null» (новый отчёт,
 *      проба не запускалась). В первом случае блок не рисуем, чтобы не менять
 *      старые PDF; во втором — показываем честное «не измерена».
 */

import AuditVisibility from '@/components/lead-gen/audit-visibility';
import type { AuditVisibility as AuditVisibilityData } from '@/lib/aeo-audit/types';

export interface AeoVisibilityBlockProps {
  /** `undefined` — старого поля нет; `null` — проба не дала ответов. */
  visibility: AuditVisibilityData | null | undefined;
  lang?: 'ru' | 'en';
  variant?: 'panel' | 'report';
}

export default function AeoVisibilityBlock({
  visibility,
  lang = 'ru',
  variant = 'panel',
}: AeoVisibilityBlockProps) {
  if (visibility === undefined) return null;
  return <AuditVisibility lang={lang} visibility={visibility} variant={variant} />;
}
