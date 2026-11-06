'use client';

/**
 * Модалка отчёта AEO-Агента поверх сетки агентов.
 *
 * Зачем: переход на отдельную страницу выбивал из админки — терялись фильтры,
 * вкладка и позиция скролла. Теперь «Открыть отчёт» открывает Dialog, а
 * `/admin/agents/aeo/[id]` остаётся каноническим адресом для прямых ссылок,
 * refresh и печати.
 *
 * Раскладка — фиксированная шапка + скроллящееся тело, а не `position: sticky`:
 *   • `Dialog.Content` — `flex flex-col overflow-hidden`, фиксированной высоты;
 *   • шапка (`AeoScoreHeader`) — `shrink-0` вне скролл-контейнера, поэтому балл,
 *     «Скачать PDF» и крестик не могут уехать физически;
 *   • тело (`AeoReportTabs`) — `min-h-0 flex-1 overflow-y-auto`: табы, графики,
 *     Impact и Action Plan скроллятся внутри.
 *
 * Печать не дублируется: кнопка в шапке по-прежнему открывает
 * `/admin/print/aeo/[id]` в новой вкладке.
 */

import { X } from 'lucide-react';
import { useState } from 'react';

import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { AeoReportSummary } from '@/lib/admin/aeo/types';

import { useAdminI18n } from '../i18n';
import {
  AeoReportPanels,
  AeoReportTabBar,
  AeoScoreHeader,
  type DashboardTab,
} from './aeo-agent-dashboard';
import { AeoReportFailure, AeoReportLoading, AeoReportProgress } from './aeo/report-status';
import { useAeoReport } from './aeo/use-aeo-report';

export interface AeoReportModalProps {
  reportId: string;
  /** Снимок с карточки: заголовок и статус видны до ответа API. */
  initialSummary?: AeoReportSummary | null;
  /** Запуск с конкурентами из пустых состояний отчёта. */
  onRunWithCompetitors?: () => void;
  onClose: () => void;
}

/** Закрытие для состояний без шапки отчёта (загрузка, прогресс, ошибка). */
function ModalCloseButton({ label }: { label: string }) {
  return (
    <DialogClose asChild>
      <button
        type="button"
        aria-label={label}
        className="absolute right-3 top-3 z-30 inline-flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        <X size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </DialogClose>
  );
}

export default function AeoReportModal({
  reportId,
  initialSummary = null,
  onRunWithCompetitors,
  onClose,
}: AeoReportModalProps) {
  const { t } = useAdminI18n();
  const [tab, setTab] = useState<DashboardTab>('client');
  const { report, summary, pollError } = useAeoReport(reportId, { initialSummary });

  const title = summary?.clientLabel || summary?.siteOrigin || t.agents.aeo.pageTitle;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/*
        shadcn DialogContent сам рисует портал, оверлей и анимации
        (`animate-in fade-in-0 zoom-in-95`), фон — `bg-background` из
        admin-скоупа. Наша раскладка задаётся className: `grid`/`p-6` из базы
        перекрыты `flex`/`p-0`, радиус — `rounded-agentos`.
        `[&>button]:hidden` прячет встроенный крестик shadcn: у отчёта своя
        кнопка закрытия в шапке (и в состояниях загрузки/ошибки), иначе на
        экране было бы две.
      */}
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[1100px] flex-col gap-0 overflow-hidden rounded-agentos border-border bg-background p-0 text-foreground shadow-lift focus:outline-none sm:rounded-agentos [&>button]:hidden"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>

        {report ? (
          <>
            {/* Шапка вне скролла: `shrink-0` + отдельный блок. */}
            <div className="shrink-0 p-3 pb-0 sm:p-4 sm:pb-0">
              <AeoScoreHeader report={report} onClose={onClose} closeLabel={t.common.close} />
            </div>

            {/* Табы — фиксированный бар между шапкой и скроллом. */}
            <div className="shrink-0 px-3 sm:px-4">
              <AeoReportTabBar active={tab} onChange={setTab} />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
              <AeoReportPanels
                report={report}
                active={tab}
                onRunWithCompetitors={onRunWithCompetitors}
              />
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
            {summary?.status === 'failed' ? (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportFailure summary={summary} />
              </div>
            ) : summary ? (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportProgress summary={summary} pollError={pollError} className="pr-12" />
              </div>
            ) : (
              <div className="relative">
                <ModalCloseButton label={t.common.close} />
                <AeoReportLoading />
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
