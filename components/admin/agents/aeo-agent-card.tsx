'use client';

/**
 * Карточка AEO-Агента в общей сетке `/admin/agents`.
 *
 * Внешне — та же карточка, что у остальных ролей (`AgentCard`): имя и описание
 * из базы, стандартный блок «Ценность / Последний запуск», один статус
 * «работает/свободен» и одна залитая кнопка «Запустить». Уникальное осталось
 * там, где оно действительно уникально:
 *
 *   • URL сайта — в моно-строке под именем, на месте слага: это данные клиента,
 *     а не внутренний слаг роли;
 *   • балл и оценка — в строке последнего аудита (слот истории запусков), а не
 *     отдельным блоком метрик;
 *   • «Открыть отчёт» — не вторая кнопка, а вся строка аудита: один клик по
 *     `95/100 · AI вас рекомендует` открывает модалку, URL сетки не меняется.
 *
 * Карточка ничего не запрашивает и не держит модалок: саммари приходит из
 * `useAeoAgentSummary` панели, форма запуска и модалка отчёта живут там же.
 * Так у всех ролей один триггер запуска (`startRun`) и одно место, где
 * закрываются модалки перед следующей.
 */

import { CheckCircle2, Clock, XCircle } from 'lucide-react';

import { AUDIT_BAND_META } from '@/data/ai-audit';
import type { AdminMessages } from '@/lib/admin-i18n';
import type { AeoProgress, AeoReportSummary } from '@/lib/admin/aeo/types';
import type { AgentSummary } from '@/lib/agents/types';

import { useAdminI18n } from '../i18n';
import AgentCard, { type AgentCardMetric } from './agent-card';
import { formatAgentMoment } from './format';

/** Пока фаза одна (`total <= 1`), показываем обещанные 24 параметра, а не «1/1». */
function runningLabel(progress: AeoProgress, t: AdminMessages): string {
  const copy = t.agents.aeo;
  if (progress.total <= 1) return copy.scanning24;
  const phase = copy.phases[progress.phase] ?? progress.phase;
  return copy.scanningPhase(phase, Math.min(progress.done, progress.total), progress.total);
}

export interface AeoAgentCardProps {
  /** Роль из сетки: имя, описание, частота и категория берутся из базы. */
  agent: AgentSummary;
  /** Последний прогон: `null` — отчётов нет. */
  summary: AeoReportSummary | null;
  /** Завершённые аудиты для «Отчётов: N»; `null` — счётчик ещё грузится. */
  totalReports: number | null;
  /** Единственный запуск роли: открывает форму панели. */
  onRun: () => void;
  /** Клик по строке аудита: открывает модалку отчёта. */
  onOpenReport: (reportId: string) => void;
  className?: string;
}

export default function AeoAgentCard({
  agent,
  summary,
  totalReports,
  onRun,
  onOpenReport,
  className,
}: AeoAgentCardProps) {
  const { lang, t } = useAdminI18n();
  const copy = t.agents.aeo;

  const status = summary?.status ?? null;
  const busy = status === 'pending' || status === 'running';
  const completed = status === 'completed';
  const failed = status === 'failed';
  const band = summary?.band ? AUDIT_BAND_META[summary.band].label[lang] : null;

  /**
   * Текст строки аудита. Балл и оценка — здесь, а не в метриках: «Ценность»
   * остаётся стандартной («Отчётов: N»), а оценка видна сразу, без модалки.
   */
  const auditPrimary = !summary
    ? ''
    : busy
      ? runningLabel(summary.progress, t)
      : completed
        ? summary.score === null
          ? copy.statusDone
          : `${summary.score}/100${band ? ` · ${band}` : ''}`
        : failed
          ? summary.errorCode
            ? `${copy.statusFailed} · ${summary.errorCode}`
            : copy.statusFailed
          : copy.statusDone;

  const metrics: readonly [AgentCardMetric, AgentCardMetric] = [
    {
      label: t.agents.value,
      value: totalReports === null ? '—' : t.agents.reports(totalReports),
    },
    {
      label: t.agents.lastRunLabel,
      value: summary?.createdAt
        ? formatAgentMoment(summary.createdAt, lang)
        : t.agents.neverRun,
    },
  ];

  /**
   * Строка последнего аудита: заняла слот истории запусков у остальных ролей.
   * Одна кнопка вместо второй CTA — открытие отчёта не конкурирует с запуском
   * за место в футере, а балл и оценка видны сразу, без раскрытия модалки.
   */
  const auditRow = summary ? (
    <button
      type="button"
      onClick={() => onOpenReport(summary.id)}
      aria-haspopup="dialog"
      aria-label={`${copy.openReport}: ${summary.siteOrigin || copy.title} — ${auditPrimary}`}
      className="flex w-full items-start gap-1.5 rounded-control py-0.5 text-left transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
    >
      <span className="mt-0.5 shrink-0">
        {completed ? (
          <CheckCircle2 size={13} className="text-agentos-upText" aria-hidden="true" />
        ) : failed ? (
          <XCircle size={13} className="text-agentos-down" aria-hidden="true" />
        ) : (
          <Clock size={13} className="text-agentos-muted" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[11.5px] text-agentos-ink">{auditPrimary}</span>
        <span className="block truncate text-[11.5px] text-agentos-muted">
          {formatAgentMoment(summary.completedAt ?? summary.createdAt, lang)}
        </span>
      </span>
    </button>
  ) : undefined;

  return (
    <AgentCard
      agent={agent}
      // URL сайта вместо слага: карточка клиентской роли показывает данные
      // клиента, а не внутренний идентификатор из базы.
      subtitle={summary?.siteOrigin || agent.slug}
      metrics={metrics}
      aside={auditRow}
      busy={busy}
      run={{
        // Во время фонового аудита кнопка не запускает второй: статус в бейдже
        // и строка аудита уже объясняют, что происходит.
        label: busy ? copy.scanning : t.agents.runButton,
        onRun,
        disabled: busy,
        busy,
      }}
      className={className}
    />
  );
}
