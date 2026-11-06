'use client';

/**
 * Модалка отчёта AEO-Агента поверх сетки агентов.
 *
 * Зачем: переход на отдельную страницу выбивал из админки — терялись фильтры,
 * вкладка и позиция скролла. Теперь «Открыть отчёт» открывает Dialog, а
 * `/admin/agents/aeo/[id]` остаётся каноническим адресом для прямых ссылок,
 * refresh и печати.
 *
 * Устройство: Dialog — только оболочка и скролл-контейнер. Содержимое и
 * поллинг — `useAeoReport` + `AeoAgentDashboard variant="modal"`: шапка
 * (балл, тренд, «Скачать PDF», закрытие) закреплена внутри скролла, табы и
 * action plan едут под ней.
 *
 * Печать не дублируется: кнопка внутри дашборда по-прежнему открывает
 * `/admin/print/aeo/[id]` в новой вкладке.
 */

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

import type { AeoReportSummary } from '@/lib/admin/aeo/types';

import { useAdminI18n } from '../i18n';
import AeoAgentDashboard from './aeo-agent-dashboard';
import { AeoReportFailure, AeoReportLoading, AeoReportProgress } from './aeo/report-status';
import { useAeoReport } from './aeo/use-aeo-report';

export interface AeoReportModalProps {
  reportId: string;
  /** Снимок с карточки: заголовок и статус видны до ответа API. */
  initialSummary?: AeoReportSummary | null;
  onClose: () => void;
}

/** Закрытие для состояний без дашборда (загрузка, прогресс, ошибка). */
function ModalCloseButton({ label }: { label: string }) {
  return (
    <Dialog.Close asChild>
      <button
        type="button"
        aria-label={label}
        className="absolute right-3 top-3 z-30 inline-flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        <X size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </Dialog.Close>
  );
}

export default function AeoReportModal({
  reportId,
  initialSummary = null,
  onClose,
}: AeoReportModalProps) {
  const { t } = useAdminI18n();
  const { report, summary, pollError } = useAeoReport(reportId, { initialSummary });

  const title = summary?.clientLabel || summary?.siteOrigin || t.agents.aeo.pageTitle;

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[1100px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg shadow-lift focus:outline-none"
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
            {report ? (
              <AeoAgentDashboard
                report={report}
                variant="modal"
                onRequestClose={onClose}
              />
            ) : summary?.status === 'failed' ? (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportFailure summary={summary} />
              </div>
            ) : summary ? (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportProgress summary={summary} pollError={pollError} />
              </div>
            ) : (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportLoading />
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
