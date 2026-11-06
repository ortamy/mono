'use client';

/**
 * Состояния отчёта до готовности: загрузка, прогресс скана, ошибка.
 *
 * Вынесено из `report-view` в презентационный слой, потому что те же экраны
 * нужны модалке отчёта. Логика поллинга живёт в `useAeoReport`, здесь — только
 * разметка и подписи.
 */

import type { AdminMessages } from '@/lib/admin-i18n';
import type { AeoProgress, AeoReportSummary } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import { ThinkingOrb } from '../../ThinkingOrb';
import { useAdminI18n } from '../../i18n';

type Heading = 'h1' | 'h2' | 'h3';

function percent(progress: AeoProgress): number {
  return Math.round(
    (Math.min(progress.done, progress.total) / Math.max(progress.total, 1)) * 100,
  );
}

function phaseLabel(t: AdminMessages, progress: AeoProgress): string {
  const copy = t.agents.aeo;
  if (progress.total <= 1) return copy.scanning24;
  const phase = copy.phases[progress.phase] ?? progress.phase;
  return copy.scanningPhase(phase, Math.min(progress.done, progress.total), progress.total);
}

export function AeoReportLoading({ as = 'h2' }: { as?: Heading }) {
  const HeadingTag = as;
  const { t } = useAdminI18n();

  return (
    <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
      <div className="flex items-center gap-2">
        <ThinkingOrb state="searching" size={20} label={t.agents.aeo.scanning24} decorative />
        <HeadingTag className="text-h3 text-agentos-ink">
          {t.agents.aeo.scanning24}
        </HeadingTag>
      </div>
    </section>
  );
}

export function AeoReportProgress({
  summary,
  pollError,
  as = 'h2',
  className,
}: {
  summary: AeoReportSummary;
  pollError: string;
  as?: Heading;
  /** В модалке — отступ справа под кнопку закрытия, иначе статус уходит под неё. */
  className?: string;
}) {
  const HeadingTag = as;
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;
  // После сканирования начинается `build`: это уже не поиск, а сборка отчёта.
  const building = summary.progress.phase === 'build';
  const statusLabel = building ? copy.building : phaseLabel(t, summary.progress);

  return (
    <section
      className={cn('rounded-agentos border border-agentos-line bg-agentos-card p-5', className)}
      aria-labelledby="aeo-progress-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <HeadingTag id="aeo-progress-title" className="text-h3 text-agentos-ink">
          {summary.clientLabel || summary.siteOrigin}
        </HeadingTag>
        <span className="inline-flex items-center gap-1.5 text-small text-agentos-muted">
          <ThinkingOrb
            state={building ? 'solving' : 'searching'}
            size={20}
            label={statusLabel}
            decorative
          />
          {statusLabel}
        </span>
      </div>

      <div className="mt-4" aria-hidden="true">
        <div className="h-2 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft">
          <div
            className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
            style={{ width: `${percent(summary.progress)}%` }}
          />
        </div>
      </div>

      <p className="mt-2 text-meta text-agentos-subtle">
        {summary.progress.done} из {summary.progress.total} · страница обновится сама
      </p>

      {pollError ? (
        <p className="mt-2 text-meta text-agentos-downText" role="status" aria-live="polite">
          {pollError}
        </p>
      ) : null}
    </section>
  );
}

export function AeoReportFailure({
  summary,
  as = 'h2',
  className,
}: {
  summary: AeoReportSummary;
  as?: Heading;
  className?: string;
}) {
  const HeadingTag = as;

  return (
    <section
      className={cn(
        'rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-5',
        className,
      )}
      aria-labelledby="aeo-failed-title"
    >
      <HeadingTag id="aeo-failed-title" className="text-h3 text-agentos-downText">
        Аудит не удался
      </HeadingTag>
      <p className="mt-2 break-all font-mono text-small text-agentos-downText">
        {summary.errorCode ?? 'internal'}
        {summary.errorMessage ? ` · ${summary.errorMessage}` : ''}
      </p>
      <p className="mt-2 text-small text-agentos-muted">
        Сайт не прочитан или прогон прервался. Проверьте адрес и запустите аудит снова из карточки.
      </p>
    </section>
  );
}
